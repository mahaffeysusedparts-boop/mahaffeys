/**
 * Customer self-service accounts. Safe to run on every startup.
 * Adds lookup columns on customers and separate account/session tables.
 */
export const customerPortalSchemaSql = `
ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_code TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS phone_digits TEXT NOT NULL DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS scrap_permit_photo_url TEXT;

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
  password_set BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE customer_accounts ADD COLUMN IF NOT EXISTS password_set BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS customer_accounts_customer_id_idx ON customer_accounts (customer_id);

INSERT INTO customer_accounts (id, customer_id, phone_digits, password_hash, password_set, created_at, updated_at)
SELECT
  'cacc-' || MD5(c.id),
  c.id,
  c.phone_digits,
  'pending',
  FALSE,
  NOW(),
  NOW()
FROM customers c
WHERE LENGTH(COALESCE(c.phone_digits, '')) >= 10
  AND NOT EXISTS (SELECT 1 FROM customer_accounts a WHERE a.customer_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM customer_accounts a WHERE a.phone_digits = c.phone_digits)
  AND c.id = (
    SELECT c2.id FROM customers c2
    WHERE c2.phone_digits = c.phone_digits
    ORDER BY c2.updated_at DESC, c2.created_at DESC
    LIMIT 1
  );

CREATE TABLE IF NOT EXISTS customer_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_sessions_account_id_idx ON customer_sessions (account_id);
CREATE INDEX IF NOT EXISTS customer_sessions_expires_at_idx ON customer_sessions (expires_at);
`;
