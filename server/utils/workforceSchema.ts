import type { Pool } from "pg";
import { CERTIFICATION_TYPE_SEEDS } from "../../src/utils/certStatus";

/**
 * New workforce tables only. Nothing here alters an existing table.
 * Safe to run on every startup.
 *
 * Supplemental backup tables are dumped with the nightly snapshot but are not
 * required to restore an older snapshot that does not contain them yet.
 */
export const workforceSchemaSql = `
CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  job_title TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  hired_on TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS employees_status_idx ON employees (status, display_name);

CREATE TABLE IF NOT EXISTS certification_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  default_valid_months INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('cert', 'machine_signoff')),
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS employee_certifications (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  type_id TEXT NOT NULL REFERENCES certification_types(id),
  issued_on TEXT NOT NULL,
  expires_on TEXT,
  notes TEXT NOT NULL DEFAULT '',
  file_name TEXT,
  content_type TEXT,
  byte_size INTEGER,
  content BYTEA,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS employee_certifications_employee_idx ON employee_certifications (employee_id, expires_on);

CREATE TABLE IF NOT EXISTS training_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'custom' CHECK (kind IN ('new_hire', 'custom')),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS training_template_items (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES training_templates(id) ON DELETE CASCADE,
  resource_id TEXT,
  resource_title TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS training_assignments (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  resource_id TEXT,
  resource_title TEXT NOT NULL,
  template_id TEXT REFERENCES training_templates(id) ON DELETE SET NULL,
  assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  signed_off_at TIMESTAMPTZ,
  signed_off_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS training_assignments_employee_idx ON training_assignments (employee_id, assigned_at DESC);

CREATE TABLE IF NOT EXISTS machine_checks (
  id TEXT PRIMARY KEY,
  equipment_id TEXT NOT NULL,
  equipment_name TEXT NOT NULL,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  hour_reading NUMERIC NOT NULL,
  items JSONB NOT NULL,
  failed BOOLEAN NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  checked_on TEXT NOT NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS machine_checks_equipment_idx ON machine_checks (equipment_id, checked_on DESC);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('incident', 'near_miss')),
  occurred_on TEXT NOT NULL,
  employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
  equipment_id TEXT,
  equipment_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  reported_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS incidents_occurred_idx ON incidents (occurred_on DESC);

CREATE TABLE IF NOT EXISTS incident_photos (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  content BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_emergency_contacts (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  relationship TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_documents (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('w4', 'i9')),
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  content BYTEA NOT NULL,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workforce_alert_markers (
  yard_date TEXT PRIMARY KEY,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  summary TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS equipment_hour_readings (
  id TEXT PRIMARY KEY,
  equipment_id TEXT NOT NULL,
  reading NUMERIC NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  recorded_by_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('quick_entry', 'pre_start', 'service', 'admin_correction', 'meter_replacement')),
  reason TEXT NOT NULL DEFAULT '',
  previous_reading NUMERIC,
  voided BOOLEAN NOT NULL DEFAULT FALSE,
  void_reason TEXT NOT NULL DEFAULT '',
  voided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  voided_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS equipment_hour_readings_equipment_idx ON equipment_hour_readings (equipment_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS equipment_service_photos (
  id TEXT PRIMARY KEY,
  maintenance_log_id TEXT NOT NULL,
  equipment_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  content BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS equipment_service_photos_log_idx ON equipment_service_photos (maintenance_log_id);
`;

/** Restore order respects foreign keys. Users come first so links survive a restore. */
export const supplementalBackupTables: Array<{ table: string; key: string }> = [
  { table: "users", key: "id" },
  { table: "learn_resources", key: "id" },
  { table: "media_uploads", key: "id" },
  { table: "certification_types", key: "id" },
  { table: "employees", key: "id" },
  { table: "employee_certifications", key: "id" },
  { table: "training_templates", key: "id" },
  { table: "training_template_items", key: "id" },
  { table: "training_assignments", key: "id" },
  { table: "machine_checks", key: "id" },
  { table: "incidents", key: "id" },
  { table: "incident_photos", key: "id" },
  { table: "employee_emergency_contacts", key: "id" },
  { table: "employee_documents", key: "id" },
  { table: "workforce_alert_markers", key: "yard_date" },
  { table: "equipment_hour_readings", key: "id" },
  { table: "equipment_service_photos", key: "id" },
  { table: "end_of_day_entries", key: "business_date" },
  { table: "copart_lots", key: "lot_number" },
  { table: "copart_settings", key: "singleton" },
  { table: "yard_closeout_migrations", key: "version" },
];

type SqlClient = Pick<Pool, "query">;

export async function ensureWorkforceTables(database: SqlClient) {
  for (const statement of workforceSchemaSql.split(";").map((part) => part.trim()).filter(Boolean)) {
    await database.query(statement);
  }
  for (const type of CERTIFICATION_TYPE_SEEDS) {
    await database.query(
      `INSERT INTO certification_types (id, name, default_valid_months, kind, sort_order)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [type.id, type.name, type.defaultValidMonths, type.kind, type.sortOrder],
    );
  }
  await database.query(
    `INSERT INTO training_templates (id, name, kind) VALUES ('new-hire', 'New hire checklist', 'new_hire') ON CONFLICT (id) DO NOTHING`,
  );
  await database.query("ALTER TABLE machine_checks ADD COLUMN IF NOT EXISTS greased BOOLEAN");
}
