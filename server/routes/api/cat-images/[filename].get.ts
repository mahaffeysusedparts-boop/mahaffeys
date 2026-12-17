import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { CAT_IMAGE_CACHE_CONTROL, readCatImage, sanitizeCatImageFilename } from "../../../utils/catImages";

export default defineHandler(async (event) => {
  await requireUser(event);
  const filename = sanitizeCatImageFilename(getRouterParam(event, "filename"));
  if (!filename) throw createError({ statusCode: 400, statusMessage: "Invalid converter image name" });

  const image = await readCatImage(filename);
  if (!image) throw createError({ statusCode: 404, statusMessage: "Converter image not found" });

  const safeFileName = image.filename.replace(/["\\\r\n]/g, "_");
  return new Response(image.bytes, {
    headers: {
      "Content-Type": image.contentType,
      "Content-Length": String(image.bytes.byteLength),
      "Content-Disposition": `inline; filename="${safeFileName}"`,
      "Cache-Control": CAT_IMAGE_CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
    },
  });
});
