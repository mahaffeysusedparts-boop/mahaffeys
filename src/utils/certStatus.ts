/** Yard certification windows. Due soon is the 30 days before expiry. Sign-offs do not expire. */

export const CERT_DUE_SOON_DAYS = 30;

export type CertKind = "cert" | "machine_signoff";
export type CertWindow = "current" | "due_soon" | "overdue";

export interface CertificationTypeSeed {
  id: string;
  name: string;
  /** Null means the record does not expire. Forklift is the OSHA 3-year refresher. */
  defaultValidMonths: number | null;
  kind: CertKind;
  sortOrder: number;
}

/**
 * Defaults other than forklift follow the usual yard cycle and stay editable:
 * South Carolina CDL is 5 years, a DOT medical card is at most 2 years,
 * HazCom / lockout / fire extinguisher are annual, and first aid/CPR is 2 years.
 */
export const CERTIFICATION_TYPE_SEEDS: CertificationTypeSeed[] = [
  { id: "forklift", name: "Forklift", defaultValidMonths: 36, kind: "cert", sortOrder: 10 },
  { id: "cdl", name: "CDL", defaultValidMonths: 60, kind: "cert", sortOrder: 20 },
  { id: "dot_medical", name: "DOT medical card", defaultValidMonths: 24, kind: "cert", sortOrder: 30 },
  { id: "hazcom", name: "HazCom", defaultValidMonths: 12, kind: "cert", sortOrder: 40 },
  { id: "loto", name: "Lockout/tagout", defaultValidMonths: 12, kind: "cert", sortOrder: 50 },
  { id: "first_aid_cpr", name: "First aid/CPR", defaultValidMonths: 24, kind: "cert", sortOrder: 60 },
  { id: "fire_extinguisher", name: "Fire extinguisher", defaultValidMonths: 12, kind: "cert", sortOrder: 70 },
  { id: "bobcat", name: "Bobcat", defaultValidMonths: null, kind: "machine_signoff", sortOrder: 80 },
  { id: "track_hoe", name: "Track hoe", defaultValidMonths: null, kind: "machine_signoff", sortOrder: 90 },
  { id: "front_end_loader", name: "Front end loader", defaultValidMonths: null, kind: "machine_signoff", sortOrder: 100 },
];

export const MACHINE_SIGNOFF_IDS = CERTIFICATION_TYPE_SEEDS.filter((type) => type.kind === "machine_signoff").map((type) => type.id);

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function addMonths(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const targetMonth = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate();
  const clamped = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), Math.min(day, lastDay)));
  return clamped.toISOString().slice(0, 10);
}

export function daysBetweenDates(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

export function expiryFromIssue(issuedOn: string, validMonths: number | null | undefined): string | null {
  if (validMonths == null || !isIsoDate(issuedOn)) return null;
  return addMonths(issuedOn, validMonths);
}

/** A missing expiry (machine sign-off) stays current. Due today is due soon, not overdue. */
export function certWindow(expiresOn: string | null | undefined, today: string): CertWindow {
  if (!expiresOn || !isIsoDate(expiresOn) || !isIsoDate(today)) return "current";
  const days = daysBetweenDates(today, expiresOn);
  if (days < 0) return "overdue";
  if (days <= CERT_DUE_SOON_DAYS) return "due_soon";
  return "current";
}
