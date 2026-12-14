/** Versioned tables for end-of-day close-out and Copart lots. Applied on startup. */
export const yardCloseoutSchema = `
CREATE TABLE IF NOT EXISTS yard_closeout_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS end_of_day_entries (
  business_date TEXT PRIMARY KEY CHECK (business_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  junkyard_sales NUMERIC(14,2) NOT NULL CHECK (junkyard_sales >= 0),
  customer_count INTEGER NOT NULL CHECK (customer_count >= 0),
  notes TEXT NOT NULL DEFAULT '',
  entered_by_id TEXT NOT NULL,
  entered_by_name TEXT NOT NULL,
  entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by_id TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS copart_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  rate_per_mile NUMERIC(10,4) NOT NULL CHECK (rate_per_mile >= 0),
  location_miles JSONB NOT NULL,
  seller_account TEXT NOT NULL,
  default_location TEXT NOT NULL,
  updated_by_id TEXT,
  updated_by_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS copart_lots (
  lot_number TEXT PRIMARY KEY,
  vin TEXT,
  year INTEGER,
  make TEXT,
  model TEXT,
  sale_date TEXT CHECK (sale_date IS NULL OR sale_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  auction_location TEXT,
  status TEXT,
  run_count INTEGER CHECK (run_count IS NULL OR run_count >= 0),
  reserve_price NUMERIC(14,2),
  high_bid NUMERIC(14,2),
  sale_price NUMERIC(14,2),
  copart_charges NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (copart_charges >= 0),
  tow_cost_override NUMERIC(14,2) CHECK (tow_cost_override IS NULL OR tow_cost_override >= 0),
  extras JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by_id TEXT,
  updated_by_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS copart_lots_sale_date_idx ON copart_lots (sale_date);
CREATE INDEX IF NOT EXISTS copart_lots_vin_idx ON copart_lots (vin);
INSERT INTO yard_closeout_migrations(version) VALUES (1) ON CONFLICT DO NOTHING;
`;
