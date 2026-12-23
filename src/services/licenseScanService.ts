import { apiRequest } from './apiClient';
import { analyzeDriverLicenseImage } from './aiVisionService';
import { compressLicenseImage } from './mediaService';
import { aamvaToLicenseReadResult, looksLikeAamvaBarcode, parseAamvaPdf417 } from '@/utils/aamvaPdf417';
import { decodePdf417FromImageSource } from '@/utils/pdf417Decode';
import { hasUsableLicenseFields, type LicenseReadResult } from '@/utils/licenseOcr';

export const LICENSE_SCAN_TIMEOUT_MS = 20_000;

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
  const timeout = AbortSignal.timeout(LICENSE_SCAN_TIMEOUT_MS);
  try {
    if (payload.file) {
      const form = new FormData();
      form.set('file', payload.file);
      const response = await fetch('/api/vision/license', { method: 'POST', credentials: 'include', body: form, signal: timeout });
      if (!response.ok) return null;
      return usableScan(await response.json() as LicenseScanResult);
    }
    return usableScan(await apiRequest<LicenseScanResult>('/api/vision/license', {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl: payload.imageDataUrl, barcodeText: payload.barcodeText }),
      signal: timeout,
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

async function compactLicenseSource(imageDataUrl: string): Promise<string> {
  try {
    return await compressLicenseImage(imageDataUrl);
  } catch {
    return imageDataUrl;
  }
}

export async function scanLicenseBarcodeText(raw: string): Promise<LicenseScanResult | null> {
  const local = parseLicenseBarcodeText(raw);
  if (local) return local;
  if (!looksLikeAamvaBarcode(raw) && raw.trim().length < 20) return null;
  return scanOnServer({ barcodeText: raw });
}

export async function scanLicenseImage(imageDataUrl: string): Promise<LicenseScanResult> {
  const compact = await compactLicenseSource(imageDataUrl);
  let best: LicenseScanResult | null = null;
  try {
    const barcode = await decodePdf417FromImageSource(compact);
    if (barcode) best = parseLicenseBarcodeText(barcode);
  } catch { /* front photos usually have no barcode */ }

  if (best?.status === 'READ' || hasUsableLicenseFields(best)) return best!;

  const remote = await scanOnServer({ imageDataUrl: compact });
  best = better(best, remote);
  if (best?.status === 'READ' || hasUsableLicenseFields(best)) return best!;

  try {
    const ocr = await analyzeDriverLicenseImage(compact);
    best = better(best, { ...ocr, source: 'ocr' });
  } catch { /* offline fallback exhausted */ }

  return best ?? unreadable();
}

export async function scanLicenseFile(file: File): Promise<LicenseScanResult> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (isPdf) {
    const remote = await scanOnServer({ file });
    return remote ?? unreadable();
  }
  const dataUrl = await compactLicenseSource(await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read the selected ID file'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  }));
  const local = await scanLicenseImage(dataUrl);
  return { ...local, previewDataUrl: dataUrl };
}

export function isPdfLicenseFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}
