/**
 * New leads table only. Nothing here changes an existing table.
 * Safe to run on every startup against the live database.
 */
export const leadsSchemaSql = `
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  year_make_model TEXT NOT NULL,
  runs TEXT NOT NULL CHECK (runs IN ('Yes', 'No', 'Unknown')),
  has_title TEXT NOT NULL CHECK (has_title IN ('Yes', 'No', 'Unknown')),
  phone TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('NEW', 'CALLED', 'QUOTED', 'BOUGHT', 'PASSED')),
  quoted_amount NUMERIC(12, 2),
  notes TEXT,
  source TEXT NOT NULL,
  external_submission_id TEXT,
  submitted_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS leads_external_submission_uidx
  ON leads (external_submission_id)
  WHERE external_submission_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_status_submitted_idx ON leads (status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS leads_submitted_idx ON leads (submitted_at DESC);
`;
