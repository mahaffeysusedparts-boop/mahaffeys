import { defineHandler } from "nitro";
import { createError, readMultipartFormData } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { previewPdfUpload } from "../../../utils/pdfPreview";

export default defineHandler(async (event) => {
  await requireUser(event);
  const parts = await readMultipartFormData(event);
  const upload = parts?.find((part) => part.name === "file" && part.filename);
  if (!upload?.data?.length || !upload.filename) {
    throw createError({ statusCode: 400, statusMessage: "Choose a PDF to upload" });
  }
  return previewPdfUpload({
    bytes: Buffer.from(upload.data),
    fileName: upload.filename,
    contentType: upload.type,
  });
});
