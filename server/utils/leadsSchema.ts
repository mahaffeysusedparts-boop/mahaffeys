/**
 * Leads table plus forwarding history. Safe to run on every startup.
 * Adds columns and the Forwarded status onto databases that already have leads.
 */
export const leadsSchemaSql = `
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  seller_name TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  year_make_model TEXT NOT NULL,
  runs TEXT NOT NULL CHECK (runs IN ('Yes', 'No', 'Unknown')),
  has_title TEXT NOT NULL CHECK (has_title IN ('Yes', 'No', 'Unknown')),
  phone TEXT NOT NULL,
  other_info TEXT,
  status TEXT NOT NULL CHECK (status IN ('NEW', 'CALLED', 'QUOTED', 'FORWARDED', 'BOUGHT', 'PASSED')),
  quoted_amount NUMERIC(12, 2),
  notes TEXT,
  source TEXT NOT NULL,
  external_submission_id TEXT,
  submitted_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS seller_name TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS other_info TEXT;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leads_status_check'
      AND conrelid = 'leads'::regclass
      AND pg_get_constraintdef(oid) NOT LIKE '%FORWARDED%'
  ) THEN
    ALTER TABLE leads DROP CONSTRAINT leads_status_check;
    ALTER TABLE leads ADD CONSTRAINT leads_status_check
      CHECK (status IN ('NEW', 'CALLED', 'QUOTED', 'FORWARDED', 'BOUGHT', 'PASSED'));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS leads_external_submission_uidx
  ON leads (external_submission_id)
  WHERE external_submission_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_status_submitted_idx ON leads (status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS leads_submitted_idx ON leads (submitted_at DESC);

CREATE TABLE IF NOT EXISTS lead_forwards (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('sms', 'messages', 'copy')),
  message_body TEXT NOT NULL,
  sms_sent BOOLEAN NOT NULL DEFAULT FALSE,
  forwarded_by TEXT,
  forwarded_by_name TEXT,
  forwarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_forwards_lead_idx ON lead_forwards (lead_id, forwarded_at DESC);
CREATE INDEX IF NOT EXISTS lead_forwards_recent_idx ON lead_forwards (forwarded_at DESC);
`;
