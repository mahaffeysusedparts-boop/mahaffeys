import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireUser, readBody, getQuery, getRequestHeaders, getRouterParam, query, recordAudit, queries } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  readBody: vi.fn(),
  getQuery: vi.fn(),
  getRequestHeaders: vi.fn(),
  getRouterParam: vi.fn(),
  query: vi.fn(),
  recordAudit: vi.fn(),
  queries: [] as Array<{ sql: string; values: unknown[] }>,
}));

vi.mock("nitro", () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock("nitro/h3", () => ({
  readBody,
  getQuery,
  getRequestHeaders,
  getRouterParam,
  assertBodySize: vi.fn(),
  createError: ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) => Object.assign(new Error(statusMessage), { statusCode, statusMessage }),
}));
vi.mock("./auth", () => ({ requireUser }));
vi.mock("./db", () => ({ query }));
vi.mock("./audit", () => ({
  auditFor: (user: { id?: string; fullName?: string }, entry: object) => ({ ...entry, userId: user?.id ?? null, userName: user?.fullName || "Unknown user" }),
  recordAudit,
}));

import listRoute from "../routes/api/leads/index.get";
import createRoute from "../routes/api/leads/index.post";
import getRoute from "../routes/api/leads/[id].get";
import updateRoute from "../routes/api/leads/[id].patch";
import deleteRoute from "../routes/api/leads/[id].delete";
import webhookRoute from "../routes/api/leads/wix-webhook.post";
import carLeadsWebhookRoute from "../routes/api/car-leads/webhook.post";
import forwardRoute from "../routes/api/leads/[id]/forward.post";
import { WIX_SELL_YOUR_JUNK_CAR_FORM_ID } from "./wixLeadPayload";

const list = listRoute as unknown as (event: object) => Promise<Record<string, unknown>>;
const create = createRoute as unknown as (event: object) => Promise<Record<string, unknown>>;
const getOne = getRoute as unknown as (event: object) => Promise<Record<string, unknown>>;
const update = updateRoute as unknown as (event: object) => Promise<Record<string, unknown>>;
const remove = deleteRoute as unknown as (event: object) => Promise<Record<string, unknown>>;
const webhook = webhookRoute as unknown as (event: object) => Promise<Record<string, unknown>>;
const carLeadsWebhook = carLeadsWebhookRoute as unknown as (event: object) => Promise<Record<string, unknown>>;
const forward = forwardRoute as unknown as (event: object) => Promise<Record<string, unknown>>;

const user = { id: "manager", fullName: "Yard Manager", role: "yard_manager" };
const leadRow = {
  id: "lead-1",
  seller_name: "Jane Doe",
  location: "Lancaster, SC",
  year_make_model: "2004 Honda Civic",
  runs: "Yes",
  has_title: "No",
  phone: "(864) 555-0199",
  other_info: "Needs a tow",
  status: "NEW",
  quoted_amount: "250.00",
  notes: "Left voicemail",
  source: "Wix Form",
  external_submission_id: "sub-exact",
  submitted_at: "2026-12-21T18:30:00.000Z",
  created_at: "2026-12-21T18:30:01.000Z",
  updated_at: "2026-12-21T18:30:01.000Z",
};

const forwardRow = {
  id: "fwd-1",
  lead_id: "lead-1",
  phone: "8035550100",
  method: "messages",
  message_body: "Mahaffey's junk car lead",
  sms_sent: false,
  forwarded_by: "manager",
  forwarded_by_name: "Yard Manager",
  forwarded_at: "2026-12-21T19:00:00.000Z",
};

