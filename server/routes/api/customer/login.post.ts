import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { query } from "../../../utils/db";
import {
  accountPasswordIsSet,
  createCustomerSession,
  phoneDigits,
  publicCustomerProfile,
  verifyPassword,
  type CustomerAccountRow,
} from "../../../utils/customerAuth";
import { toCustomer, type CustomerRow } from "../../../utils/customers";

export default defineHandler(async (event) => {
  const body = await readBody<{ phone?: string; password?: string }>(event);
  const digits = phoneDigits(body.phone);
  if (digits.length < 10 || !body.password) {
    throw createError({ statusCode: 400, statusMessage: "Phone number and password are required" });
  }

  const result = await query<CustomerAccountRow & CustomerRow & { account_id: string }>(`
    SELECT a.id AS account_id, a.customer_id, a.phone_digits, a.password_hash, a.password_set, c.*
    FROM customer_accounts a
    JOIN customers c ON c.id = a.customer_id
    WHERE a.phone_digits = $1
    LIMIT 1
  `, [digits]);
  const row = result.rows[0];
  if (row && !accountPasswordIsSet(row)) {
    throw createError({ statusCode: 409, statusMessage: "Account already exists. Set your password to sign in." });
  }
  if (!row || !verifyPassword(body.password, row.password_hash)) {
    throw createError({ statusCode: 401, statusMessage: "Invalid phone number or password" });
  }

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
