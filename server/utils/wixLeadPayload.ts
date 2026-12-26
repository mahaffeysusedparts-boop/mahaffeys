import { createHash, timingSafeEqual } from "node:crypto";

/** Wix form "Sell Your Junk Car" on mahaffeysusedparts.com. */
export const WIX_SELL_YOUR_JUNK_CAR_FORM_ID = "950b889f-5873-48fc-ae7d-6022d3bd8c3a";

export type YesNoUnknown = "Yes" | "No" | "Unknown";

export interface ParsedWixLead {
  sellerName: string;
  location: string;
  yearMakeModel: string;
  runs: YesNoUnknown;
  hasTitle: YesNoUnknown;
  phone: string;
  otherInfo: string | null;
  externalSubmissionId: string | null;
  submittedAt: string | null;
}

export type ParseWixLeadResult =
  | { ok: true; lead: ParsedWixLead }
  | { ok: false; error: string };

const FIELD_ALIASES = {
  sellerName: ["seller name", "full name", "your name", "customer name", "name"],
  location: ["location", "city", "address", "seller location"],
  yearMakeModel: ["vehicle year make model", "year make and model", "year make model"],
  runs: ["does it run", "runs"],
  hasTitle: ["do you have the title", "has the title", "has title"],
  phone: ["phone number", "phone"],
  otherInfo: ["other info on the car", "other info", "other information", "additional info", "comments"],
} as const;

const SUBMISSION_ID_KEYS = ["submission id", "external submission id", "form submission id", "wix submission id"];
const SUBMITTED_AT_KEYS = ["submission time", "submitted at", "created date", "date created", "submission date"];

interface FieldPair {
  key: string;
  value: string;
}

/** Compare webhook secrets without throwing when the lengths differ. */
export function webhookSecretsMatch(provided: string, expected: string) {
  const left = createHash("sha256").update(provided, "utf8").digest();
  const right = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(left, right);
}

/**
 * Shared secret for POST /api/leads/wix-webhook and POST /api/car-leads/webhook.
 * Empty means the endpoint stays closed.
 */
export function readConfiguredWebhookSecret() {
  for (const name of ["CAR_LEADS_WEBHOOK_SECRET", "WIX_LEADS_WEBHOOK_SECRET", "NITRO_CAR_LEADS_WEBHOOK_SECRET"]) {
    const value = process.env[name];
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

export function parseYesNo(value: string | undefined): YesNoUnknown {
  if (!value) return "Unknown";
  const normalized = value.trim().toLowerCase();
  if (normalized === "y" || normalized === "true" || normalized === "1" || normalized === "yes" || normalized.startsWith("yes ") || normalized.startsWith("yes,") || normalized.startsWith("yes.") || normalized.startsWith("yes/")) {
    return "Yes";
  }
  if (normalized === "n" || normalized === "false" || normalized === "0" || normalized === "no" || normalized.startsWith("no ") || normalized.startsWith("no,") || normalized.startsWith("no.") || normalized.startsWith("no/")) {
    return "No";
  }
  return "Unknown";
}

export function parseWixLeadPayload(body: unknown): ParseWixLeadResult {
  const parsed = coerceJson(body);
  if (!parsed.ok) return parsed;
  if (!parsed.value || typeof parsed.value !== "object" || Array.isArray(parsed.value)) {
    return { ok: false, error: "Webhook body must be a JSON object" };
  }

  const pairs: FieldPair[] = [];
  const submissionIds: string[] = [];
  const submittedAts: string[] = [];
  visit(parsed.value, pairs, submissionIds, submittedAts, 0);

  const formIds = pairs
    .filter((pair) => normalizeKey(pair.key) === "form id")
    .map((pair) => pair.value.toLowerCase());
  if (formIds.length > 0 && !formIds.includes(WIX_SELL_YOUR_JUNK_CAR_FORM_ID)) {
    return { ok: false, error: "This submission is for a different form" };
  }

  const yearMakeModel = firstField(pairs, FIELD_ALIASES.yearMakeModel)?.slice(0, 200) ?? "";
  const phone = firstField(pairs, FIELD_ALIASES.phone)?.slice(0, 40) ?? "";
  if (!yearMakeModel) return { ok: false, error: "Year, make, and model is required" };
  if (!phone) return { ok: false, error: "Phone number is required" };

  const submissionId = submissionIds.find((id) => id.toLowerCase() !== WIX_SELL_YOUR_JUNK_CAR_FORM_ID) ?? null;
  const otherInfo = firstField(pairs, FIELD_ALIASES.otherInfo)?.slice(0, 2000) ?? "";
  return {
    ok: true,
    lead: {
      sellerName: firstField(pairs, FIELD_ALIASES.sellerName)?.slice(0, 120) ?? "",
      location: firstField(pairs, FIELD_ALIASES.location)?.slice(0, 200) ?? "",
      yearMakeModel,
      runs: parseYesNo(firstField(pairs, FIELD_ALIASES.runs)),
      hasTitle: parseYesNo(firstField(pairs, FIELD_ALIASES.hasTitle)),
      phone,
      otherInfo: otherInfo || null,
      externalSubmissionId: submissionId ? submissionId.slice(0, 200) : null,
      submittedAt: submittedAts[0] ?? null,
    },
  };
}

function coerceJson(body: unknown): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof body !== "string") return { ok: true, value: body };
  const trimmed = body.trim();
  if (!trimmed) return { ok: false, error: "Webhook body must be JSON" };
  try {
    return { ok: true, value: JSON.parse(trimmed) as unknown };
  } catch {
    return { ok: false, error: "Webhook body must be JSON" };
  }
}

