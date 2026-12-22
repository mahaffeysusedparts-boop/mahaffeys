import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { auditFor, recordAudit } from "../../../utils/audit";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const id = leadId(getRouterParam(event, "id"));
  const result = await query<{ id: string }>("DELETE FROM leads WHERE id = $1 RETURNING id", [id]);
  if (!result.rows[0]) throw createError({ statusCode: 404, statusMessage: "Lead not found" });
  await recordAudit(auditFor(user, {
    action: "lead.delete",
    entity: "lead",
    entityId: id,
    detail: {},
  }));
  return { ok: true, id };
});

function leadId(value: string | undefined) {
  const id = value?.trim() ?? "";
  if (!id || id.length > 80) throw createError({ statusCode: 400, statusMessage: "Lead ID is required" });
  return id;
}
