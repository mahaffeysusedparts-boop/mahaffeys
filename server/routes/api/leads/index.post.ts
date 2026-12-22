import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { auditFor, recordAudit } from "../../../utils/audit";
import { requireUser } from "../../../utils/auth";
import { insertLead, leadWriteFromBody } from "../../../utils/leads";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const body = await readBody<Record<string, unknown>>(event);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: "Lead details must be a JSON object" });
  }
  const { lead } = await insertLead(leadWriteFromBody(body, "Manual"));
  await recordAudit(auditFor(user, {
    action: "lead.create",
    entity: "lead",
    entityId: lead.id,
    detail: { yearMakeModel: lead.yearMakeModel, source: lead.source, status: lead.status },
  }));
  return lead;
});
