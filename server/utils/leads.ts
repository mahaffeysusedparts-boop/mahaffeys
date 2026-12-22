import { randomUUID } from "node:crypto";
import type { QueryResultRow } from "pg";
import { createError } from "nitro/h3";
import { query } from "./db";
import { parseYesNo, type YesNoUnknown } from "./wixLeadPayload";

export const LEAD_STATUSES = ["NEW", "CALLED", "QUOTED", "BOUGHT", "PASSED"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export interface Lead {
  id: string;
  yearMakeModel: string;
  runs: YesNoUnknown;
  hasTitle: YesNoUnknown;
  phone: string;
  status: LeadStatus;
  quotedAmount: number | null;
  notes: string | null;
  source: string;
  externalSubmissionId: string | null;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadRow extends QueryResultRow {
  id: string;
  year_make_model: string;
  runs: YesNoUnknown;
  has_title: YesNoUnknown;
  phone: string;
  status: LeadStatus;
  quoted_amount: string | number | null;
  notes: string | null;
  source: string;
  external_submission_id: string | null;
  submitted_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface LeadWrite {
  yearMakeModel: string;
  runs: YesNoUnknown;
  hasTitle: YesNoUnknown;
  phone: string;
  status: LeadStatus;
  quotedAmount: number | null;
  notes: string | null;
  source: string;
  externalSubmissionId: string | null;
  submittedAt: Date;
}

export const INSERT_LEAD_SQL = `
  INSERT INTO leads (
    id, year_make_model, runs, has_title, phone, status, quoted_amount, notes,
    source, external_submission_id, submitted_at, created_at, updated_at
  ) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8,
    $9, $10, $11, $12, $12
  )
  ON CONFLICT (external_submission_id) WHERE external_submission_id IS NOT NULL
  DO NOTHING
  RETURNING *
`;

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function toLead(row: LeadRow): Lead {
  const quoted = row.quoted_amount == null || row.quoted_amount === "" ? null : Number(row.quoted_amount);
  return {
    id: row.id,
    yearMakeModel: row.year_make_model,
    runs: row.runs,
    hasTitle: row.has_title,
    phone: row.phone,
    status: row.status,
    quotedAmount: quoted != null && Number.isFinite(quoted) ? quoted : null,
    notes: row.notes,
    source: row.source,
    externalSubmissionId: row.external_submission_id,
    submittedAt: asIso(row.submitted_at),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === "string" && (LEAD_STATUSES as readonly string[]).includes(value);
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
    yearMakeModel,
    runs: yesNoFromBody(body.runs),
    hasTitle: yesNoFromBody(body.hasTitle),
    phone,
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
    input.yearMakeModel,
    input.runs,
    input.hasTitle,
    input.phone,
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
