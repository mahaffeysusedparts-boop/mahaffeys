import { defineHandler } from 'nitro';
import { createError, getRequestHeaders, readBody, readMultipartFormData } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { extractLicenseFromBarcodeText, extractLicenseFromUpload, licenseScanLogSafe } from '../../../utils/licenseExtract';

function dataUrlToBytes(dataUrl: string) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw createError({ statusCode: 400, statusMessage: 'Provide a license photo or PDF.' });
  return { contentType: match[1], bytes: Buffer.from(match[2], 'base64') };
}

export default defineHandler(async (event) => {
  await requireUser(event);
  const contentType = String(getRequestHeaders(event)['content-type'] || '');
  try {
    if (contentType.includes('multipart/form-data')) {
      const parts = await readMultipartFormData(event);
      const file = parts?.find(part => (part.name === 'file' || part.name === 'image') && part.filename);
      const barcodeText = parts?.find(part => part.name === 'barcodeText')?.data.toString();
      if (barcodeText) return extractLicenseFromBarcodeText(barcodeText);
      if (!file?.data?.length) throw createError({ statusCode: 400, statusMessage: 'Provide a license photo, PDF, or barcode scan.' });
      const result = await extractLicenseFromUpload({ bytes: Buffer.from(file.data), fileName: file.filename, contentType: file.type });
      console.info('License scan processed', licenseScanLogSafe(result));
      return result;
    }

    const body = await readBody<{ imageDataUrl?: string; barcodeText?: string }>(event);
    if (body?.barcodeText) return extractLicenseFromBarcodeText(body.barcodeText);
    if (!body?.imageDataUrl) throw createError({ statusCode: 400, statusMessage: 'Provide a license photo, PDF, or barcode scan.' });
    const image = dataUrlToBytes(body.imageDataUrl);
    const result = await extractLicenseFromUpload({ bytes: image.bytes, contentType: image.contentType, fileName: 'license-scan' });
    console.info('License scan processed', licenseScanLogSafe(result));
    return result;
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error;
    console.info('License scan could not be read');
    throw createError({ statusCode: 422, statusMessage: 'The license could not be read. Enter the seller details manually.' });
  }
});
