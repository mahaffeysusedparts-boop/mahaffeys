import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";
import { loadLeadForwards, toLead, type LeadRow } from "../../../utils/leads";

export default defineHandler(async (event) => {
  await requireUser(event);
  const id = leadId(getRouterParam(event, "id"));
  const result = await query<LeadRow>("SELECT * FROM leads WHERE id = $1", [id]);
  if (!result.rows[0]) throw createError({ statusCode: 404, statusMessage: "Lead not found" });
  const forwards = await loadLeadForwards([id]);
  return toLead(result.rows[0], forwards.get(id) ?? []);
});

function leadId(value: string | undefined) {
  const id = value?.trim() ?? "";
  if (!id || id.length > 80) throw createError({ statusCode: 400, statusMessage: "Lead ID is required" });
  return id;
}
