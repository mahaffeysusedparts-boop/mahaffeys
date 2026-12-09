import { randomUUID } from "node:crypto";
import { createError, getRequestHeader, getRequestIP, type H3Event } from "nitro/h3";
import { hashPassword, verifyPassword, type UserRow } from "./auth";
import { pinAllowedCidrs, pinSignInAllowed, pinTrustedProxies, resolveClientIp } from "./clientNetwork";
import { query } from "./db";
import { pinSchemaSql } from "./pinSchema";

const FAIL_WINDOW = "15 minutes";
const USER_FAIL_LIMIT = 5;
const IP_FAIL_LIMIT = 20;
const DUMMY_PIN_HASH = hashPassword("000000");

let ready: Promise<void> | undefined;

export function ensurePinTables() {
  if (!ready) ready = query(pinSchemaSql).then(() => undefined);
  return ready;
}

export function clientIpForPin(event: H3Event) {
  const xRealIp = getRequestHeader(event, "x-real-ip");
  return resolveClientIp({
    socketAddress: getRequestIP(event),
    xRealIp: typeof xRealIp === "string" ? xRealIp : null,
    trustedProxies: pinTrustedProxies(),
  });
}

export function assertPinNetwork(event: H3Event) {
  const clientIp = clientIpForPin(event);
  if (!pinSignInAllowed(clientIp, pinAllowedCidrs())) {
    throw createError({
      statusCode: 403,
      statusMessage: "PIN sign-in is only available on the yard network. Use your username and password.",
    });
  }
  return clientIp || "unknown";
}

export function isPin(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{4,6}$/.test(value);
}

export async function setUserPin(userId: string, pin: string | null, updatedBy: string) {
  await ensurePinTables();
  if (pin === null) {
    await query("DELETE FROM user_pins WHERE user_id = $1", [userId]);
    return;
  }
  if (!isPin(pin)) throw createError({ statusCode: 400, statusMessage: "PIN must be 4 to 6 digits." });
  await query(
    `INSERT INTO user_pins (user_id, pin_hash, updated_at, updated_by)
     VALUES ($1, $2, NOW(), $3)
     ON CONFLICT (user_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, updated_at = NOW(), updated_by = EXCLUDED.updated_by`,
    [userId, hashPassword(pin), updatedBy],
  );
}

async function lockedOut(username: string, ip: string) {
  const result = await query<{ user_fails: string; ip_fails: string }>(
    `SELECT
      (SELECT COUNT(*) FROM pin_login_attempts
        WHERE LOWER(username) = LOWER($1) AND succeeded = FALSE AND created_at > NOW() - INTERVAL '${FAIL_WINDOW}') AS user_fails,
      (SELECT COUNT(*) FROM pin_login_attempts
        WHERE ip = $2 AND succeeded = FALSE AND created_at > NOW() - INTERVAL '${FAIL_WINDOW}') AS ip_fails`,
    [username, ip],
  );
  const row = result.rows[0];
  return Number(row?.user_fails ?? 0) >= USER_FAIL_LIMIT || Number(row?.ip_fails ?? 0) >= IP_FAIL_LIMIT;
}

async function recordAttempt(username: string, ip: string, succeeded: boolean) {
  await query(
    "INSERT INTO pin_login_attempts (id, username, ip, succeeded) VALUES ($1, $2, $3, $4)",
    [`pin-${randomUUID()}`, username.slice(0, 200), ip.slice(0, 80), succeeded],
  );
  await query("DELETE FROM pin_login_attempts WHERE created_at < NOW() - INTERVAL '1 day'");
}

export async function verifyPinLogin(username: string, pin: string, ip: string) {
  await ensurePinTables();
  if (await lockedOut(username, ip)) {
    throw createError({
      statusCode: 429,
      statusMessage: "Too many PIN attempts. Wait 15 minutes, or sign in with your password.",
    });
  }
  const result = await query<UserRow & { pin_hash: string | null }>(`
    SELECT u.*, p.pin_hash
    FROM users u
    LEFT JOIN user_pins p ON p.user_id = u.id
    WHERE LOWER(u.username) = LOWER($1)
    LIMIT 1
  `, [username]);
  const row = result.rows[0];
  const hash = row?.pin_hash || DUMMY_PIN_HASH;
  const matches = verifyPassword(pin, hash) && !!row?.pin_hash;
  if (!matches) {
    await recordAttempt(username, ip, false);
    throw createError({ statusCode: 401, statusMessage: "Invalid username or PIN" });
  }
  if (row.status === "disabled" || row.status === "rejected") {
    await recordAttempt(username, ip, false);
    throw createError({ statusCode: 403, statusMessage: "Account access is disabled or rejected" });
  }
  await recordAttempt(username, ip, true);
  return row;
}