function visit(value: unknown, pairs: FieldPair[], submissionIds: string[], submittedAts: string[], depth: number) {
  if (depth > 8 || value == null) return;
  if (Array.isArray(value)) {
    for (const item of value) visit(item, pairs, submissionIds, submittedAts, depth + 1);
    return;
  }
  if (typeof value !== "object") return;

  const record = value as Record<string, unknown>;
  captureIdentity(record, submissionIds, submittedAts);
  captureFieldEntry(record, pairs);

  for (const [key, child] of Object.entries(record)) {
    const text = scalarText(child);
    if (text) {
      pairs.push({ key, value: text.slice(0, 500) });
      continue;
    }
    visit(child, pairs, submissionIds, submittedAts, depth + 1);
  }
}

function captureFieldEntry(record: Record<string, unknown>, pairs: FieldPair[]) {
  const hasValue = "value" in record || "fieldValue" in record || "answer" in record || "submissionValue" in record;
  if (!hasValue) return;
  const text = scalarText(record.value ?? record.fieldValue ?? record.answer ?? record.submissionValue);
  if (!text) return;
  const fieldKey = firstString(record, ["fieldKey", "fieldId", "key"]);
  const label = firstString(record, ["label", "fieldName", "name", "title"]);
  if (fieldKey) pairs.push({ key: fieldKey, value: text.slice(0, 500) });
  if (label && label !== fieldKey) pairs.push({ key: label, value: text.slice(0, 500) });
}

function captureIdentity(record: Record<string, unknown>, submissionIds: string[], submittedAts: string[]) {
  const normalized = new Map(Object.entries(record).map(([key, value]) => [normalizeKey(key), value]));
  const looksLikeSubmission = normalized.has("form id")
    || normalized.has("submissions")
    || normalized.has("field values")
    || normalized.has("fields")
    || normalized.has("submission id");

  for (const key of SUBMISSION_ID_KEYS) {
    const text = scalarText(normalized.get(key));
    if (text) {
      submissionIds.push(text.slice(0, 200));
      break;
    }
  }
  if (!looksLikeSubmission) return;

  for (const key of ["id", "_id"]) {
    const text = scalarText(record[key]);
    if (text && text.toLowerCase() !== WIX_SELL_YOUR_JUNK_CAR_FORM_ID) {
      submissionIds.push(text.slice(0, 200));
      break;
    }
  }
  for (const key of SUBMITTED_AT_KEYS) {
    const text = scalarText(normalized.get(key));
    const parsed = text ? parseTimestamp(text) : undefined;
    if (parsed) {
      submittedAts.push(parsed);
      break;
    }
  }
}

function firstField(pairs: FieldPair[], aliases: readonly string[]) {
  for (const alias of aliases) {
    const found = pairs.find((pair) => matchesAlias(normalizeKey(pair.key), alias));
    if (found?.value.trim()) return found.value.trim();
  }
  return undefined;
}

function matchesAlias(key: string, alias: string) {
  if (key === alias) return true;
  if (!key.startsWith(`${alias} `)) return false;
  return /^[a-z0-9]{3,12}$/.test(key.slice(alias.length + 1));
}

function normalizeKey(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/&/g, " and ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function firstString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function scalarText(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const text = String(value).trim();
    return text || undefined;
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => (typeof item === "string" || typeof item === "number" || typeof item === "boolean" ? String(item).trim() : ""))
      .filter(Boolean);
    return parts.length ? parts.join(", ") : undefined;
  }
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  const valueKeys = ["value", "fieldValue", "answer", "string", "text", "stringValue"];
  if (keys.length > 6 || !keys.some((key) => valueKeys.includes(key))) return undefined;
  for (const key of valueKeys) {
    const nested = scalarText(record[key]);
    if (nested) return nested;
  }
  return undefined;
}

function parseTimestamp(value: string) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return undefined;
  return new Date(time).toISOString();
}
