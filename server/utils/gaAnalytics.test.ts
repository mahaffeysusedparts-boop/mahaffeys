import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { gaAnalyticsSchema } from "./gaAnalyticsSchema";
import {
  buildCarBoughtEvent,
  buildCarLeadEvent,
  buildDebugTestEvent,
  buildPeopleCounterDayEvent,
  buildScaleTicketPaidEvents,
  buildTicketVoidedEvent,
  payloadContainsPii,
  ticketAnalyticsChanges,
} from "./gaEvents";
import {
  buildCollectPayload,
  enqueueGaEvents,
  flushGaQueue,
  gaAnalyticsEnabled,
  readGaConfig,
  sendGaDebugEvent,
  setGaFetch,
} from "./gaAnalytics";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("./db", () => ({ query: mocks.query }));
vi.mock("./databaseMode", () => ({ isLocalPreview: () => false }));
vi.mock("./peopleCounter", () => ({
  listDays: vi.fn(),
  peopleCounterEnabled: () => false,
  readStoredConfig: vi.fn(),
}));

const piiTicket = {
  id: "T-100",
  ticketType: "SCRAP_METAL",
  status: "COMPLETED",
  createdAt: "2026-12-30T15:00:00.000Z",
  customerName: "Jane Q Seller",
  customerPhone: "8645550199",
  customerAddress: "12 Secret Lane",
  customerIdNumber: "D1234567",
  vehicleLicensePlate: "ABC1234",
  checkNumber: "CHK-99881",
  operatorName: "Pat Employee",
  payoutMethod: "Check",
  finalPayout: 42.5,
  scrapLines: [{ id: "line-1", metalName: "Copper", metalCategory: "Non-Ferrous", netWeight: 10, billableWeight: 10, lineTotal: 42.5 }],
  buying: { stage: "PAID", payment: { paidAt: "2026-12-30T15:05:00.000Z", method: "Check", amount: 42.5, checkReference: "CHK-99881", paidBy: "Pat Employee" } },
};

const piiCar = {
  id: "CAR-9",
  ticketType: "CAR_SALVAGE",
  status: "PENDING",
  createdAt: "2026-12-30T16:00:00.000Z",
  customerName: "John Buyer",
  vehicleLicensePlate: "XYZ999",
  payoutMethod: "Cash",
  finalPayout: 300,
  carRecord: { vin: "1HGCM82633A004352", vehicleWeightLbs: 3200, purchasePrice: 300, totalPayout: 300 },
};

const forbidden = [
  "Jane Q Seller", "8645550199", "12 Secret Lane", "D1234567", "ABC1234", "CHK-99881", "Pat Employee",
  "John Buyer", "XYZ999", "1HGCM82633A004352",
];

