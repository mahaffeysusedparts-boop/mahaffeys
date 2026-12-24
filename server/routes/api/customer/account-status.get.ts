import { defineHandler } from "nitro";
import { getQuery } from "nitro/h3";
import { query } from "../../../utils/db";
import { accountPasswordIsSet, phoneDigits } from "../../../utils/customerAuth";

export default defineHandler(async (event) => {
  const digits = phoneDigits(String(getQuery(event).phone || ""));
  if (digits.length < 10) return { status: "none" as const };
  const result = await query<{ password_set: boolean | null; password_hash: string }>(
    "SELECT password_set, password_hash FROM customer_accounts WHERE phone_digits = $1 LIMIT 1",
    [digits],
  );
  const row = result.rows[0];
  if (!row) return { status: "none" as const };
  return { status: accountPasswordIsSet(row) ? "ready" as const : "needs_password" as const };
});
