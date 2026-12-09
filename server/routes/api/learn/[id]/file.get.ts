import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { getLearnFile } from "../../../../utils/learnResources";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default defineHandler(async (event) => {
  await requireUser(event);
  const id = getRouterParam(event, "id");
  if (!id || !UUID_PATTERN.test(id)) throw createError({ statusCode: 400, statusMessage: "Invalid resource." });
  const file = await getLearnFile(id);
  if (!file?.content) throw createError({ statusCode: 404, statusMessage: "That file is no longer on Learn." });
  const bytes = fileBytes(file.content);
  const safeName = file.file_name.replace(/["\\\r\n]/g, "_");
  return new Response(bytes, {
    headers: {
      "Content-Type": file.content_type || "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

function fileBytes(content: Buffer | Uint8Array | string) {
  if (typeof content === "string") {
    const hex = content.startsWith("\\x") ? content.slice(2) : content;
    if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) return Uint8Array.from(Buffer.from(hex, "hex"));
    return Uint8Array.from(Buffer.from(content));
  }
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}
