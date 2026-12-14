import { Buffer } from "node:buffer";
import type { H3Event } from "nitro/h3";
import { readMultipartFormData } from "nitro/h3";
import { detectLearnFileType, fileBytesMatchType, safeFileName } from "./learnModel";

export const WORKFORCE_MAX_FILE_BYTES = 15 * 1024 * 1024;

export interface WorkforceUpload {
  fileName: string;
  contentType: string;
  data: Buffer;
}

export async function readWorkforceForm(event: H3Event): Promise<{ fields: Record<string, string>; files: WorkforceUpload[] }> {
  const parts = await readMultipartFormData(event);
  const fields: Record<string, string> = {};
  const files: WorkforceUpload[] = [];
  for (const part of parts ?? []) {
    if (!part.name) continue;
    const data = Buffer.isBuffer(part.data) ? part.data : Buffer.from(part.data);
    if (part.filename) files.push({ fileName: part.filename, contentType: part.type || "", data });
    else fields[part.name] = data.toString("utf8");
  }
  return { fields, files };
}

export function uploadError(result: { ok: true; file: WorkforceUpload } | { ok: false; error: string } | null): string | null {
  if (!result) return null;
  return result.ok ? null : result.error;
}

export function acceptWorkforceFile(file: WorkforceUpload): { ok: true; file: WorkforceUpload } | { ok: false; error: string } {
  if (!file.data.length) return { ok: false, error: "The file is empty." };
  if (file.data.length > WORKFORCE_MAX_FILE_BYTES) return { ok: false, error: "Files must be 15 MB or smaller." };
  const contentType = detectLearnFileType(file.fileName, file.contentType);
  if (!contentType || !fileBytesMatchType(contentType, file.data)) {
    return { ok: false, error: "Upload a JPEG, PNG, WebP, GIF, or PDF." };
  }
  return { ok: true, file: { fileName: safeFileName(file.fileName), contentType, data: file.data } };
}

export function fileBytes(content: Buffer | Uint8Array | string) {
  if (typeof content === "string") {
    const hex = content.startsWith("\\x") ? content.slice(2) : content;
    if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) return Uint8Array.from(Buffer.from(hex, "hex"));
    return Uint8Array.from(Buffer.from(content));
  }
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}

export function fileResponse(fileName: string, contentType: string, content: Buffer | Uint8Array | string) {
  const bytes = fileBytes(content);
  const safeName = fileName.replace(/["\\\r\n]/g, "_");
  return new Response(bytes, {
    headers: {
      "Content-Type": contentType || "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
