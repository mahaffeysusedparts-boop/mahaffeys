import type { PoolClient } from "pg";
import { supplementalBackupTables } from "./workforceSchema";

type SnapshotRow = Record<string, unknown>;

function encodeRow(row: SnapshotRow): SnapshotRow {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => {
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) return [key, { base64: Buffer.from(value).toString("base64") }];
    return [key, value];
  }));
}

/** Adds learn, uploads, users, and workforce tables to a snapshot without making older snapshots invalid. */
export async function dumpSupplementalTables(client: PoolClient, tables: Record<string, unknown[]>) {
  for (const entry of supplementalBackupTables) {
    const rows = await client.query(`SELECT * FROM "${entry.table}"`);
    tables[entry.table] = rows.rows.map((row) => encodeRow(row));
  }
}

function isBase64(value: unknown): value is { base64: string } {
  return Boolean(value) && typeof value === "object" && typeof (value as { base64?: unknown }).base64 === "string";
}

async function restoreTable(client: PoolClient, table: string, key: string, rows: SnapshotRow[], resolveBytea?: (blob: string) => Promise<Buffer>) {
  const columns = (await client.query(
    "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1",
    [table],
  )).rows as Array<{ column_name: string; data_type: string }>;
  const valid = new Set(columns.map((column) => column.column_name));
  const jsonColumns = new Set(columns.filter((column) => column.data_type === "json" || column.data_type === "jsonb").map((column) => column.column_name));
  const byteaColumns = new Set(columns.filter((column) => column.data_type === "bytea").map((column) => column.column_name));
  const approvers: Array<{ id: unknown; approvedBy: unknown }> = [];
  for (const row of rows) {
    const keys = Object.keys(row).filter((column) => table !== "users" || column !== "approved_by");
    if (!keys.includes(key) || keys.some((column) => !valid.has(column))) throw new Error(`Invalid ${table} snapshot columns`);
    const values = [];
    for (const column of keys) {
      const value = row[column];
      if (byteaColumns.has(column) && value && typeof value === "object" && typeof (value as { blob?: unknown }).blob === "string") {
        if (!resolveBytea) throw new Error(`Backup photo reference cannot be read for ${table}`);
        values.push(await resolveBytea((value as { blob: string }).blob));
      } else if (byteaColumns.has(column) && isBase64(value)) values.push(Buffer.from(value.base64, "base64"));
      else if (jsonColumns.has(column)) values.push(JSON.stringify(value));
      else values.push(value);
    }
    const updates = keys.filter((column) => column !== key).map((column) => `"${column}" = EXCLUDED."${column}"`).join(", ");
    const conflict = updates ? `ON CONFLICT ("${key}") DO UPDATE SET ${updates}` : `ON CONFLICT ("${key}") DO NOTHING`;
    await client.query(
      `INSERT INTO "${table}" (${keys.map((column) => `"${column}"`).join(", ")}) VALUES (${keys.map((_, index) => `$${index + 1}`).join(", ")}) ${conflict}`,
      values,
    );
    if (table === "users") approvers.push({ id: row.id, approvedBy: row.approved_by ?? null });
  }
  for (const approver of approvers) {
    await client.query("UPDATE users SET approved_by = $2 WHERE id = $1", [approver.id, approver.approvedBy]);
  }
}

export async function restoreSupplementalTables(client: PoolClient, tables: Record<string, SnapshotRow[] | undefined>, resolveBytea?: (blob: string) => Promise<Buffer>) {
  for (const entry of supplementalBackupTables) {
    const rows = tables[entry.table];
    if (!Array.isArray(rows)) continue;
    await restoreTable(client, entry.table, entry.key, rows, resolveBytea);
  }
}
