import { createError } from "nitro/h3";

const MAX_PREVIEW_BYTES = 10 * 1024 * 1024;

function looksLikePdf(bytes: Buffer, fileName = "", contentType = "") {
  const name = fileName.toLowerCase();
  const type = contentType.toLowerCase();
  return bytes.subarray(0, 5).toString() === "%PDF-" || name.endsWith(".pdf") || type.includes("pdf");
}

async function renderPdfFirstPage(bytes: Buffer): Promise<Buffer> {
  const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes), { isEvalSupported: false, disableFontFace: true });
  try {
    if (pdf.numPages < 1) throw createError({ statusCode: 400, statusMessage: "The PDF did not contain a page to save." });
    const image = await renderPageAsImage(pdf, 1, { canvasImport: () => import("@napi-rs/canvas"), scale: 2 });
    return Buffer.from(image);
  } finally {
    await pdf.cleanup();
  }
}

/** Convert a staff-uploaded PDF into a JPEG-ready PNG preview, matching license PDF handling. */
export async function previewPdfUpload(input: { bytes: Buffer; fileName?: string; contentType?: string }) {
  if (!input.bytes.length) throw createError({ statusCode: 400, statusMessage: "Choose a PDF to upload" });
  if (input.bytes.length > MAX_PREVIEW_BYTES) throw createError({ statusCode: 413, statusMessage: "PDFs must be 10 MB or smaller" });
  if (!looksLikePdf(input.bytes, input.fileName, input.contentType)) {
    throw createError({ statusCode: 415, statusMessage: "Upload a PDF of the scrap permit" });
  }
  const image = await renderPdfFirstPage(input.bytes);
  return {
    previewDataUrl: `data:image/png;base64,${image.toString("base64")}`,
    contentType: "image/png",
  };
}
