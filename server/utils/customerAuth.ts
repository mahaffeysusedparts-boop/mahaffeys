import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createError, deleteCookie, getCookie, setCookie } from "nitro/h3";
import type { H3Event } from "nitro/h3";
import { hashPassword, verifyPassword } from "./auth";
import { query } from "./db";
import { phoneDigits } from "./customerLookup";
import { toCustomer, type CustomerRow } from "./customers";

export const CUSTOMER_SESSION_COOKIE = "mahaffeys_customer_session";
const SESSION_LIFETIME_SECONDS = 60 * 60 * 24 * 30;

export interface CustomerAccountRow {
  id: string;
  customer_id: string;
  phone_digits: string;
  password_hash: string;
  password_set?: boolean | string | number | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export function accountPasswordIsSet(row: { password_set?: boolean | string | number | null; password_hash?: string | null }) {
  if (row.password_set === false || row.password_set === "f" || row.password_set === 0) return false;
  return Boolean(row.password_hash && row.password_hash !== "pending");
}

export interface CustomerSession {
  accountId: string;
  customerId: string;
  phoneDigits: string;
  customer: ReturnType<typeof toCustomer>;
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createCustomerAccountId() {
  return `cacc-${randomUUID()}`;
}

export function createCustomerCode() {
  return `MUP-${randomBytes(4).toString("hex").toUpperCase()}`;
}

type QueryFn = (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }>;

export async function allocateCustomerCode(run: QueryFn = query) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = createCustomerCode();
    const existing = await run("SELECT 1 FROM customers WHERE customer_code = $1 LIMIT 1", [code]);
    if (!existing.rows[0]) return code;
  }
  return `MUP-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

export { hashPassword, verifyPassword, phoneDigits };

export async function ensureCustomerAccount(
  customerId: string,
  phone: string | null | undefined,
  run: QueryFn = query,
) {
  const digits = phoneDigits(phone);
  if (!customerId || digits.length < 10) return null;

  const existingForCustomer = await run(
    "SELECT id, phone_digits, password_set FROM customer_accounts WHERE customer_id = $1 LIMIT 1",
    [customerId],
  );
  const own = existingForCustomer.rows[0] as { id: string; phone_digits: string } | undefined;
  if (own) {
    if (own.phone_digits !== digits) {
      const taken = await run(
        "SELECT id FROM customer_accounts WHERE phone_digits = $1 AND customer_id <> $2 LIMIT 1",
        [digits, customerId],
      );
      if (!taken.rows[0]) {
        await run(
          "UPDATE customer_accounts SET phone_digits = $2, updated_at = NOW() WHERE id = $1",
          [own.id, digits],
        );
      }
    }
    return own.id;
  }

  const existingForPhone = await run(
    "SELECT id FROM customer_accounts WHERE phone_digits = $1 LIMIT 1",
    [digits],
  );
  if (existingForPhone.rows[0]) return null;

  const accountId = createCustomerAccountId();
  await run(
    `INSERT INTO customer_accounts (id, customer_id, phone_digits, password_hash, password_set, created_at, updated_at)
     VALUES ($1, $2, $3, 'pending', FALSE, NOW(), NOW())`,
    [accountId, customerId, digits],
  );
  return accountId;
}

export async function createCustomerSession(event: H3Event, accountId: string) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_SECONDS * 1000);
  await query("DELETE FROM customer_sessions WHERE expires_at <= NOW()");
  await query(
    "INSERT INTO customer_sessions (token_hash, account_id, expires_at, created_at) VALUES ($1, $2, $3, $4)",
    [tokenHash(token), accountId, expiresAt, now],
  );
  setCookie(event, CUSTOMER_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NITRO_COOKIE_SECURE === "true",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_LIFETIME_SECONDS,
  });
}

export async function clearCustomerSession(event: H3Event) {
  const token = getCookie(event, CUSTOMER_SESSION_COOKIE);
  if (token) await query("DELETE FROM customer_sessions WHERE token_hash = $1", [tokenHash(token)]);
  deleteCookie(event, CUSTOMER_SESSION_COOKIE, { path: "/" });
}

export async function getCustomerSession(event: H3Event): Promise<CustomerSession | null> {
  const token = getCookie(event, CUSTOMER_SESSION_COOKIE);
  if (!token) return null;
  const result = await query<CustomerAccountRow & CustomerRow & { account_id: string }>(`
    SELECT a.id AS account_id, a.customer_id, a.phone_digits, a.password_hash, a.created_at, a.updated_at, c.*
    FROM customer_sessions s
    JOIN customer_accounts a ON a.id = s.account_id
    JOIN customers c ON c.id = a.customer_id
    WHERE s.token_hash = $1 AND s.expires_at > NOW()
  `, [tokenHash(token)]);
  const row = result.rows[0];
  if (!row) return null;
  return {
    accountId: row.account_id,
    customerId: row.customer_id,
    phoneDigits: row.phone_digits,
    customer: toCustomer(row),
  };
}

export async function requireCustomer(event: H3Event) {
  const session = await getCustomerSession(event);
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: "Customer authentication required" });
  }
  return session;
}

export function publicCustomerProfile(session: CustomerSession) {
  const customer = session.customer;
  return {
    id: customer.id,
    fullName: customer.fullName,
    phone: customer.phone,
    address: customer.address,
    customerCode: customer.customerCode,
    hasIdPhoto: Boolean(customer.idPhotoUrl),
    idLast4: customer.idNumber ? `••••${customer.idNumber.slice(-4)}` : "",
    idType: customer.idType,
    createdAt: customer.createdAt,
  };
}
