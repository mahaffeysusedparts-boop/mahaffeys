import { randomUUID } from "node:crypto";
import type { QueryResultRow } from "pg";
import { createError } from "nitro/h3";
import { formatLeadForwardText } from "../../src/utils/leadForwardText";
import { query } from "./db";
import { parseYesNo, type YesNoUnknown } from "./wixLeadPayload";

export const LEAD_STATUSES = ["NEW", "CALLED", "QUOTED", "FORWARDED", "BOUGHT", "PASSED"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_FORWARD_METHODS = ["sms", "messages", "copy"] as const;
export type LeadForwardMethod = (typeof LEAD_FORWARD_METHODS)[number];

export interface LeadForward {
  id: string;
  leadId: string;
  phone: string;
  method: LeadForwardMethod;
  messageBody: string;
  smsSent: boolean;
  forwardedBy: string | null;
  forwardedByName: string | null;
  forwardedAt: string;
}

export interface Lead {
  id: string;
  sellerName: string;
  location: string;
  yearMakeModel: string;
  runs: YesNoUnknown;
  hasTitle: YesNoUnknown;
  phone: string;
  otherInfo: string | null;
  status: LeadStatus;
  quotedAmount: number | null;
  notes: string | null;
  source: string;
  externalSubmissionId: string | null;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
  forwards: LeadForward[];
}

export interface LeadRow extends QueryResultRow {
  id: string;
  seller_name?: string | null;
  location?: string | null;
  year_make_model: string;
  runs: YesNoUnknown;
  has_title: YesNoUnknown;
  phone: string;
  other_info?: string | null;
  status: LeadStatus;
  quoted_amount: string | number | null;
  notes: string | null;
  source: string;
  external_submission_id: string | null;
  submitted_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface LeadForwardRow extends QueryResultRow {
  id: string;
  lead_id: string;
  phone: string;
  method: LeadForwardMethod;
  message_body: string;
  sms_sent: boolean;
  forwarded_by: string | null;
  forwarded_by_name: string | null;
  forwarded_at: Date | string;
}

export interface LeadWrite {
  sellerName: string;
  location: string;
  yearMakeModel: string;
  runs: YesNoUnknown;
  hasTitle: YesNoUnknown;
  phone: string;
  otherInfo: string | null;
  status: LeadStatus;
  quotedAmount: number | null;
  notes: string | null;
  source: string;
  externalSubmissionId: string | null;
  submittedAt: Date;
}

export const INSERT_LEAD_SQL = `
  INSERT INTO leads (
    id, seller_name, location, year_make_model, runs, has_title, phone, other_info,
    status, quoted_amount, notes, source, external_submission_id, submitted_at, created_at, updated_at
  ) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8,
    $9, $10, $11, $12, $13, $14, $15, $15
  )
  ON CONFLICT (external_submission_id) WHERE external_submission_id IS NOT NULL
  DO NOTHING
  RETURNING *
`;

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function toLead(row: LeadRow, forwards: LeadForward[] = []): Lead {
  const quoted = row.quoted_amount == null || row.quoted_amount === "" ? null : Number(row.quoted_amount);
  return {
    id: row.id,
    sellerName: row.seller_name?.trim() || "",
    location: row.location?.trim() || "",
    yearMakeModel: row.year_make_model,
    runs: row.runs,
    hasTitle: row.has_title,
    phone: row.phone,
    otherInfo: row.other_info?.trim() || null,
    status: row.status,
    quotedAmount: quoted != null && Number.isFinite(quoted) ? quoted : null,
    notes: row.notes,
    source: row.source,
    externalSubmissionId: row.external_submission_id,
    submittedAt: asIso(row.submitted_at),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
    forwards,
  };
}

export function toLeadForward(row: LeadForwardRow): LeadForward {
  return {
    id: row.id,
    leadId: row.lead_id,
    phone: row.phone,
    method: row.method,
    messageBody: row.message_body,
    smsSent: Boolean(row.sms_sent),
    forwardedBy: row.forwarded_by,
    forwardedByName: row.forwarded_by_name,
    forwardedAt: asIso(row.forwarded_at),
  };
}

export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === "string" && (LEAD_STATUSES as readonly string[]).includes(value);
}

export function isLeadForwardMethod(value: unknown): value is LeadForwardMethod {
  return typeof value === "string" && (LEAD_FORWARD_METHODS as readonly string[]).includes(value);
}

export function leadWriteFromBody(body: Record<string, unknown>, sourceDefault: string): LeadWrite {
  const yearMakeModel = text(body.yearMakeModel, 200);
  const phone = text(body.phone, 40);
  if (!yearMakeModel) throw createError({ statusCode: 400, statusMessage: "Year, make, and model is required" });
  if (!phone) throw createError({ statusCode: 400, statusMessage: "Phone number is required" });
  const status = body.status == null || body.status === "" ? "NEW" : body.status;
  if (!isLeadStatus(status)) throw createError({ statusCode: 400, statusMessage: "Select a valid lead status" });
  const source = text(body.source, 80) || sourceDefault;
  return {
    sellerName: text(body.sellerName ?? body.name, 120),
    location: text(body.location, 200),
    yearMakeModel,
    runs: yesNoFromBody(body.runs),
    hasTitle: yesNoFromBody(body.hasTitle),
    phone,
    otherInfo: optionalText(body.otherInfo, 2000, "Other info"),
    status,
    quotedAmount: quotedAmountFromBody(body.quotedAmount),
    notes: optionalText(body.notes, 2000, "Notes"),
    source,
    externalSubmissionId: optionalText(body.externalSubmissionId, 200, "Submission id"),
    submittedAt: submittedAtFromBody(body.submittedAt),
  };
}

export async function insertLead(input: LeadWrite) {
  const id = `lead-${randomUUID()}`;
  const createdAt = new Date();
  const values = [
    id,
    input.sellerName,
    input.location,
    input.yearMakeModel,
    input.runs,
    input.hasTitle,
    input.phone,
    input.otherInfo,
    input.status,
    input.quotedAmount,
    input.notes,
    input.source,
    input.externalSubmissionId,
    input.submittedAt,
    createdAt,
  ];
  const inserted = await query<LeadRow>(INSERT_LEAD_SQL, values);
  if (inserted.rows[0]) return { lead: toLead(inserted.rows[0]), duplicate: false };
  if (!input.externalSubmissionId) throw createError({ statusCode: 500, statusMessage: "Could not save this lead" });
  const existing = await query<LeadRow>("SELECT * FROM leads WHERE external_submission_id = $1", [input.externalSubmissionId]);
  if (!existing.rows[0]) throw createError({ statusCode: 409, statusMessage: "Could not save this lead" });
  return { lead: toLead(existing.rows[0]), duplicate: true };
}

export async function loadLeadForwards(leadIds: string[]) {
  const grouped = new Map<string, LeadForward[]>();
  if (leadIds.length === 0) return grouped;
  const result = await query<LeadForwardRow>(`
    SELECT * FROM lead_forwards
    WHERE lead_id = ANY($1::text[])
    ORDER BY forwarded_at DESC
  `, [leadIds]);
  for (const row of result.rows) {
    const list = grouped.get(row.lead_id) ?? [];
    list.push(toLeadForward(row));
    grouped.set(row.lead_id, list);
  }
  return grouped;
}

export async function recentForwardNumbers(limit = 8) {
  const result = await query<{ phone: string }>(`
    SELECT phone
    FROM lead_forwards
    GROUP BY phone
    ORDER BY MAX(forwarded_at) DESC
    LIMIT $1
  `, [limit]);
  return result.rows.map((row) => row.phone);
}

export async function recordLeadForward(input: {
  lead: Lead;
  phone: string;
  method: LeadForwardMethod;
  smsSent: boolean;
  userId: string;
  userName: string;
}) {
  const id = `fwd-${randomUUID()}`;
  const messageBody = formatLeadForwardText(input.lead);
  const inserted = await query<LeadForwardRow>(`
    INSERT INTO lead_forwards (
      id, lead_id, phone, method, message_body, sms_sent, forwarded_by, forwarded_by_name, forwarded_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
    RETURNING *
  `, [id, input.lead.id, input.phone, input.method, messageBody, input.smsSent, input.userId, input.userName]);

  const nextStatus = input.lead.status === "BOUGHT" || input.lead.status === "PASSED" ? input.lead.status : "FORWARDED";
  const updated = await query<LeadRow>(`
    UPDATE leads SET status = $2, updated_at = NOW()
    WHERE id = $1
    RETURNING *
  `, [input.lead.id, nextStatus]);
  if (!updated.rows[0] || !inserted.rows[0]) throw createError({ statusCode: 500, statusMessage: "Could not record this forward" });
  const forwards = await loadLeadForwards([input.lead.id]);
  return { lead: toLead(updated.rows[0], forwards.get(input.lead.id) ?? []), forward: toLeadForward(inserted.rows[0]), messageBody };
}

export function yesNoFromBody(value: unknown): YesNoUnknown {
  if (value == null || value === "") return "Unknown";
  if (value === "Yes" || value === "No" || value === "Unknown") return value;
  if (typeof value === "string") return parseYesNo(value);
  throw createError({ statusCode: 400, statusMessage: "Runs and title must be Yes, No, or Unknown" });
}

export function quotedAmountFromBody(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") {
    throw createError({ statusCode: 400, statusMessage: "Quoted amount must be a dollar amount from 0 to 1000000" });
  }
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) {
    throw createError({ statusCode: 400, statusMessage: "Quoted amount must be a dollar amount from 0 to 1000000" });
  }
  return Math.round(amount * 100) / 100;
}

export function optionalLeadText(value: unknown, max: number, label: string) {
  return optionalText(value, max, label);
}

export function leadText(value: unknown, max: number) {
  return text(value, max);
}

function optionalText(value: unknown, max: number, label: string) {
  if (value == null) return null;
  if (typeof value !== "string") throw createError({ statusCode: 400, statusMessage: `${label} must be text` });
  const trimmed = value.trim().slice(0, max);
  return trimmed || null;
}

function submittedAtFromBody(value: unknown) {
  if (value == null || value === "") return new Date();
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw createError({ statusCode: 400, statusMessage: "Submitted time must be a valid date" });
  }
  return new Date(value);
}

function asIso(value: Date | string) {
  if (value instanceof Date) return value.toISOString();
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : value;
}
