import { randomUUID } from "node:crypto";
import { query } from "./db";
import type { LearnWrite } from "./learnModel";

export interface LearnResource {
  id: string;
  title: string;
  category: string;
  kind: "guide" | "file" | "link";
  summary: string;
  bodyMarkdown: string | null;
  externalUrl: string | null;
  fileName: string | null;
  contentType: string | null;
  byteSize: number | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

interface LearnRow {
  id: string;
  title: string;
  category: string;
  kind: "guide" | "file" | "link";
  summary: string;
  body_markdown: string | null;
  external_url: string | null;
  file_name: string | null;
  content_type: string | null;
  byte_size: number | null;
  content?: Buffer | null;
  sort_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

const PUBLIC_COLUMNS = `id, title, category, kind, summary, body_markdown, external_url,
  file_name, content_type, byte_size, sort_order, created_at, updated_at`;

function asIso(value: Date | string) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toLearnResource(row: LearnRow): LearnResource {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    kind: row.kind,
    summary: row.summary,
    bodyMarkdown: row.body_markdown,
    externalUrl: row.external_url,
    fileName: row.file_name,
    contentType: row.content_type,
    byteSize: row.byte_size,
    sortOrder: row.sort_order,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export async function listLearnResources() {
  const result = await query<LearnRow>(
    `SELECT ${PUBLIC_COLUMNS} FROM learn_resources ORDER BY category, sort_order, title`,
  );
  return result.rows.map(toLearnResource);
}

export async function getLearnResource(id: string) {
  const result = await query<LearnRow>(
    `SELECT ${PUBLIC_COLUMNS} FROM learn_resources WHERE id = $1`,
    [id],
  );
  return result.rows[0] ? toLearnResource(result.rows[0]) : null;
}

export async function getLearnFile(id: string) {
  const result = await query<{ file_name: string; content_type: string; content: Buffer }>(
    "SELECT file_name, content_type, content FROM learn_resources WHERE id = $1 AND kind = 'file'",
    [id],
  );
  return result.rows[0] ?? null;
}

async function nextSortOrder(category: string) {
  const result = await query<{ next: number }>(
    "SELECT COALESCE(MAX(sort_order), 0) + 10 AS next FROM learn_resources WHERE category = $1",
    [category],
  );
  return Number(result.rows[0]?.next ?? 1000);
}

function storedFile(write: LearnWrite) {
  if (write.kind !== "file" || !write.file) return { fileName: null, contentType: null, byteSize: null, content: null };
  return {
    fileName: write.file.fileName,
    contentType: write.file.contentType,
    byteSize: write.file.data.length,
    content: write.file.data,
  };
}

export async function createLearnResource(write: LearnWrite, userId: string) {
  const id = randomUUID();
  const file = storedFile(write);
  const sortOrder = await nextSortOrder(write.category);
  const result = await query<LearnRow>(
    `INSERT INTO learn_resources (
      id, title, category, kind, summary, body_markdown, external_url,
      file_name, content_type, byte_size, content, sort_order, created_by, updated_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)
    RETURNING ${PUBLIC_COLUMNS}`,
    [
      id, write.title, write.category, write.kind, write.summary, write.bodyMarkdown, write.externalUrl,
      file.fileName, file.contentType, file.byteSize, file.content, sortOrder, userId,
    ],
  );
  return toLearnResource(result.rows[0]);
}

export async function updateLearnResource(id: string, write: LearnWrite, userId: string) {
  const existing = await query<{ id: string; kind: string }>(
    "SELECT id, kind FROM learn_resources WHERE id = $1",
    [id],
  );
  const current = existing.rows[0];
  if (!current) return null;
  if (write.kind === "file" && !write.file && current.kind !== "file") return { error: "Choose a PDF or an image." as const };
  const file = storedFile(write);
  const result = await query<LearnRow>(
    `UPDATE learn_resources SET
      title = $2,
      category = $3,
      kind = $4,
      summary = $5,
      body_markdown = $6,
      external_url = $7,
      file_name = CASE WHEN $4 = 'file' THEN COALESCE($8, file_name) ELSE NULL END,
      content_type = CASE WHEN $4 = 'file' THEN COALESCE($9, content_type) ELSE NULL END,
      byte_size = CASE WHEN $4 = 'file' THEN COALESCE($10, byte_size) ELSE NULL END,
      content = CASE WHEN $4 = 'file' THEN COALESCE($11, content) ELSE NULL END,
      updated_by = $12,
      updated_at = NOW()
    WHERE id = $1
    RETURNING ${PUBLIC_COLUMNS}`,
    [
      id, write.title, write.category, write.kind, write.summary, write.bodyMarkdown, write.externalUrl,
      file.fileName, file.contentType, file.byteSize, file.content, userId,
    ],
  );
  return toLearnResource(result.rows[0]);
}

export async function deleteLearnResource(id: string) {
  const result = await query("DELETE FROM learn_resources WHERE id = $1", [id]);
  return (result.rowCount ?? 0) > 0;
}
