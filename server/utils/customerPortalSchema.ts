/**
 * Customer self-service accounts. Safe to run on every startup.
 * Adds lookup columns on customers and separate account/session tables.
 */
export const customerPortalSchemaSql = `
ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_code TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS phone_digits TEXT NOT NULL DEFAULT '';

UPDATE customers
SET phone_digits = REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g')
WHERE phone_digits IS DISTINCT FROM REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g');

UPDATE customers
SET customer_code = 'MUP-' || UPPER(SUBSTRING(MD5(id) FROM 1 FOR 8))
WHERE customer_code IS NULL OR customer_code = '';

CREATE UNIQUE INDEX IF NOT EXISTS customers_customer_code_uidx
  ON customers (customer_code)
  WHERE customer_code IS NOT NULL AND customer_code <> '';
CREATE INDEX IF NOT EXISTS customers_phone_digits_idx ON customers (phone_digits);
CREATE INDEX IF NOT EXISTS customers_customer_code_idx ON customers (UPPER(customer_code));

CREATE TABLE IF NOT EXISTS customer_accounts (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
  phone_digits TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_accounts_customer_id_idx ON customer_accounts (customer_id);

CREATE TABLE IF NOT EXISTS customer_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_sessions_account_id_idx ON customer_sessions (account_id);
CREATE INDEX IF NOT EXISTS customer_sessions_expires_at_idx ON customer_sessions (expires_at);
`;