const wixBody = {
  data: {
    formId: WIX_SELL_YOUR_JUNK_CAR_FORM_ID,
    submissionId: "sub-exact",
    submissionTime: "2026-12-21T18:30:00.000Z",
    submissions: {
      name_1a2b: "Jane Doe",
      location_2b3c: "Lancaster, SC",
      vehicle_year_make_model_4a1c: "2004 Honda Civic",
      does_it_run_7b2d: "Yes",
      has_title_9c3e: "No",
      phone_number_5d4f: "(864) 555-0199",
      other_info_on_the_car_6e5f: "Needs a tow",
    },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  queries.length = 0;
  vi.stubEnv("WIX_LEADS_WEBHOOK_SECRET", "");
  vi.stubEnv("CAR_LEADS_WEBHOOK_SECRET", "");
  vi.stubEnv("TWILIO_ACCOUNT_SID", "");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "");
  vi.stubEnv("TWILIO_FROM_NUMBER", "");
  requireUser.mockResolvedValue(user);
  getQuery.mockReturnValue({});
  getRequestHeaders.mockReturnValue({});
  getRouterParam.mockReturnValue("lead-1");
  readBody.mockResolvedValue({});
  query.mockImplementation(async (sql: string, values: unknown[] = []) => {
    queries.push({ sql, values });
    if (sql.includes("WHERE external_submission_id = $1")) return { rows: [] };
    if (sql.includes("INSERT INTO leads")) return { rows: [leadRow] };
    if (sql.includes("INSERT INTO lead_forwards")) return { rows: [forwardRow] };
    if (sql.includes("GROUP BY phone")) return { rows: [{ phone: "8035550100" }] };
    if (sql.includes("FROM lead_forwards")) return { rows: [forwardRow] };
    if (sql.includes("GROUP BY status")) return { rows: [{ status: "NEW", count: "2" }, { status: "CALLED", count: "1" }] };
    if (sql.includes("COUNT(*)")) return { rows: [{ count: "1" }] };
    if (sql.includes("UPDATE leads SET status = $2, updated_at = NOW()")) return { rows: [{ ...leadRow, status: "FORWARDED" }] };
    if (sql.includes("UPDATE leads")) return { rows: [{ ...leadRow, status: "CALLED", quoted_amount: "250.00", notes: "Left voicemail" }] };
    if (sql.includes("DELETE FROM leads")) return { rows: [{ id: "lead-1" }] };
    if (sql.includes("WHERE id = $1")) return { rows: [leadRow] };
    if (sql.includes("SELECT * FROM leads")) return { rows: [leadRow] };
    return { rows: [] };
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lead CRUD", () => {
  it("requires a signed-in employee and filters by status and vehicle or phone", async () => {
    requireUser.mockRejectedValueOnce(Object.assign(new Error("Authentication required"), { statusCode: 401 }));
    await expect(list({})).rejects.toMatchObject({ statusCode: 401 });
    expect(query).not.toHaveBeenCalled();

    getQuery.mockReturnValue({ status: "NEW", search: "100%_civic", page: "2", pageSize: "10" });
    const result = await list({});
    expect(result.leads).toEqual([expect.objectContaining({ id: "lead-1", sellerName: "Jane Doe", yearMakeModel: "2004 Honda Civic", quotedAmount: 250 })]);
    expect(result).toMatchObject({ page: 2, pageSize: 10, total: 1, newCount: 2, webhookConfigured: false, smsConfigured: false, recentForwardNumbers: ["8035550100"] });
    const listSql = queries.find((entry) => entry.sql.includes("SELECT * FROM leads"));
    expect(listSql?.sql).toContain("status = $1");
    expect(listSql?.sql).toContain("ILIKE $2 ESCAPE");
    expect(listSql?.sql).toContain("seller_name ILIKE");
    expect(listSql?.sql).toContain("location ILIKE");
    expect(listSql?.values).toEqual(["NEW", "%100\\%\\_civic%", 10, 10]);
  });

  it("rejects an unknown status filter", async () => {
    getQuery.mockReturnValue({ status: "SOLD" });
    await expect(list({})).rejects.toMatchObject({ statusCode: 400 });
    expect(query).not.toHaveBeenCalled();
  });

  it("creates, reads, updates, and deletes a lead", async () => {
    readBody.mockResolvedValueOnce({
      sellerName: " Pat Lee ",
      location: " Rock Hill ",
      yearMakeModel: "  1998 Ford F150 ",
      phone: "8645550100",
      otherInfo: " No keys ",
      runs: "yes",
      hasTitle: "No",
      quotedAmount: "150.5",
      notes: "Phone-in",
    });
    const created = await create({});
    expect(created).toMatchObject({ id: "lead-1", yearMakeModel: "2004 Honda Civic" });
    const insert = queries.find((entry) => entry.sql.includes("INSERT INTO leads"));
    expect(insert?.values.slice(1, 13)).toEqual([
      "Pat Lee", "Rock Hill", "1998 Ford F150", "Yes", "No", "8645550100", "No keys", "NEW", 150.5, "Phone-in", "Manual", null,
    ]);
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "lead.create", entity: "lead" }));

    await expect(getOne({})).resolves.toMatchObject({ id: "lead-1", phone: "(864) 555-0199" });

    readBody.mockResolvedValueOnce({ status: "CALLED", quotedAmount: 250, notes: "Left voicemail" });
    const updated = await update({});
    expect(updated).toMatchObject({ status: "CALLED", quotedAmount: 250, notes: "Left voicemail" });
    const patch = queries.find((entry) => entry.sql.includes("UPDATE leads"));
    expect(patch?.sql).toContain("status = $2");
    expect(patch?.sql).toContain("quoted_amount = $3");
    expect(patch?.sql).toContain("notes = $4");
    expect(patch?.sql).toContain("updated_at = NOW()");
    expect(patch?.values).toEqual(["lead-1", "CALLED", 250, "Left voicemail"]);

    await expect(remove({})).resolves.toEqual({ ok: true, id: "lead-1" });
    expect(queries.some((entry) => entry.sql.includes("DELETE FROM leads") && entry.values[0] === "lead-1")).toBe(true);
  });

  it("rejects incomplete leads and missing rows", async () => {
    readBody.mockResolvedValueOnce({ phone: "8645550100" });
    await expect(create({})).rejects.toMatchObject({ statusCode: 400, statusMessage: "Year, make, and model is required" });
    readBody.mockResolvedValueOnce({ yearMakeModel: "2004 Honda Civic", phone: "8645550100", quotedAmount: -5 });
    await expect(create({})).rejects.toMatchObject({ statusCode: 400 });
    readBody.mockResolvedValueOnce({});
    await expect(update({})).rejects.toMatchObject({ statusCode: 400, statusMessage: "Nothing to update" });
    query.mockResolvedValueOnce({ rows: [] });
    await expect(remove({})).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("Wix leads webhook", () => {
  it("fails closed when the secret is missing or wrong", async () => {
    await expect(webhook({})).rejects.toMatchObject({ statusCode: 503 });
    expect(requireUser).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();

    vi.stubEnv("CAR_LEADS_WEBHOOK_SECRET", "yard-secret");
    readBody.mockResolvedValue(wixBody);
    await expect(webhook({})).rejects.toMatchObject({ statusCode: 401 });
    getRequestHeaders.mockReturnValue({ "x-webhook-secret": "nope" });
    await expect(webhook({})).rejects.toMatchObject({ statusCode: 401 });
    getRequestHeaders.mockReturnValue({ authorization: "Bearer wrong-length" });
    await expect(webhook({})).rejects.toMatchObject({ statusCode: 401 });
    expect(query).not.toHaveBeenCalled();
  });

  it("accepts the secret from the header, bearer token, or query string", async () => {
    vi.stubEnv("WIX_LEADS_WEBHOOK_SECRET", "yard-secret");
    readBody.mockResolvedValue(wixBody);

    getRequestHeaders.mockReturnValueOnce({ "x-webhook-secret": "yard-secret" });
    await expect(webhook({})).resolves.toMatchObject({ ok: true, duplicate: false, lead: { sellerName: "Jane Doe", location: "Lancaster, SC", otherInfo: "Needs a tow", externalSubmissionId: "sub-exact", source: "Wix Form", status: "NEW" } });
    getRequestHeaders.mockReturnValueOnce({ "x-webhook-secret": "yard-secret" });
    await expect(carLeadsWebhook({})).resolves.toMatchObject({ ok: true });

    getRequestHeaders.mockReturnValueOnce({ authorization: "Bearer yard-secret" });
    await expect(webhook({})).resolves.toMatchObject({ ok: true });

    getQuery.mockReturnValueOnce({ secret: "yard-secret" });
    getRequestHeaders.mockReturnValueOnce({});
    await expect(webhook({})).resolves.toMatchObject({ ok: true });

    const insert = queries.find((entry) => entry.sql.includes("INSERT INTO leads"));
    expect(insert?.values.slice(1, 13)).toEqual([
      "Jane Doe", "Lancaster, SC", "2004 Honda Civic", "Yes", "No", "(864) 555-0199", "Needs a tow", "NEW", null, null, "Wix Form", "sub-exact",
    ]);
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "lead.webhook", userName: "Wix Form" }));
  });

  it("returns the existing lead when a Wix retry uses the same submission id", async () => {
    vi.stubEnv("WIX_LEADS_WEBHOOK_SECRET", "yard-secret");
    getRequestHeaders.mockReturnValue({ "x-webhook-secret": "yard-secret" });
    readBody.mockResolvedValue(wixBody);
    query.mockImplementation(async (sql: string, values: unknown[] = []) => {
      queries.push({ sql, values });
      if (sql.includes("INSERT INTO leads")) return { rows: [] };
      if (sql.includes("WHERE external_submission_id = $1")) return { rows: [leadRow] };
      if (sql.includes("FROM lead_forwards")) return { rows: [] };
      return { rows: [] };
    });

    const result = await webhook({});
    expect(result).toMatchObject({ ok: true, duplicate: true, lead: { id: "lead-1" } });
    expect(queries.some((entry) => entry.sql.includes("WHERE external_submission_id = $1") && entry.values[0] === "sub-exact")).toBe(true);
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it("rejects a webhook body that is not the Sell Your Junk Car form", async () => {
    vi.stubEnv("WIX_LEADS_WEBHOOK_SECRET", "yard-secret");
    getRequestHeaders.mockReturnValue({ "x-webhook-secret": "yard-secret" });
    readBody.mockResolvedValue({ formId: "other-form", yearMakeModel: "2004 Honda Civic", phone: "8645550199" });
    await expect(webhook({})).rejects.toMatchObject({ statusCode: 400, statusMessage: "This submission is for a different form" });
    expect(query).not.toHaveBeenCalled();
  });
});

describe("lead forwarding", () => {
  it("records a Messages forward and marks the lead Forwarded", async () => {
    readBody.mockResolvedValue({ phone: "8035550100", method: "messages" });
    const result = await forward({});
    expect(result).toMatchObject({ ok: true, smsSent: false, lead: { id: "lead-1", status: "FORWARDED" } });
    expect(String(result.messageBody)).toContain("Name: Jane Doe");
    expect(String(result.messageBody)).toContain("Vehicle: 2004 Honda Civic");
    expect(queries.some((entry) => entry.sql.includes("INSERT INTO lead_forwards") && entry.values[2] === "8035550100")).toBe(true);
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "lead.forward" }));
  });

  it("rejects a short phone number and SMS when Twilio is not configured", async () => {
    readBody.mockResolvedValueOnce({ phone: "555", method: "copy" });
    await expect(forward({})).rejects.toMatchObject({ statusCode: 400 });
    readBody.mockResolvedValueOnce({ phone: "8035550100", method: "sms" });
    await expect(forward({})).rejects.toMatchObject({ statusCode: 503 });
  });
});
