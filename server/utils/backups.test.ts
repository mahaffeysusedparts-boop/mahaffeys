import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { getBackupDir, runBackup } from "./backups";
import { closeDatabase, query } from "./db";
import { indexZip, readZipComment, readZipEntry } from "./zipStore";

let directory: string | undefined;
afterEach(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

it("stores a photo outside the records JSON", async () => {
  directory = await mkdtemp(join(tmpdir(), "mahaffeys-backup-"));
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NITRO_PREVIEW_DATA_DIR", join(directory, "local-preview"));
  const photo = Buffer.from("scale-photo-bytes");
  await query(
    "INSERT INTO media_uploads(id, file_name, content_type, byte_size, content) VALUES ($1,$2,$3,$4,$5)",
    ["10000000-0000-4000-8000-000000000099", "scale.jpg", "image/jpeg", photo.length, photo],
  );
  const result = await runBackup();
  expect(result.fileName.endsWith(".zip")).toBe(true);
  const path = join(getBackupDir(), result.fileName);
  const comment = JSON.parse(await readZipComment(path)) as { format: string; recordCount: number };
  expect(comment.format).toBe("mahaffeys-app-state-v3");
  expect(comment.recordCount).toBeGreaterThan(0);
  const entries = await indexZip(path);
  const records = entries.find((entry) => entry.name === "tables/media_uploads.json");
  const blob = entries.find((entry) => entry.name.startsWith("blobs/media_uploads/"));
  expect(records).toBeTruthy();
  expect(blob).toBeTruthy();
  const tableJson = (await readZipEntry(path, records!)).toString("utf8");
  expect(tableJson).not.toContain(photo.toString("base64"));
  expect(tableJson).toContain(blob!.name);
  expect(await readZipEntry(path, blob!)).toEqual(photo);
});
