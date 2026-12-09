/** New tables only. Does not change or delete existing user rows. */
export const pinSchemaSql = `
CREATE TABLE IF NOT EXISTS user_pins (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pin_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS pin_login_attempts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  ip TEXT NOT NULL,
  succeeded BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS pin_login_attempts_user_idx ON pin_login_attempts (LOWER(username), created_at DESC);
CREATE INDEX IF NOT EXISTS pin_login_attempts_ip_idx ON pin_login_attempts (ip, created_at DESC);
`;
