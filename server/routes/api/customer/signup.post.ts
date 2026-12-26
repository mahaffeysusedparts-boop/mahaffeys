import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { assertBodySize, createError, readBody } from "nitro/h3";
import { query, withTransaction } from "../../../utils/db";
import {
  accountPasswordIsSet,
  allocateCustomerCode,
  createCustomerAccountId,
  createCustomerSession,
  hashPassword,
  phoneDigits,
  publicCustomerProfile,
} from "../../../utils/customerAuth";
import { storeCustomerPhoto } from "../../../utils/customerMedia";
import { toCustomer, type CustomerRow } from "../../../utils/customers";

interface SignupBody {
  fullName?: unknown;
  phone?: unknown;
  address?: unknown;
  password?: unknown;
  idPhotoDataUrl?: unknown;
  idNumber?: unknown;
  idState?: unknown;
  idType?: unknown;
}

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

export default defineHandler(async (event) => {
  await assertBodySize(event, 3 * 1024 * 1024);
  const body = await readBody<SignupBody>(event);
  const fullName = text(body.fullName, 160);
  const phone = text(body.phone, 40);
  const address = text(body.address, 300);
  const password = typeof body.password === "string" ? body.password : "";
  const digits = phoneDigits(phone);

  if (!fullName) throw createError({ statusCode: 400, statusMessage: "Full name is required" });
  if (digits.length < 10) throw createError({ statusCode: 400, statusMessage: "Enter a valid phone number" });
  if (!address) throw createError({ statusCode: 400, statusMessage: "Address is required" });
  if (password.length < 8) throw createError({ statusCode: 400, statusMessage: "Password must be at least 8 characters" });

  const existingAccount = await query<{ id: string; customer_id: string; password_set: boolean | null; password_hash: string }>(
    "SELECT id, customer_id, password_set, password_hash FROM customer_accounts WHERE phone_digits = $1 LIMIT 1",
    [digits],
  );
  if (existingAccount.rows[0] && accountPasswordIsSet(existingAccount.rows[0])) {
    throw createError({ statusCode: 409, statusMessage: "Account already exists. Please log in." });
  }

  const photoUrl = body.idPhotoDataUrl
    ? await storeCustomerPhoto(body.idPhotoDataUrl, `customer-signup-${Date.now()}.jpg`)
    : "";
  if (!existingAccount.rows[0] && !photoUrl) {
    throw createError({ statusCode: 400, statusMessage: "A front-of-ID photo is required" });
  }
  const passwordHash = hashPassword(password);
  const idNumber = text(body.idNumber, 120);
  const idState = text(body.idState, 12).toUpperCase();
  const idType = body.idType === "State ID" || body.idType === "Passport" || body.idType === "Military ID" ? body.idType : "Driver License";

  const created = await withTransaction(async (client) => {
    const matches = await client.query<CustomerRow>(`
      SELECT * FROM customers
      WHERE phone_digits = $1 OR REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $1
      ORDER BY updated_at DESC
      LIMIT 1
      FOR UPDATE
    `, [digits]);
    const pendingAccount = existingAccount.rows[0];
    const existing = pendingAccount
      ? (await client.query<CustomerRow>("SELECT * FROM customers WHERE id = $1 FOR UPDATE", [pendingAccount.customer_id])).rows[0] || matches.rows[0]
      : matches.rows[0];
    let customerId: string;
    if (existing) {
      customerId = existing.id;
      await client.query(`
        UPDATE customers SET
          full_name = CASE WHEN COALESCE(full_name, '') = '' THEN $2 ELSE full_name END,
          phone = CASE WHEN COALESCE(phone, '') = '' THEN $3 ELSE phone END,
          address = CASE WHEN COALESCE(address, '') = '' THEN $4 ELSE address END,
          id_photo_url = COALESCE(NULLIF($5, ''), id_photo_url),
          id_number = CASE WHEN COALESCE(id_number, '') = '' THEN $6 ELSE id_number END,
          id_state = CASE WHEN COALESCE(id_state, '') = '' THEN $7 ELSE id_state END,
          phone_digits = $8,
          customer_code = COALESCE(NULLIF(customer_code, ''), $9),
          updated_at = NOW()
        WHERE id = $1
      `, [customerId, fullName, phone, address, photoUrl, idNumber, idState || existing.id_state || "SC", digits, await allocateCustomerCode(client.query.bind(client))]);
    } else {
      customerId = `cust-${randomUUID()}`;
      await client.query(`
        INSERT INTO customers (
          id, full_name, phone, id_type, id_number, id_state, address,
          created_at, updated_at, id_photo_url, captured_plates, is_commercial,
          customer_code, phone_digits
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          NOW(), NOW(), $8, '[]'::jsonb, FALSE,
          $9, $10
        )
      `, [customerId, fullName, phone, idType, idNumber, idState || "SC", address, photoUrl, await allocateCustomerCode(client.query.bind(client)), digits]);
    }

    const pending = existingAccount.rows[0];
    const accountId = pending?.id || createCustomerAccountId();
    if (pending) {
      await client.query(
        "UPDATE customer_accounts SET password_hash = $2, password_set = TRUE, phone_digits = $3, updated_at = NOW() WHERE id = $1",
        [accountId, passwordHash, digits],
      );
    } else {
      await client.query(`
        INSERT INTO customer_accounts (id, customer_id, phone_digits, password_hash, password_set, created_at, updated_at)
        VALUES ($1, $2, $3, $4, TRUE, NOW(), NOW())
      `, [accountId, customerId, digits, passwordHash]);
    }

    const saved = await client.query<CustomerRow>("SELECT * FROM customers WHERE id = $1", [customerId]);
    return { accountId, customer: toCustomer(saved.rows[0]) };
  });

  await createCustomerSession(event, created.accountId);
  return {
    profile: {
      ...publicCustomerProfile({
        accountId: created.accountId,
        customerId: created.customer.id,
        phoneDigits: digits,
        customer: created.customer,
      }),
      fullName,
      phone,
      address,
    },
  };
});
