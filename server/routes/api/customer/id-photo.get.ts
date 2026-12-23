import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireCustomer } from "../../../utils/customerAuth";
import { mediaBytes, uploadIdFromPhotoUrl } from "../../../utils/customerMedia";
import { query } from "../../../utils/db";

export default defineHandler(async (event) => {
  const session = await requireCustomer(event);
  const photoUrl = session.customer.idPhotoUrl;
  if (!photoUrl) throw createError({ statusCode: 404, statusMessage: "No ID photo on file" });

  if (photoUrl.startsWith("data:image/")) {
    const comma = photoUrl.indexOf(",");
    const header = photoUrl.slice(5, comma);
    const contentType = header.split(";")[0] || "image/jpeg";
    const bytes = Uint8Array.from(Buffer.from(photoUrl.slice(comma + 1), "base64"));
    return new Response(bytes, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const uploadId = uploadIdFromPhotoUrl(photoUrl);
  if (!uploadId) throw createError({ statusCode: 404, statusMessage: "No ID photo on file" });
  const result = await query<{ file_name: string; content_type: string; content: Buffer }>(
    "SELECT file_name, content_type, content FROM media_uploads WHERE id = $1",
    [uploadId],
  );
  const media = result.rows[0];
  if (!media) throw createError({ statusCode: 404, statusMessage: "No ID photo on file" });
  const bytes = mediaBytes(media.content);
  return new Response(bytes, {
    headers: {
      "Content-Type": media.content_type || "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
