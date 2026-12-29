import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface MediaRow {
  file_name: string;
  content_type: string;
  content: Buffer;
}

export default defineHandler(async (event) => {
  await requireUser(event);
  const id = getRouterParam(event, "id");
  if (!id || !UUID_PATTERN.test(id)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid upload ID" });
  }

  const result = await query<MediaRow>(
    "SELECT file_name, content_type, content FROM media_uploads WHERE id = $1",
    [id],
  );
  const media = result.rows[0];
  if (!media) throw createError({ statusCode: 404, statusMessage: "Upload not found" });

  const safeFileName = media.file_name.replace(/["\\\r\n]/g, "_");
  const bytes = mediaBytes(media.content);
  return new Response(bytes, {
    headers: {
      "Content-Type": media.content_type || "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `inline; filename="${safeFileName}"`,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "X-Upload-Filename": safeFileName,
    },
  });
});

function mediaBytes(content: Buffer | Uint8Array | string): Uint8Array {
  if (typeof content === "string") {
    const hex = content.startsWith("\\x") ? content.slice(2) : content;
    if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) return Uint8Array.from(Buffer.from(hex, "hex"));
    return Uint8Array.from(Buffer.from(content));
  }
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}
