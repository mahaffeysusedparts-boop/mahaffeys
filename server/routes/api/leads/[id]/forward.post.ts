import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { auditFor, recordAudit } from "../../../../utils/audit";
import { requireUser } from "../../../../utils/auth";
import { query } from "../../../../utils/db";
import { formatLeadForwardText, isForwardPhone } from "../../../../../src/utils/leadForwardText";
import { sendLeadSms, smsConfigured } from "../../../../utils/leadSms";
import { isLeadForwardMethod, loadLeadForwards, recordLeadForward, toLead, type LeadRow } from "../../../../utils/leads";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const id = leadId(getRouterParam(event, "id"));
  const body = await readBody<Record<string, unknown>>(event);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: "Forward details must be a JSON object" });
  }
  const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 40) : "";
  if (!isForwardPhone(phone)) throw createError({ statusCode: 400, statusMessage: "Enter a valid phone number" });
  const method = body.method == null || body.method === "" ? (smsConfigured() ? "sms" : "messages") : body.method;
  if (!isLeadForwardMethod(method)) throw createError({ statusCode: 400, statusMessage: "Select how to forward this lead" });

  const existing = await query<LeadRow>("SELECT * FROM leads WHERE id = $1", [id]);
  if (!existing.rows[0]) throw createError({ statusCode: 404, statusMessage: "Lead not found" });
  const forwards = await loadLeadForwards([id]);
  const lead = toLead(existing.rows[0], forwards.get(id) ?? []);

  let smsSent = false;
  if (method === "sms") {
    if (!smsConfigured()) throw createError({ statusCode: 503, statusMessage: "SMS is not configured. Open Messages or copy the lead text." });
    const result = await sendLeadSms(phone, formatLeadForwardText(lead));
    if (!result.sent) throw createError({ statusCode: 502, statusMessage: result.reason });
    smsSent = true;
  }

  const recorded = await recordLeadForward({
    lead,
    phone,
    method,
    smsSent,
    userId: user.id,
    userName: user.fullName,
  });
  await recordAudit(auditFor(user, {
    action: "lead.forward",
    entity: "lead",
    entityId: lead.id,
    detail: { phone, method, smsSent, yearMakeModel: lead.yearMakeModel },
  }));
  return {
    ok: true,
    smsConfigured: smsConfigured(),
    smsSent,
    smsError: null,
    messageBody: recorded.messageBody,
    lead: recorded.lead,
    forward: recorded.forward,
  };
});

function leadId(value: string | undefined) {
  const id = value?.trim() ?? "";
  if (!id || id.length > 80) throw createError({ statusCode: 400, statusMessage: "Lead ID is required" });
  return id;
}
