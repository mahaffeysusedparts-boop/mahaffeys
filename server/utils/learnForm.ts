import { Buffer } from "node:buffer";
import type { H3Event } from "nitro/h3";
import { readMultipartFormData } from "nitro/h3";
import { validateLearnWrite, type LearnFilePayload } from "./learnModel";

export async function readLearnWrite(event: H3Event, keepExistingFile: boolean) {
  const parts = await readMultipartFormData(event);
  const fields: Record<string, string> = {};
  let file: LearnFilePayload | null = null;
  for (const part of parts ?? []) {
    if (!part.name) continue;
    if (part.name === "file" && part.filename) {
      const data = Buffer.isBuffer(part.data) ? part.data : Buffer.from(part.data);
      file = { fileName: part.filename, contentType: part.type || "", data };
    } else if (part.name !== "file") {
      const data = Buffer.isBuffer(part.data) ? part.data : Buffer.from(part.data);
      fields[part.name] = data.toString("utf8");
    }
  }
  return validateLearnWrite({
    title: fields.title,
    category: fields.category,
    kind: fields.kind,
    summary: fields.summary,
    bodyMarkdown: fields.bodyMarkdown,
    externalUrl: fields.externalUrl,
    file,
    keepExistingFile,
  });
}
