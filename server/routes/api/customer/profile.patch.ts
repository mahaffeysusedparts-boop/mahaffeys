import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { query } from "../../../utils/db";
import { phoneDigits, publicCustomerProfile, requireCustomer } from "../../../utils/customerAuth";
import { toCustomer, type CustomerRow } from "../../../utils/customers";

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

export default defineHandler(async (event) => {
  const session = await requireCustomer(event);
  const body = await readBody<{ phone?: unknown; address?: unknown }>(event);
  const phone = text(body.phone, 40);
  const address = text(body.address, 300);
  const digits = phoneDigits(phone);
  if (digits.length < 10) throw createError({ statusCode: 400, statusMessage: "Enter a valid phone number" });
  if (!address) throw createError({ statusCode: 400, statusMessage: "Address is required" });

  const taken = await query(
    "SELECT id FROM customer_accounts WHERE phone_digits = $1 AND id <> $2 LIMIT 1",
    [digits, session.accountId],
  );
  if (taken.rows[0]) {
    throw createError({ statusCode: 409, statusMessage: "That phone number is already used by another account" });
  }

  await query(`
    UPDATE customers SET phone = $2, phone_digits = $3, address = $4, updated_at = NOW()
    WHERE id = $1
  `, [session.customerId, phone, digits, address]);
  await query(`
    UPDATE customer_accounts SET phone_digits = $2, updated_at = NOW()
    WHERE id = $1
  `, [session.accountId, digits]);

  const saved = await query<CustomerRow>("SELECT * FROM customers WHERE id = $1", [session.customerId]);
  return {
    profile: publicCustomerProfile({
      ...session,
      phoneDigits: digits,
      customer: toCustomer(saved.rows[0]),
    }),
  };
});
