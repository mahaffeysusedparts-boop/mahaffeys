import type { YardSettings } from '@/types/scrap';

/** Live truck-scale evidence camera. Receipts zoom only snapshots from this camera. */
export const H_SHED_SCALE_CAMERA_ID = 'bridge-h-shed';

/** Filename written when the scale snapshot endpoint saves an H-Shed frame. */
export const H_SHED_SCALE_UPLOAD_FILE_NAME = 'shed-bridge-h-shed.jpg';

const SAVED_UPLOAD = /^\/api\/uploads\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;

/**
 * Default receipt crop of the H-Shed frame.
 * The owner liked roughly x 0.38–0.68 and y 0.18–0.46; this box keeps that zoom
 * and leaves margin so a truck and trailer on the deck stay in frame.
 */
export const DEFAULT_SCALE_RECEIPT_CROP: ScaleReceiptCrop = {
  x: 0.33,
  y: 0.13,
  width: 0.40,
  height: 0.38,
};

export interface ScaleReceiptCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScaleReceiptCropPixels {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

const MIN_CROP_SIZE = 0.08;

function finiteUnit(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Keep a crop inside the frame. Invalid or missing values fall back to the default. */
export function normalizeScaleReceiptCrop(value: unknown): ScaleReceiptCrop {
  if (!value || typeof value !== 'object') return { ...DEFAULT_SCALE_RECEIPT_CROP };
  const raw = value as Partial<ScaleReceiptCrop>;
  const x = finiteUnit(raw.x);
  const y = finiteUnit(raw.y);
  const width = finiteUnit(raw.width);
  const height = finiteUnit(raw.height);
  if (x == null || y == null || width == null || height == null) return { ...DEFAULT_SCALE_RECEIPT_CROP };
  const next = {
    x: Math.min(1 - MIN_CROP_SIZE, Math.max(0, x)),
    y: Math.min(1 - MIN_CROP_SIZE, Math.max(0, y)),
    width: Math.min(1, Math.max(MIN_CROP_SIZE, width)),
    height: Math.min(1, Math.max(MIN_CROP_SIZE, height)),
  };
  if (next.x + next.width > 1) next.width = 1 - next.x;
  if (next.y + next.height > 1) next.height = 1 - next.y;
  if (next.width < MIN_CROP_SIZE || next.height < MIN_CROP_SIZE) return { ...DEFAULT_SCALE_RECEIPT_CROP };
  return {
    x: Math.round(next.x * 10000) / 10000,
    y: Math.round(next.y * 10000) / 10000,
    width: Math.round(next.width * 10000) / 10000,
    height: Math.round(next.height * 10000) / 10000,
  };
}

export function scaleReceiptCropFromSettings(settings?: Pick<YardSettings, 'scaleReceiptCrop'> | null): ScaleReceiptCrop {
  return normalizeScaleReceiptCrop(settings?.scaleReceiptCrop);
}

export function serializeScaleReceiptCrop(crop: ScaleReceiptCrop): string {
  const normalized = normalizeScaleReceiptCrop(crop);
  return [normalized.x, normalized.y, normalized.width, normalized.height].map((part) => part.toFixed(4)).join(',');
}

export function parseScaleReceiptCrop(value: string | null | undefined): ScaleReceiptCrop | null {
  if (!value) return null;
  const parts = value.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  return normalizeScaleReceiptCrop({ x: parts[0], y: parts[1], width: parts[2], height: parts[3] });
}

export function isSavedUploadUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const path = url.startsWith('http://') || url.startsWith('https://') ? new URL(url).pathname : url.split('?')[0];
    return SAVED_UPLOAD.test(path);
  } catch {
    return false;
  }
}

export function isHShedScaleUploadName(fileName: string | null | undefined): boolean {
  const name = fileName?.trim().toLowerCase() ?? '';
  return name === H_SHED_SCALE_UPLOAD_FILE_NAME || name === 'shed-bridge-h-shed.jpeg';
}

export function uploadFileNameFromHeaders(headers: Headers): string | null {
  const named = headers.get('X-Upload-Filename')?.trim();
  if (named) return named;
  const disposition = headers.get('Content-Disposition') ?? '';
  const utf = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf?.[1]) {
    try { return decodeURIComponent(utf[1].trim()); } catch { return utf[1].trim(); }
  }
  const quoted = disposition.match(/filename="([^"]+)"/i);
  if (quoted?.[1]) return quoted[1];
  const plain = disposition.match(/filename=([^;]+)/i);
  return plain?.[1]?.trim() || null;
}

/** Vehicle and cargo slots are the scale evidence photos printed on receipts. */
export function isScaleReceiptPhotoLabel(label: string | null | undefined): boolean {
  const value = label?.trim().toUpperCase() ?? '';
  return value === 'VEHICLE' || value === 'CARGO LOAD';
}

export function shouldZoomScaleReceiptPhoto(label: string | null | undefined, fileName: string | null | undefined): boolean {
  return isScaleReceiptPhotoLabel(label) && isHShedScaleUploadName(fileName);
}

export function scaleReceiptCropPixels(
  crop: ScaleReceiptCrop,
  imageWidth: number,
  imageHeight: number,
): ScaleReceiptCropPixels {
  const normalized = normalizeScaleReceiptCrop(crop);
  const width = Math.max(1, Math.round(imageWidth));
  const height = Math.max(1, Math.round(imageHeight));
  const sx = Math.min(width - 1, Math.max(0, Math.round(normalized.x * width)));
  const sy = Math.min(height - 1, Math.max(0, Math.round(normalized.y * height)));
  const sw = Math.min(width - sx, Math.max(1, Math.round(normalized.width * width)));
  const sh = Math.min(height - sy, Math.max(1, Math.round(normalized.height * height)));
  return { sx, sy, sw, sh };
}

export function scaleReceiptCropCacheKey(source: string, crop: ScaleReceiptCrop | null): string {
  return crop ? `${source}#${serializeScaleReceiptCrop(crop)}` : source;
}
