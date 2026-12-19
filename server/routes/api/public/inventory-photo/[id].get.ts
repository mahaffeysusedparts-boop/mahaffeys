import { defineHandler } from "nitro";
import { createError, getQuery, getRouterParam } from "nitro/h3";
import { parsePublicPhotoSize, renderPublicInventoryPhoto } from "../../../../utils/publicInventoryPhotos";

export default defineHandler(async (event) => {
  const id = getRouterParam(event, "id")?.trim();
  if (!id || id.length > 180) {
    throw createError({ statusCode: 400, statusMessage: "Invalid vehicle photo ID" });
  }
  const rawSize = getQuery(event).size;
  const size = parsePublicPhotoSize(typeof rawSize === "string" ? rawSize : undefined);
  try {
    const photo = await renderPublicInventoryPhoto(id, size);
    if (!photo) throw createError({ statusCode: 404, statusMessage: "Vehicle photo not found" });
    return new Response(photo.bytes, {
      headers: {
        "Content-Type": photo.contentType,
        "Content-Length": String(photo.bytes.byteLength),
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        ETag: photo.etag,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error && typeof error === "object" && "statusCode" in error) throw error;
    throw createError({ statusCode: 404, statusMessage: "Vehicle photo not found" });
  }
});
