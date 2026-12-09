import { Buffer } from "node:buffer";
import type { Pool } from "pg";
import { copperGradingCheatSheetPdfBase64 } from "../seeds/learn/copperGradingCheatSheet";
import { learnSeedRecords, STARTER_SEED_KEY } from "./learnSeed";

/**
 * New tables only. Nothing here changes, drops, or rewrites an existing table.
 * Safe to run on every startup against the live database.
 */
export const learnSchemaSql = `
CREATE TABLE IF NOT EXISTS learn_resources (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('guide', 'file', 'link')),
  summary TEXT NOT NULL DEFAULT '',
  body_markdown TEXT,
  external_url TEXT,
  file_name TEXT,
  content_type TEXT,
  byte_size INTEGER,
  content BYTEA,
  sort_order INTEGER NOT NULL DEFAULT 1000,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (kind = 'guide' AND body_markdown IS NOT NULL AND length(btrim(body_markdown)) > 0 AND external_url IS NULL AND content IS NULL)
    OR (kind = 'link' AND external_url IS NOT NULL AND body_markdown IS NULL AND content IS NULL)
    OR (kind = 'file' AND content IS NOT NULL AND file_name IS NOT NULL AND content_type IS NOT NULL AND byte_size IS NOT NULL AND body_markdown IS NULL AND external_url IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS learn_resources_category_idx ON learn_resources (category, sort_order, title);

CREATE TABLE IF NOT EXISTS learn_seed_markers (
  seed_key TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

type SqlClient = Pick<Pool, "query" | "connect">;

export async function ensureLearnTables(database: SqlClient) {
  await database.query(learnSchemaSql);
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const marker = await client.query(
      "INSERT INTO learn_seed_markers (seed_key) VALUES ($1) ON CONFLICT DO NOTHING RETURNING seed_key",
      [STARTER_SEED_KEY],
    );
    if (marker.rows.length) {
      const pdf = Buffer.from(copperGradingCheatSheetPdfBase64, "base64");
      for (const resource of learnSeedRecords()) {
        const isFile = resource.kind === "file";
        await client.query(
          `INSERT INTO learn_resources (
            id, title, category, kind, summary, body_markdown, external_url,
            file_name, content_type, byte_size, content, sort_order
          ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8, $9, $10, $11)`,
          [
            resource.id,
            resource.title,
            resource.category,
            resource.kind,
            resource.summary,
            resource.bodyMarkdown,
            isFile ? resource.fileName : null,
            isFile ? "application/pdf" : null,
            isFile ? pdf.length : null,
            isFile ? pdf : null,
            resource.sortOrder,
          ],
        );
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
