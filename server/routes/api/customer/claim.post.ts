import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { query } from "../../../utils/db";
import {
  accountPasswordIsSet,
  createCustomerSession,
  hashPassword,
  phoneDigits,
  publicCustomerProfile,
  type CustomerAccountRow,
} from "../../../utils/customerAuth";
import { toCustomer, type CustomerRow } from "../../../utils/customers";

export default defineHandler(async (event) => {
  const body = await readBody<{ phone?: string; password?: string }>(event);
  const digits = phoneDigits(body.phone);
  const password = typeof body.password === "string" ? body.password : "";
  if (digits.length < 10) throw createError({ statusCode: 400, statusMessage: "Enter a valid phone number" });
  if (password.length < 8) throw createError({ statusCode: 400, statusMessage: "Password must be at least 8 characters" });

  const result = await query<CustomerAccountRow & CustomerRow & { account_id: string }>(`
    SELECT a.id AS account_id, a.customer_id, a.phone_digits, a.password_hash, a.password_set, c.*
    FROM customer_accounts a
    JOIN customers c ON c.id = a.customer_id
    WHERE a.phone_digits = $1
    LIMIT 1
  `, [digits]);
  const row = result.rows[0];
  if (!row) throw createError({ statusCode: 404, statusMessage: "No yard account was found for this phone number" });
  if (accountPasswordIsSet(row)) {
    throw createError({ statusCode: 409, statusMessage: "Account already exists. Please log in." });
  }

  await query(
    "UPDATE customer_accounts SET password_hash = $2, password_set = TRUE, updated_at = NOW() WHERE id = $1",
    [row.account_id, hashPassword(password)],
  );
  await createCustomerSession(event, row.account_id);
  return {
    profile: publicCustomerProfile({
      accountId: row.account_id,
      customerId: row.customer_id,
      phoneDigits: row.phone_digits,
      customer: toCustomer(row),
    }),
  };
});
