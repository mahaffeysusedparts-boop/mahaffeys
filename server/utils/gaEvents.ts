/**
 * Builds GA4 Measurement Protocol events from yard records.
 * Payloads keep amounts, weights, materials, counts, and payment method only.
 */

export const GA_EVENT_NAMES = {
  scaleTicketPaid: "scale_ticket_paid",
  scaleTicketMaterial: "scale_ticket_material",
  carBought: "car_bought",
  ticketVoided: "ticket_voided",
  carLeadReceived: "car_lead_received",
  peopleCounterDay: "people_counter_day",
  peopleCounterAdjust: "people_counter_adjust",
  debugTest: "ga_debug_test",
} as const;

export const GA_ALLOWED_PARAM_KEYS = new Set([
  "currency",
  "value",
  "ticket_type",
  "payment_method",
  "material",
  "material_category",
  "weight_lb",
  "weight_tons",
  "line_count",
  "line_value",
  "car_category",
  "voided_paid",
  "lead_runs",
  "lead_has_title",
  "counter_id",
  "count_forward",
  "count_reverse",
  "delta_forward",
  "delta_reverse",
  "business_date",
  "incomplete",
  "debug_mode",
  "engagement_time_msec",
]);

const PII_KEY_PATTERN = /(^|_)(name|address|phone|license|vin|plate|check|employee|username|operator|photo|email|seller|customer|id_?number|ssn|dob|title_number)(_|$)/i;
const GA_ENVELOPE_KEYS = new Set(["client_id", "timestamp_micros", "events", "name", "params", "validation_behavior", "eventKey", "occurredAt", "event"]);

export interface GaEvent {
  name: string;
  params: Record<string, string | number>;
  timestamp_micros: number;
}

export interface QueuedGaEvent {
  eventKey: string;
  occurredAt: string;
  event: GaEvent;
}

export interface TicketLike {
  id?: string;
  ticketType?: string;
  status?: string;
  createdAt?: string;
  finalPayout?: number;
  payoutMethod?: string;
  voidedAt?: string;
  scrapLines?: Array<{
    id?: string;
    metalName?: string;
    metalCategory?: string;
    netWeight?: number;
    billableWeight?: number;
    lineTotal?: number;
  }>;
  carRecord?: {
    vehicleWeightLbs?: number;
    pricingMode?: string;
    totalPayout?: number;
    purchasePrice?: number;
  };
  buying?: {
    stage?: string;
    payment?: { paidAt?: string; method?: string; amount?: number };
  };
}

export interface LeadLike {
  id?: string;
  submittedAt?: string;
  createdAt?: string;
  runs?: string;
  hasTitle?: string;
  source?: string;
}

export interface PeopleCounterDayLike {
  counterId: string;
  date: string;
  displayForward: number;
  displayReverse: number;
  incomplete?: boolean;
}

const MAX_PARAM_STRING = 100;
const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

export function tonsFromLb(weightLb: number): number {
  return Math.round((weightLb / 2000) * 10000) / 10000;
}

export function money(value: unknown): number {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100) / 100;
}

export function weightLb(value: unknown): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return Math.round(amount * 100) / 100;
}

export function paymentMethod(value: unknown): string {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (raw === "check") return "check";
  if (raw === "cash") return "cash";
  if (raw === "ach direct transfer" || raw === "ach") return "ach";
  if (raw === "yard credit") return "yard_credit";
  return raw ? raw.replace(/[^a-z0-9]+/g, "_").slice(0, 40) : "unknown";
}

export function ticketTypeParam(value: unknown): string {
  if (value === "CAR_SALVAGE") return "car_salvage";
  if (value === "SCRAP_METAL") return "scrap_metal";
  return "unknown";
}

export function timestampMicros(occurredAt: string | Date | undefined, now = Date.now()): number {
  const parsed = occurredAt instanceof Date ? occurredAt.getTime() : Date.parse(String(occurredAt ?? ""));
  const at = Number.isFinite(parsed) ? parsed : now;
  const clamped = Math.min(now, Math.max(now - SEVENTY_TWO_HOURS_MS, at));
  return Math.round(clamped * 1000);
}

export function isEventTooOld(occurredAt: string | Date | undefined, now = Date.now()): boolean {
  const parsed = occurredAt instanceof Date ? occurredAt.getTime() : Date.parse(String(occurredAt ?? ""));
  if (!Number.isFinite(parsed)) return false;
  return now - parsed > SEVENTY_TWO_HOURS_MS;
}

