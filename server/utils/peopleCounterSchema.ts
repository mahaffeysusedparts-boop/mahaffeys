/** Daily people-counter totals, manager corrections, and admin zone config. */
export const peopleCounterSchema = `
CREATE TABLE IF NOT EXISTS people_counter_days (
  counter_id TEXT NOT NULL,
  business_date TEXT NOT NULL CHECK (business_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  raw_forward INTEGER NOT NULL DEFAULT 0 CHECK (raw_forward >= 0),
  raw_reverse INTEGER NOT NULL DEFAULT 0 CHECK (raw_reverse >= 0),
  downtime_seconds INTEGER NOT NULL DEFAULT 0 CHECK (downtime_seconds >= 0),
  gaps JSONB NOT NULL DEFAULT '[]'::jsonb,
  incomplete BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (counter_id, business_date)
);
CREATE TABLE IF NOT EXISTS people_counter_corrections (
  counter_id TEXT NOT NULL,
  business_date TEXT NOT NULL CHECK (business_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  corrected_forward INTEGER CHECK (corrected_forward IS NULL OR corrected_forward >= 0),
  corrected_reverse INTEGER CHECK (corrected_reverse IS NULL OR corrected_reverse >= 0),
  note TEXT NOT NULL DEFAULT '',
  corrected_by_id TEXT NOT NULL,
  corrected_by_name TEXT NOT NULL,
  corrected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (counter_id, business_date)
);
CREATE TABLE IF NOT EXISTS people_counter_config (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  value JSONB NOT NULL,
  updated_by_id TEXT,
  updated_by_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;
