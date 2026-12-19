import { apiRequest } from './apiClient';
import { analyzeDriverLicenseImage } from './aiVisionService';
import { aamvaToLicenseReadResult, looksLikeAamvaBarcode, parseAamvaPdf417 } from '@/utils/aamvaPdf417';
import { decodePdf417FromImageSource } from '@/utils/pdf417Decode';
import type { LicenseReadResult } from '@/utils/licenseOcr';

export interface LicenseScanResult extends LicenseReadResult {
  source: 'barcode' | 'ocr' | 'vision-worker' | 'vision-api';
  previewDataUrl?: string;
}

function unreadable(): LicenseScanResult {
  return {
    fullName: '', idNumber: '', idState: '', idType: 'Driver License', address: '',
    confidence: 0, extractedRawText: '', fieldsExtractedCount: 0, status: 'UNREADABLE',
    missingFields: ['Full name', 'ID number', 'Issuing state', 'Address'], source: 'ocr',
  };
}

export function parseLicenseBarcodeText(raw: string): LicenseScanResult | null {
  const parsed = parseAamvaPdf417(raw);
  return parsed ? { ...aamvaToLicenseReadResult(parsed), source: 'barcode' } : null;
}

async function scanOnServer(payload: { imageDataUrl?: string; file?: File; barcodeText?: string }): Promise<LicenseScanResult | null> {
  try {
    if (payload.file) {
      const form = new FormData();
      form.set('file', payload.file);
      const response = await fetch('/api/vision/license', { method: 'POST', credentials: 'include', body: form });
      if (!response.ok) return null;
      return usableScan(await response.json() as LicenseScanResult);
    }
    return usableScan(await apiRequest<LicenseScanResult>('/api/vision/license', {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl: payload.imageDataUrl, barcodeText: payload.barcodeText }),
    }));
  } catch {
    return null;
  }
}

function usableScan(result: LicenseScanResult | null | undefined): LicenseScanResult | null {
  if (!result || !result.status || typeof result.fieldsExtractedCount !== 'number') return null;
  return result;
}

function better(current: LicenseScanResult | null, next: LicenseScanResult | null): LicenseScanResult | null {
  if (!next) return current;
  if (!current) return next;
  if (next.source === 'barcode' && next.fieldsExtractedCount >= current.fieldsExtractedCount) return next;
  if (next.fieldsExtractedCount > current.fieldsExtractedCount) return next;
  if (next.fieldsExtractedCount === current.fieldsExtractedCount && next.confidence > current.confidence) return next;
  return current;
}

export async function scanLicenseBarcodeText(raw: string): Promise<LicenseScanResult | null> {
  const local = parseLicenseBarcodeText(raw);
  if (local) return local;
  if (!looksLikeAamvaBarcode(raw) && raw.trim().length < 20) return null;
  return scanOnServer({ barcodeText: raw });
}

export async function scanLicenseImage(imageDataUrl: string): Promise<LicenseScanResult> {
  let best: LicenseScanResult | null = null;
  try {
    const barcode = await decodePdf417FromImageSource(imageDataUrl);
    if (barcode) best = parseLicenseBarcodeText(barcode);
  } catch { /* keep going with OCR */ }

  if (best?.status === 'READ') return best;

  try {
    const ocr = await analyzeDriverLicenseImage(imageDataUrl);
    best = better(best, { ...ocr, source: 'ocr' });
  } catch { /* server fallback below */ }

  if (best?.status === 'READ') return best;

  const remote = await scanOnServer({ imageDataUrl });
  best = better(best, remote);
  return best ?? unreadable();
}

export async function scanLicenseFile(file: File): Promise<LicenseScanResult> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (isPdf) {
    const remote = await scanOnServer({ file });
    return remote ?? unreadable();
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read the selected ID file'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
  const local = await scanLicenseImage(dataUrl);
  if (local.status === 'READ') return { ...local, previewDataUrl: dataUrl };
  const remote = await scanOnServer({ file });
  return { ...(better(local, remote) ?? unreadable()), previewDataUrl: remote?.previewDataUrl || dataUrl };
}

export function isPdfLicenseFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}
