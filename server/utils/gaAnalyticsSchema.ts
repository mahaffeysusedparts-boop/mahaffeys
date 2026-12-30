/** Queued GA4 Measurement Protocol events, send dedupe, and admin status. */
export const gaAnalyticsSchema = `
CREATE TABLE IF NOT EXISTS ga_analytics_state (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  client_id TEXT NOT NULL,
  last_success_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  last_failure_message TEXT,
  recent_failure_count INTEGER NOT NULL DEFAULT 0 CHECK (recent_failure_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS ga_analytics_sent (
  event_key TEXT PRIMARY KEY,
  event_name TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS ga_analytics_queue (
  id TEXT PRIMARY KEY,
  event_key TEXT NOT NULL UNIQUE,
  event_name TEXT NOT NULL,
  payload JSONB NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ga_analytics_queue_due_idx ON ga_analytics_queue (next_attempt_at, created_at);
CREATE TABLE IF NOT EXISTS ga_analytics_counter_days (
  business_date TEXT NOT NULL CHECK (business_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  counter_id TEXT NOT NULL,
  count_forward INTEGER NOT NULL,
  count_reverse INTEGER NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (business_date, counter_id)
);
`;
