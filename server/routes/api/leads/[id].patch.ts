import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { auditFor, recordAudit } from "../../../utils/audit";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";
import { isLeadStatus, leadText, loadLeadForwards, optionalLeadText, quotedAmountFromBody, toLead, yesNoFromBody, type LeadRow } from "../../../utils/leads";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const id = leadId(getRouterParam(event, "id"));
  const body = await readBody<Record<string, unknown>>(event);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: "Lead details must be a JSON object" });
  }

  const sets: string[] = [];
  const values: unknown[] = [id];
  const push = (column: string, value: unknown) => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };

  if ("sellerName" in body || "name" in body) push("seller_name", leadText(body.sellerName ?? body.name, 120));
  if ("location" in body) push("location", leadText(body.location, 200));
  if ("yearMakeModel" in body) {
    const yearMakeModel = leadText(body.yearMakeModel, 200);
    if (!yearMakeModel) throw createError({ statusCode: 400, statusMessage: "Year, make, and model is required" });
    push("year_make_model", yearMakeModel);
  }
  if ("runs" in body) push("runs", yesNoFromBody(body.runs));
  if ("hasTitle" in body) push("has_title", yesNoFromBody(body.hasTitle));
  if ("phone" in body) {
    const phone = leadText(body.phone, 40);
    if (!phone) throw createError({ statusCode: 400, statusMessage: "Phone number is required" });
    push("phone", phone);
  }
  if ("otherInfo" in body) push("other_info", optionalLeadText(body.otherInfo, 2000, "Other info"));
  if ("status" in body) {
    if (!isLeadStatus(body.status)) throw createError({ statusCode: 400, statusMessage: "Select a valid lead status" });
    push("status", body.status);
  }
  if ("quotedAmount" in body) push("quoted_amount", quotedAmountFromBody(body.quotedAmount));
  if ("notes" in body) {
    if (body.notes != null && typeof body.notes !== "string") throw createError({ statusCode: 400, statusMessage: "Notes must be text" });
    push("notes", leadText(body.notes, 2000) || null);
  }
  if (sets.length === 0) throw createError({ statusCode: 400, statusMessage: "Nothing to update" });

  sets.push("updated_at = NOW()");
  const result = await query<LeadRow>(`
    UPDATE leads SET ${sets.join(", ")}
    WHERE id = $1
    RETURNING *
  `, values);
  if (!result.rows[0]) throw createError({ statusCode: 404, statusMessage: "Lead not found" });
  const forwards = await loadLeadForwards([id]);
  const lead = toLead(result.rows[0], forwards.get(id) ?? []);
  await recordAudit(auditFor(user, {
    action: "lead.update",
    entity: "lead",
    entityId: lead.id,
    detail: { yearMakeModel: lead.yearMakeModel, status: lead.status },
  }));
  return lead;
});

function leadId(value: string | undefined) {
  const id = value?.trim() ?? "";
  if (!id || id.length > 80) throw createError({ statusCode: 400, statusMessage: "Lead ID is required" });
  return id;
}
