export const materialBinSchema = `
CREATE TABLE IF NOT EXISTS material_bins (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  material_id TEXT NOT NULL,
  material_name TEXT NOT NULL,
  location TEXT,
  notes TEXT,
  current_lbs NUMERIC(14,1) NOT NULL DEFAULT 0,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT,
  updated_by_name TEXT
);
CREATE INDEX IF NOT EXISTS material_bins_material_idx ON material_bins (material_id, name);
CREATE INDEX IF NOT EXISTS material_bins_archived_idx ON material_bins (archived_at);

CREATE TABLE IF NOT EXISTS material_bin_events (
  id TEXT PRIMARY KEY,
  bin_id TEXT NOT NULL REFERENCES material_bins(id),
  action TEXT NOT NULL CHECK (action IN ('CREATED','UPDATED','ARCHIVED','RESTORED','ADD','REMOVE','SET','CORRECT')),
  amount_lbs NUMERIC(14,1),
  before_lbs NUMERIC(14,1) NOT NULL,
  after_lbs NUMERIC(14,1) NOT NULL,
  note TEXT,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  source_ticket_id TEXT,
  source_line_id TEXT,
  corrects_event_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS material_bin_events_bin_idx ON material_bin_events (bin_id, created_at DESC);
`;

/** Bin inventory added after the first snapshots. Older backups omit these tables and still restore. */
export const materialBinBackupTables = ['material_bins', 'material_bin_events'] as const;
