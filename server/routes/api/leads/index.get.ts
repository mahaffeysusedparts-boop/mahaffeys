import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";
import { isLeadStatus, LEAD_STATUSES, loadLeadForwards, recentForwardNumbers, toLead, type LeadRow, type LeadStatus } from "../../../utils/leads";
import { smsConfigured } from "../../../utils/leadSms";
import { readConfiguredWebhookSecret } from "../../../utils/wixLeadPayload";

interface CountRow {
  count: string;
}

interface StatusCountRow {
  status: LeadStatus;
  count: string;
}

export default defineHandler(async (event) => {
  await requireUser(event);
  const params = getQuery(event);
  const search = String(params.search || "").trim().slice(0, 120);
  const statusParam = String(params.status || "").trim();
  if (statusParam && statusParam.toUpperCase() !== "ALL" && !isLeadStatus(statusParam)) {
    throw createError({ statusCode: 400, statusMessage: "Select a valid lead status" });
  }
  const status = statusParam && statusParam.toUpperCase() !== "ALL" ? statusParam : "";
  const requestedPage = Number.parseInt(String(params.page || "1"), 10);
  const requestedPageSize = Number.parseInt(String(params.pageSize || "50"), 10);
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const pageSize = Number.isFinite(requestedPageSize) ? Math.min(100, Math.max(1, requestedPageSize)) : 50;
  const offset = (page - 1) * pageSize;

  const filters: string[] = [];
  const values: unknown[] = [];
  if (status) {
    values.push(status);
    filters.push(`status = $${values.length}`);
  }
  if (search) {
    values.push(`%${search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`);
    filters.push(`(
      year_make_model ILIKE $${values.length} ESCAPE '\\'
      OR phone ILIKE $${values.length} ESCAPE '\\'
      OR seller_name ILIKE $${values.length} ESCAPE '\\'
      OR location ILIKE $${values.length} ESCAPE '\\'
      OR COALESCE(other_info, '') ILIKE $${values.length} ESCAPE '\\'
    )`);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const limitIndex = values.length + 1;
  const offsetIndex = values.length + 2;

  const [leadResult, countResult, statusResult, recentNumbers] = await Promise.all([
    query<LeadRow>(`
      SELECT * FROM leads
      ${where}
      ORDER BY submitted_at DESC, created_at DESC
      LIMIT $${limitIndex} OFFSET $${offsetIndex}
    `, [...values, pageSize, offset]),
    query<CountRow>(`SELECT COUNT(*)::text AS count FROM leads ${where}`, values),
    query<StatusCountRow>("SELECT status, COUNT(*)::text AS count FROM leads GROUP BY status"),
    recentForwardNumbers(),
  ]);

  const counts = Object.fromEntries(LEAD_STATUSES.map((leadStatus) => [leadStatus, 0])) as Record<LeadStatus, number>;
  for (const row of statusResult.rows) {
    if (isLeadStatus(row.status)) counts[row.status] = Number(row.count || 0);
  }
  const total = Number(countResult.rows[0]?.count || 0);
  const forwards = await loadLeadForwards(leadResult.rows.map((row) => row.id));
  return {
    leads: leadResult.rows.map((row) => toLead(row, forwards.get(row.id) ?? [])),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    newCount: counts.NEW,
    counts,
    webhookConfigured: Boolean(readConfiguredWebhookSecret()),
    smsConfigured: smsConfigured(),
    recentForwardNumbers: recentNumbers,
  };
});
