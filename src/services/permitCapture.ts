import { compressLicenseImage, uploadDataUrl } from '@/services/mediaService';

export function isPdfPermitFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

async function previewPdfPermit(file: File): Promise<string> {
  const form = new FormData();
  form.set('file', file);
  const response = await fetch('/api/uploads/pdf-preview', { method: 'POST', credentials: 'include', body: form });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { statusMessage?: string } | null;
    throw new Error(payload?.statusMessage || 'The scrap permit PDF could not be converted to an image.');
  }
  const result = await response.json() as { previewDataUrl?: string };
  if (!result.previewDataUrl) throw new Error('The scrap permit PDF could not be converted to an image.');
  return result.previewDataUrl;
}

/** Compact a permit photo or PDF the same way license images are stored, without reading it as an ID. */
export async function capturePermitImage(file: File): Promise<string> {
  const source = isPdfPermitFile(file) ? await previewPdfPermit(file) : file;
  return compressLicenseImage(source);
}

export async function captureAndUploadPermit(file: File, fileName = `scrap-permit-${Date.now()}.jpg`): Promise<string> {
  const dataUrl = await capturePermitImage(file);
  return uploadDataUrl(dataUrl, fileName);
}
