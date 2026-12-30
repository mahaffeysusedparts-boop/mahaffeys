import { createHash } from "node:crypto";
import { mkdir, open, readdir, readFile, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { PoolClient } from "pg";
import { withTransaction } from "./db";
import { canonicalBackupTables, weightTicketBackupTables, yardBinWeightBackupTables } from './buyingPriceSchema';
import { materialBinBackupTables } from './materialBinSchema';
import { supplementalBackupTables } from './workforceSchema';
import { lockFinancialState } from './financialState';
import { isLocalPreview, localPreviewDirectory } from './databaseMode';
import { createZipStore, indexZip, readZipComment, readZipEntry, type ZipEntryRef } from './zipStore';

/**
 * Server-side app-state backups.
 *
 * Every backup is a JSON snapshot in the same shape as the client JSON
 * backup (key → value), plus a meta block with record counts and a SHA-256
 * checksum. Files land in NITRO_BACKUP_DIR (default ./data/backups) and are
 * pruned to the newest NITRO_BACKUP_RETENTION (default 30) files.
 */

const BACKUP_FILE_PATTERN = /^app-state-\d{8}-\d{6}\.zip$|^app-state-\d{8}-\d{4}\.json$/;

const backupTables = [...new Set<string>([
  ...canonicalBackupTables,
  ...weightTicketBackupTables,
  ...yardBinWeightBackupTables,
  ...materialBinBackupTables,
  ...supplementalBackupTables.map((entry) => entry.table),
])];

function rowIdentity(row: Record<string, unknown>, index: number) {
  for (const key of ["id", "ticket_id", "user_id", "seed_key", "singleton", "business_date", "yard_date", "version"]) {
    if (row[key] != null && String(row[key])) return String(row[key]).replace(/[^a-zA-Z0-9._-]/g, "_");
  }
  return String(index);
}

function isBinary(value: unknown): value is Buffer | Uint8Array {
  return Buffer.isBuffer(value) || value instanceof Uint8Array;
}

export function isDatabaseConfigured() {
  return isLocalPreview() || Boolean(process.env.NITRO_DATABASE_URL || process.env.DATABASE_URL);
}

export function getBackupDir() {
  if (isLocalPreview()) return join(localPreviewDirectory(), 'backups');
  // /data is the container volume. A redeploy keeps nightly snapshots only when this path is mounted.
  return resolve(process.env.NITRO_BACKUP_DIR || (process.env.NODE_ENV === 'production' ? '/data/backups' : './data/backups'));
}

export function getRetentionCount() {
  const parsed = Number.parseInt(process.env.NITRO_BACKUP_RETENTION || process.env.NITRO_BACKUP_RETENTION_DAYS || "30", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

export interface BackupResult {
  fileName: string;
  recordCount: number;
  sizeBytes: number;
}

async function byteaColumns(client: PoolClient, table: string) {
  const result = await client.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = $1 AND data_type = 'bytea'`,
    [table],
  );
  return result.rows.map((row) => row.column_name);
}

/**
 * Writes a zip of records plus one file per photo or PDF.
 * Pieces are hashed and written one at a time. Photo bytes are never pasted
 * into the records JSON, which is what made backups throw "Invalid string length".
 */
export async function runBackup(): Promise<BackupResult> {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const fileName = `app-state-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.zip`;
  const dir = getBackupDir();
  await mkdir(dir, { recursive: true });
  const path = join(dir, fileName);
  const zip = await createZipStore(path);
  const hash = createHash("sha256");
  let recordCount = 0;

  const add = async (name: string, data: Buffer) => {
    hash.update(Buffer.from(name));
    hash.update(data);
    await zip.add(name, data);
  };

  try {
  await withTransaction(async (client) => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await lockFinancialState(client);
    await client.query("SELECT pg_advisory_xact_lock(114682)");
    const stateRows = await client.query<{ key: string; value: unknown }>("SELECT key, value FROM app_state ORDER BY key");
    const state = Object.fromEntries(stateRows.rows.map((row) => [row.key, row.value]));
    recordCount += Object.keys(state).length;
    await add("state.json", Buffer.from(JSON.stringify(state)));

    for (const table of backupTables) {
      const binary = new Set(await byteaColumns(client, table));
      const rows = await client.query(`SELECT * FROM "${table}"`);
      const slim: Record<string, unknown>[] = [];
      for (const [index, row] of rows.rows.entries()) {
        const copy: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(row)) {
          if (binary.has(key) && isBinary(value)) {
            const blobName = `blobs/${table}/${rowIdentity(row, index)}/${key}`;
            await add(blobName, Buffer.from(value));
            copy[key] = { blob: blobName };
          } else {
            copy[key] = value;
          }
        }
        slim.push(copy);
      }
      recordCount += slim.length;
      await add(`tables/${table}.json`, Buffer.from(JSON.stringify(slim)));
    }
  });

  const checksum = hash.digest("hex");
  await zip.finish(JSON.stringify({ format: "mahaffeys-app-state-v3", recordCount, checksum, generatedAt: now.toISOString() }));
  } catch (error) {
    await zip.discard().catch(() => undefined);
    await unlink(path).catch(() => undefined);
    throw error;
  }
  const sizeBytes = (await stat(path)).size;
  await pruneBackups();
  return { fileName, recordCount, sizeBytes };
}

export async function openBackupZip(name: string): Promise<{ path: string; entries: ZipEntryRef[]; comment: { format?: string; recordCount?: number; checksum?: string } } | null> {
  if (!BACKUP_FILE_PATTERN.test(name) || !name.endsWith(".zip")) return null;
  const path = join(getBackupDir(), name);
  try {
    const entries = await indexZip(path);
    const raw = await readZipComment(path);
    const comment = raw ? JSON.parse(raw) as { format?: string; recordCount?: number; checksum?: string } : {};
    return { path, entries, comment };
  } catch {
    return null;
  }
}

export async function readBackupEntry(name: string, entry: ZipEntryRef): Promise<Buffer> {
  return readZipEntry(join(getBackupDir(), name), entry);
}

export interface BackupFileInfo {
  name: string;
  sizeBytes: number;
  createdAt: string;
  recordCount: number | null;
}

/** Lists backup files newest-first with sizes and (best-effort) record counts. */
export async function listBackups(): Promise<BackupFileInfo[]> {
  const dir = getBackupDir();
  let names: string[];
  try {
    names = (await readdir(dir)).filter((name) => BACKUP_FILE_PATTERN.test(name));
  } catch {
    return [];
  }
  if (names.length === 0) return [];

  const files = await Promise.all(
    names.map(async (name) => {
      const info = await stat(join(dir, name));
      return { name, sizeBytes: info.size, createdAt: info.mtime.toISOString(), recordCount: null as number | null };
    }),
  );
  files.sort((a, b) => b.name.localeCompare(a.name));

  await Promise.all(
    files.map(async (file) => {
      try {
        if (file.name.endsWith(".zip")) {
          const comment = JSON.parse(await readZipComment(join(dir, file.name))) as { recordCount?: number };
          file.recordCount = typeof comment.recordCount === "number" ? comment.recordCount : null;
          return;
        }
        const handle = await open(join(dir, file.name), "r");
        try {
          const head = Buffer.alloc(8192);
          const { bytesRead } = await handle.read(head, 0, head.length, 0);
          const match = head.subarray(0, bytesRead).toString("utf8").match(/"recordCount"\s*:\s*(\d+)/);
          file.recordCount = match ? Number(match[1]) : null;
        } finally {
          await handle.close();
        }
      } catch {
        /* corrupt or partially-written file — leave count null */
      }
    }),
  );
  return files;
}

/** Keeps only the newest N backup files (N = retention setting). */
export async function pruneBackups(): Promise<number> {
  const { unlink } = await import("node:fs/promises");
  const dir = getBackupDir();
  let names: string[];
  try {
    names = (await readdir(dir)).filter((name) => BACKUP_FILE_PATTERN.test(name)).sort();
  } catch {
    return 0;
  }
  const excess = names.slice(0, Math.max(0, names.length - getRetentionCount()));
  for (const name of excess) {
    try {
      await unlink(join(dir, name));
    } catch {
      /* already gone */
    }
  }
  return excess.length;
}

/**
 * Reads one backup file by exact name. The name is validated against the
 * strict file pattern so path traversal is impossible.
 */
export async function readBackupFile(name: string, maxBytes = Infinity): Promise<{ content: string | Buffer; sizeBytes: number; zip: boolean } | null> {
  if (!BACKUP_FILE_PATTERN.test(name)) return null;
  const dir = getBackupDir();
  const path = join(dir, name);
  try {
    const info = await stat(path);
    if (info.size > maxBytes) return { content: "", sizeBytes: info.size, zip: name.endsWith(".zip") };
    if (name.endsWith(".zip")) {
      const content = await readFile(path);
      return { content, sizeBytes: content.length, zip: true };
    }
    const content = await readFile(path, "utf8");
    return { content, sizeBytes: Buffer.byteLength(content, "utf8"), zip: false };
  } catch {
    return null;
  }
}
