import type { CustomerRow } from "./customers";
import { toCustomer } from "./customers";

export function phoneDigits(value: string | null | undefined) {
  return String(value ?? "").replace(/\D/g, "");
}

export function maskIdNumber(idNumber: string | null | undefined) {
  const value = String(idNumber ?? "").trim();
  if (!value) return "";
  if (value.length <= 4) return `••••${value}`;
  return `••••${value.slice(-4)}`;
}

export function normalizeLookupTerm(value: string) {
  return value.trim().slice(0, 120);
}

export function lookupSearchParams(search: string) {
  const term = normalizeLookupTerm(search);
  const digits = phoneDigits(term);
  const plate = term.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return {
    term,
    like: `%${term}%`,
    digitsLike: digits ? `%${digits}%` : "",
    exact: term.toUpperCase(),
    digits,
    plate,
  };
}

export interface CustomerLookupRow extends CustomerRow {
  has_account?: boolean | string | number | null;
}

export function toLookupCustomer(row: CustomerLookupRow) {
  const customer = toCustomer(row);
  return {
    ...customer,
    customerCode: customer.customerCode,
    hasAccount: row.has_account === true || row.has_account === "t" || row.has_account === 1,
    hasIdPhoto: Boolean(customer.idPhotoUrl),
    idLast4: maskIdNumber(customer.idNumber),
    idMasked: maskIdNumber(customer.idNumber),
  };
}

export const CUSTOMER_LOOKUP_SQL = `
  SELECT c.*, EXISTS(
    SELECT 1 FROM customer_accounts a WHERE a.customer_id = c.id
  ) AS has_account
  FROM customers c
  WHERE (
    $1 = ''
    OR c.full_name ILIKE $2
    OR COALESCE(c.company_name, '') ILIKE $2
    OR c.id_number ILIKE $2
    OR c.phone ILIKE $2
    OR ($3 <> '' AND COALESCE(c.phone_digits, '') LIKE $3)
    OR COALESCE(c.vehicle_license_plate, '') ILIKE $2
    OR COALESCE(c.customer_code, '') ILIKE $2
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(c.captured_plates) AS saved_plate
      WHERE saved_plate ILIKE $2
    )
  )
  ORDER BY
    CASE
      WHEN $1 = '' THEN 5
      WHEN UPPER(COALESCE(c.customer_code, '')) = $4 THEN 0
      WHEN $5 <> '' AND COALESCE(c.phone_digits, '') = $5 THEN 1
      WHEN UPPER(c.id_number) = $4 THEN 2
      WHEN $6 <> '' AND UPPER(REGEXP_REPLACE(COALESCE(c.vehicle_license_plate, ''), '[^A-Za-z0-9]', '', 'g')) = $6 THEN 3
      ELSE 4
    END,
    c.updated_at DESC,
    c.full_name
  LIMIT $7
`;
