import { randomUUID } from "node:crypto";
import { createError } from "nitro/h3";
import { query } from "./db";

const MAX_FILE_SIZE = 2.5 * 1024 * 1024;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

export function parseCustomerPhotoDataUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) {
    throw createError({ statusCode: 400, statusMessage: "A front-of-ID photo is required" });
  }
  const match = value.trim().match(DATA_URL);
  if (!match) {
    throw createError({ statusCode: 400, statusMessage: "Upload a JPEG, PNG, or WebP photo of the front of the ID" });
  }
  const contentType = match[1].toLowerCase();
  const bytes = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (!bytes.length) throw createError({ statusCode: 400, statusMessage: "The ID photo could not be read" });
  if (bytes.length > MAX_FILE_SIZE) {
    throw createError({ statusCode: 413, statusMessage: "ID photos must be 2.5 MB or smaller after compression" });
  }
  return { contentType, bytes };
}

export async function storeCustomerPhoto(dataUrl: unknown, fileName: string) {
  const photo = parseCustomerPhotoDataUrl(dataUrl);
  const id = randomUUID();
  await query(`
    INSERT INTO media_uploads (id, file_name, content_type, byte_size, content, uploaded_by)
    VALUES ($1, $2, $3, $4, $5, NULL)
  `, [id, fileName, photo.contentType, photo.bytes.length, photo.bytes]);
  return `/api/uploads/${id}`;
}

export function uploadIdFromPhotoUrl(photoUrl: string | undefined) {
  const match = String(photoUrl || "").match(/^\/api\/uploads\/([0-9a-f-]{36})$/i);
  return match?.[1] ?? null;
}

export function mediaBytes(content: Buffer | Uint8Array | string): Uint8Array {
  if (typeof content === "string") {
    const hex = content.startsWith("\\x") ? content.slice(2) : content;
    if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) return Uint8Array.from(Buffer.from(hex, "hex"));
    return Uint8Array.from(Buffer.from(content));
  }
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}