function clip(value: string): string {
  return value.trim().slice(0, MAX_PARAM_STRING);
}

function yesNoUnknown(value: unknown): string {
  if (value === "Yes" || value === "yes") return "yes";
  if (value === "No" || value === "no") return "no";
  return "unknown";
}

export function sanitizeGaParams(params: Record<string, unknown>): Record<string, string | number> {
  const clean: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!GA_ALLOWED_PARAM_KEYS.has(key) || PII_KEY_PATTERN.test(key)) continue;
    if (typeof value === "number" && Number.isFinite(value)) {
      clean[key] = value;
      continue;
    }
    if (typeof value === "boolean") {
      clean[key] = value ? 1 : 0;
      continue;
    }
    if (typeof value === "string" && value.trim()) clean[key] = clip(value);
  }
  return clean;
}

export function payloadContainsPii(payload: unknown, forbiddenValues: string[] = []): string[] {
  const hits: string[] = [];
  const serialized = JSON.stringify(payload);
  for (const value of forbiddenValues) {
    const trimmed = value.trim();
    if (trimmed && serialized.includes(trimmed)) hits.push(trimmed);
  }
  const walk = (node: unknown, path: string) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${path}[${index}]`));
      return;
    }
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (PII_KEY_PATTERN.test(key) && !GA_ALLOWED_PARAM_KEYS.has(key) && !GA_ENVELOPE_KEYS.has(key)) hits.push(path ? `${path}.${key}` : key);
      walk(value, path ? `${path}.${key}` : key);
    }
  };
  walk(payload, "");
  return hits;
}

function scrapNetLb(ticket: TicketLike): number {
  return (ticket.scrapLines ?? []).reduce((sum, line) => sum + weightLb(line.billableWeight ?? line.netWeight), 0);
}

function scrapMaterials(ticket: TicketLike): { material: string; category: string; lineCount: number } {
  const lines = ticket.scrapLines ?? [];
  const names = [...new Set(lines.map((line) => clip(line.metalName || "")).filter(Boolean))];
  const categories = [...new Set(lines.map((line) => clip(line.metalCategory || "")).filter(Boolean))];
  return {
    material: names.length === 1 ? names[0] : names.length > 1 ? "mixed" : "unknown",
    category: categories.length === 1 ? categories[0] : categories.length > 1 ? "mixed" : "unknown",
    lineCount: lines.length,
  };
}

function paidAt(ticket: TicketLike): string | undefined {
  return ticket.buying?.payment?.paidAt || ticket.createdAt;
}

function paidMethod(ticket: TicketLike): string {
  return paymentMethod(ticket.buying?.payment?.method || ticket.payoutMethod);
}

function paidAmount(ticket: TicketLike): number {
  return money(ticket.buying?.payment?.amount ?? ticket.finalPayout);
}

export function isScrapPaid(ticket: TicketLike): boolean {
  if (ticket.ticketType !== "SCRAP_METAL") return false;
  if (ticket.status === "VOIDED" || ticket.buying?.stage === "VOIDED") return false;
  return ticket.buying?.stage === "PAID" || Boolean(ticket.buying?.payment);
}

export function isCarBought(ticket: TicketLike): boolean {
  return ticket.ticketType === "CAR_SALVAGE" && ticket.status !== "VOIDED" && Boolean(ticket.id);
}

export function buildScaleTicketPaidEvents(ticket: TicketLike, now = Date.now()): QueuedGaEvent[] {
  if (!ticket.id || !isScrapPaid(ticket) || isEventTooOld(paidAt(ticket), now)) return [];
  const occurredAt = paidAt(ticket) || new Date(now).toISOString();
  const net = scrapNetLb(ticket);
  const materials = scrapMaterials(ticket);
  const paid: QueuedGaEvent = {
    eventKey: `scale_ticket_paid:${ticket.id}`,
    occurredAt,
    event: {
      name: GA_EVENT_NAMES.scaleTicketPaid,
      timestamp_micros: timestampMicros(occurredAt, now),
      params: sanitizeGaParams({
        currency: "USD",
        value: paidAmount(ticket),
        ticket_type: "scrap_metal",
        payment_method: paidMethod(ticket),
        material: materials.material,
        material_category: materials.category,
        weight_lb: net,
        weight_tons: tonsFromLb(net),
        line_count: materials.lineCount,
      }),
    },
  };
  const lines = (ticket.scrapLines ?? []).flatMap((line, index) => {
    const lineId = line.id || `line-${index + 1}`;
    const lineWeight = weightLb(line.billableWeight ?? line.netWeight);
    return [{
      eventKey: `scale_ticket_material:${ticket.id}:${lineId}`,
      occurredAt,
      event: {
        name: GA_EVENT_NAMES.scaleTicketMaterial,
        timestamp_micros: timestampMicros(occurredAt, now),
        params: sanitizeGaParams({
          ticket_type: "scrap_metal",
          payment_method: paidMethod(ticket),
          material: clip(line.metalName || "unknown"),
          material_category: clip(line.metalCategory || "unknown"),
          weight_lb: lineWeight,
          weight_tons: tonsFromLb(lineWeight),
          line_value: money(line.lineTotal),
          currency: "USD",
        }),
      },
    } satisfies QueuedGaEvent];
  });
  return [paid, ...lines];
}

export function buildCarBoughtEvent(ticket: TicketLike, now = Date.now()): QueuedGaEvent | null {
  if (!ticket.id || !isCarBought(ticket) || isEventTooOld(ticket.createdAt, now)) return null;
  const occurredAt = ticket.createdAt || new Date(now).toISOString();
  const weight = weightLb(ticket.carRecord?.vehicleWeightLbs);
  const value = money(ticket.carRecord?.purchasePrice ?? ticket.carRecord?.totalPayout ?? ticket.finalPayout);
  return {
    eventKey: `car_bought:${ticket.id}`,
    occurredAt,
    event: {
      name: GA_EVENT_NAMES.carBought,
      timestamp_micros: timestampMicros(occurredAt, now),
      params: sanitizeGaParams({
        currency: "USD",
        value,
        ticket_type: "car_salvage",
        payment_method: paymentMethod(ticket.payoutMethod),
        car_category: "complete_car",
        weight_lb: weight,
        weight_tons: tonsFromLb(weight),
      }),
    },
  };
}

export function buildTicketVoidedEvent(ticket: TicketLike, now = Date.now()): QueuedGaEvent | null {
  if (!ticket.id || ticket.status !== "VOIDED") return null;
  const occurredAt = ticket.voidedAt || new Date(now).toISOString();
  if (isEventTooOld(occurredAt, now)) return null;
  const isCar = ticket.ticketType === "CAR_SALVAGE";
  const net = isCar ? weightLb(ticket.carRecord?.vehicleWeightLbs) : scrapNetLb(ticket);
  const materials = isCar ? { material: "complete_car", category: "complete_car" } : scrapMaterials(ticket);
  const wasPaid = Boolean(ticket.buying?.payment) || ticket.buying?.stage === "PAID" || (!ticket.buying && ticket.ticketType === "CAR_SALVAGE");
  return {
    eventKey: `ticket_voided:${ticket.id}`,
    occurredAt,
    event: {
      name: GA_EVENT_NAMES.ticketVoided,
      timestamp_micros: timestampMicros(occurredAt, now),
      params: sanitizeGaParams({
        currency: "USD",
        value: isCar ? money(ticket.carRecord?.purchasePrice ?? ticket.finalPayout) : paidAmount(ticket),
        ticket_type: ticketTypeParam(ticket.ticketType),
        payment_method: paidMethod(ticket),
        material: materials.material,
        material_category: materials.category,
        weight_lb: net,
        weight_tons: tonsFromLb(net),
        car_category: isCar ? "complete_car" : undefined,
        voided_paid: wasPaid ? 1 : 0,
      }),
    },
  };
}

export function buildCarLeadEvent(lead: LeadLike, now = Date.now()): QueuedGaEvent | null {
  if (!lead.id) return null;
  const occurredAt = lead.submittedAt || lead.createdAt || new Date(now).toISOString();
  if (isEventTooOld(occurredAt, now)) return null;
  return {
    eventKey: `car_lead_received:${lead.id}`,
    occurredAt,
    event: {
      name: GA_EVENT_NAMES.carLeadReceived,
      timestamp_micros: timestampMicros(occurredAt, now),
      params: sanitizeGaParams({
        lead_runs: yesNoUnknown(lead.runs),
        lead_has_title: yesNoUnknown(lead.hasTitle),
      }),
    },
  };
}

export function buildPeopleCounterDayEvent(day: PeopleCounterDayLike, occurredAt: string, now = Date.now()): QueuedGaEvent | null {
  if (!day.counterId || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || isEventTooOld(occurredAt, now)) return null;
  return {
    eventKey: `people_counter_day:${day.date}:${day.counterId}`,
    occurredAt,
    event: {
      name: GA_EVENT_NAMES.peopleCounterDay,
      timestamp_micros: timestampMicros(occurredAt, now),
      params: sanitizeGaParams({
        counter_id: day.counterId,
        count_forward: Math.max(0, Math.round(day.displayForward) || 0),
        count_reverse: Math.max(0, Math.round(day.displayReverse) || 0),
        business_date: day.date,
        incomplete: day.incomplete ? 1 : 0,
      }),
    },
  };
}

export function buildPeopleCounterAdjustEvent(
  day: PeopleCounterDayLike,
  previous: { countForward: number; countReverse: number },
  occurredAt: string,
  now = Date.now(),
): QueuedGaEvent | null {
  const nextForward = Math.max(0, Math.round(day.displayForward) || 0);
  const nextReverse = Math.max(0, Math.round(day.displayReverse) || 0);
  const deltaForward = nextForward - previous.countForward;
  const deltaReverse = nextReverse - previous.countReverse;
  if (!deltaForward && !deltaReverse) return null;
  if (isEventTooOld(occurredAt, now)) return null;
  return {
    eventKey: `people_counter_adjust:${day.date}:${day.counterId}:${nextForward}:${nextReverse}`,
    occurredAt,
    event: {
      name: GA_EVENT_NAMES.peopleCounterAdjust,
      timestamp_micros: timestampMicros(occurredAt, now),
      params: sanitizeGaParams({
        counter_id: day.counterId,
        count_forward: nextForward,
        count_reverse: nextReverse,
        delta_forward: deltaForward,
        delta_reverse: deltaReverse,
        business_date: day.date,
        incomplete: day.incomplete ? 1 : 0,
      }),
    },
  };
}

export function buildDebugTestEvent(now = Date.now()): QueuedGaEvent {
  const occurredAt = new Date(now).toISOString();
  return {
    eventKey: `ga_debug_test:${now}`,
    occurredAt,
    event: {
      name: GA_EVENT_NAMES.debugTest,
      timestamp_micros: timestampMicros(occurredAt, now),
      params: sanitizeGaParams({
        debug_mode: 1,
        engagement_time_msec: 1,
        ticket_type: "scrap_metal",
        payment_method: "cash",
        material: "test",
        weight_lb: 1,
        weight_tons: tonsFromLb(1),
        value: 0,
        currency: "USD",
      }),
    },
  };
}

export function ticketAnalyticsChanges(previous: TicketLike[], next: TicketLike[], now = Date.now()): QueuedGaEvent[] {
  const before = new Map(previous.filter((ticket) => ticket.id).map((ticket) => [ticket.id as string, ticket]));
  const events: QueuedGaEvent[] = [];
  for (const ticket of next) {
    if (!ticket.id) continue;
    const old = before.get(ticket.id);
    if (ticket.buying) {
      if (ticket.status === "VOIDED" && old && old.status !== "VOIDED") {
        const voided = buildTicketVoidedEvent(ticket, now);
        if (voided) events.push(voided);
      }
      continue;
    }
    if (!old && isCarBought(ticket)) {
      const bought = buildCarBoughtEvent(ticket, now);
      if (bought) events.push(bought);
    }
    if (ticket.status === "VOIDED" && (!old || old.status !== "VOIDED")) {
      const voided = buildTicketVoidedEvent({ ...ticket, voidedAt: ticket.voidedAt || new Date(now).toISOString() }, now);
      if (voided) events.push(voided);
    }
    if (!ticket.buying && ticket.ticketType === "SCRAP_METAL" && ticket.status === "COMPLETED" && (!old || old.status !== "COMPLETED")) {
      events.push(...buildScaleTicketPaidEvents({ ...ticket, buying: { stage: "PAID", payment: { paidAt: ticket.createdAt, method: ticket.payoutMethod, amount: ticket.finalPayout } } }, now));
    }
  }
  return events;
}
