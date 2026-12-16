import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { createZipStore, indexZip, readZipComment, readZipEntry } from "./zipStore";

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

it("writes records and a photo as separate zip pieces", async () => {
  directory = await mkdtemp(join(tmpdir(), "mahaffeys-zip-"));
  const path = join(directory, "app-state.zip");
  const zip = await createZipStore(path);
  const photo = Buffer.alloc(1024 * 1024, 7);
  const records = JSON.stringify({ tickets: [{ id: "t1", photoUrl: "/api/uploads/1" }] });
  const hash = createHash("sha256");
  const add = async (name: string, data: Buffer) => {
    hash.update(Buffer.from(name));
    hash.update(data);
    await zip.add(name, data);
  };
  await add("state.json", Buffer.from(records));
  await add("blobs/media_uploads/photo/content", photo);
  expect(records.includes(photo.toString("base64"))).toBe(false);
  expect(records.length).toBeLessThan(200);
  await zip.finish(JSON.stringify({ format: "mahaffeys-app-state-v3", recordCount: 2, checksum: hash.digest("hex") }));

  const comment = JSON.parse(await readZipComment(path)) as { recordCount: number; checksum: string };
  expect(comment.recordCount).toBe(2);
  const entries = await indexZip(path);
  expect(entries.map((entry) => entry.name)).toEqual(["state.json", "blobs/media_uploads/photo/content"]);
  const storedPhoto = await readZipEntry(path, entries[1]);
  expect(storedPhoto.equals(photo)).toBe(true);
  expect(JSON.parse((await readZipEntry(path, entries[0])).toString("utf8")).tickets[0].id).toBe("t1");
});