beforeEach(() => {
  mocks.query.mockReset();
  vi.unstubAllEnvs();
  setGaFetch(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  setGaFetch(null);
});

describe("GA event builder", () => {
  it("builds a paid scrap ticket with material, weight, payout, and payment method", () => {
    const events = buildScaleTicketPaidEvents(piiTicket, Date.parse("2026-12-30T15:06:00.000Z"));
    expect(events.map((event) => event.event.name)).toEqual(["scale_ticket_paid", "scale_ticket_material"]);
    expect(events[0].event.params).toMatchObject({
      currency: "USD",
      value: 42.5,
      ticket_type: "scrap_metal",
      payment_method: "check",
      material: "Copper",
      weight_lb: 10,
      weight_tons: 0.005,
    });
    expect(events[0].event.timestamp_micros).toBe(Date.parse("2026-12-30T15:05:00.000Z") * 1000);
  });

  it("builds car, void, lead, people-counter, and debug events", () => {
    const now = Date.parse("2026-12-30T18:00:00.000Z");
    expect(buildCarBoughtEvent(piiCar, now)?.event.params).toMatchObject({ value: 300, weight_lb: 3200, car_category: "complete_car", payment_method: "cash" });
    expect(buildTicketVoidedEvent({ ...piiTicket, status: "VOIDED", voidedAt: "2026-12-30T17:00:00.000Z" }, now)?.event.params).toMatchObject({ voided_paid: 1, value: 42.5 });
    expect(buildCarLeadEvent({ id: "lead-1", submittedAt: "2026-12-30T17:30:00.000Z", runs: "Yes", hasTitle: "No" }, now)?.event.params).toEqual({ lead_runs: "yes", lead_has_title: "no" });
    expect(buildPeopleCounterDayEvent({ counterId: "lobby", date: "2026-12-30", displayForward: 12, displayReverse: 4 }, "2026-12-30T22:00:00.000Z", now)?.event.params).toMatchObject({ counter_id: "lobby", count_forward: 12, count_reverse: 4 });
    expect(buildDebugTestEvent(now).event.params.debug_mode).toBe(1);
  });

  it("does not rebuild a paid ticket or car buy when the same records are saved again", () => {
    const now = Date.parse("2026-12-30T18:00:00.000Z");
    expect(ticketAnalyticsChanges([piiCar], [piiCar], now)).toEqual([]);
    expect(ticketAnalyticsChanges([], [piiCar], now).map((event) => event.eventKey)).toEqual(["car_bought:CAR-9"]);
    expect(ticketAnalyticsChanges([piiCar], [{ ...piiCar, status: "VOIDED", voidedAt: "2026-12-30T17:00:00.000Z" }], now).map((event) => event.eventKey)).toEqual(["ticket_voided:CAR-9"]);
  });
});

describe("GA privacy", () => {
  it("keeps seller, VIN, plate, check, and employee fields out of payloads", () => {
    const now = Date.parse("2026-12-30T18:00:00.000Z");
    const payload = {
      client_id: "mahaffeys-yard",
      events: [
        ...buildScaleTicketPaidEvents(piiTicket, now).map((event) => event.event),
        buildCarBoughtEvent(piiCar, now)?.event,
        buildTicketVoidedEvent({ ...piiTicket, status: "VOIDED", voidedAt: "2026-12-30T17:00:00.000Z" }, now)?.event,
        buildCarLeadEvent({ id: "lead-1", submittedAt: "2026-12-30T17:30:00.000Z", runs: "Yes", hasTitle: "No", sellerName: "Jane Q Seller", phone: "8645550199" } as never, now)?.event,
      ],
    };
    expect(payloadContainsPii(payload, forbidden)).toEqual([]);
    const serialized = JSON.stringify(payload);
    for (const value of forbidden) expect(serialized).not.toContain(value);
    expect(serialized).not.toMatch(/customerName|checkNumber|operatorName|vehicleLicensePlate|"vin"/);
  });
});

describe("GA configuration and queue", () => {
  it("stays fully disabled when either env var is missing", async () => {
    expect(gaAnalyticsEnabled({})).toBe(false);
    expect(readGaConfig({ GA_MEASUREMENT_ID: "G-DY53WLZDPS" })).toBeNull();
    expect(readGaConfig({ GA_API_SECRET: "secret" })).toBeNull();
    vi.stubEnv("GA_MEASUREMENT_ID", "");
    vi.stubEnv("GA_API_SECRET", "");
    expect(await enqueueGaEvents(buildScaleTicketPaidEvents(piiTicket))).toBe(0);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(await flushGaQueue()).toBe(0);
  });

  it("dedupes the same event key and never stores a second copy", async () => {
    vi.stubEnv("GA_MEASUREMENT_ID", "G-DY53WLZDPS");
    vi.stubEnv("GA_API_SECRET", "test-secret");
    const database = new PGlite();
    await database.exec(gaAnalyticsSchema);
    mocks.query.mockImplementation((sql: string, values: unknown[] = []) => database.query(sql, values));
    const events = buildScaleTicketPaidEvents(piiTicket, Date.parse("2026-12-30T15:06:00.000Z"));
    expect(await enqueueGaEvents(events)).toBe(2);
    expect(await enqueueGaEvents(events)).toBe(0);
    const queued = await database.query<{ event_key: string }>("SELECT event_key FROM ga_analytics_queue ORDER BY event_key");
    expect(queued.rows.map((row) => row.event_key)).toEqual(["scale_ticket_material:T-100:line-1", "scale_ticket_paid:T-100"]);
    await database.close();
  });

  it("sends a debug validation request without putting the API secret in the payload", async () => {
    vi.stubEnv("GA_MEASUREMENT_ID", "G-DY53WLZDPS");
    vi.stubEnv("GA_API_SECRET", "test-secret");
    const fetchMock = vi.fn(async (url: string) => {
      expect(String(url)).toContain("measurement_id=G-DY53WLZDPS");
      expect(String(url)).toMatch(/\/(debug\/)?mp\/collect/);
      return new Response(JSON.stringify({ validationMessages: [] }), { status: 200 });
    });
    setGaFetch(fetchMock as unknown as typeof fetch);
    mocks.query.mockResolvedValue({ rows: [] });
    const config = readGaConfig()!;
    const payload = buildCollectPayload(config, buildDebugTestEvent(), true);
    expect(JSON.stringify(payload)).not.toContain("test-secret");
    const result = await sendGaDebugEvent();
    expect(result).toMatchObject({ enabled: true, validationMessages: [] });
    expect(fetchMock).toHaveBeenCalled();
  });
});
