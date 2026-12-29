import { storageService } from '@/services/storageService';
import {
  isSavedUploadUrl,
  scaleReceiptCropCacheKey,
  scaleReceiptCropFromSettings,
  scaleReceiptCropPixels,
  shouldZoomScaleReceiptPhoto,
  uploadFileNameFromHeaders,
  type ScaleReceiptCrop,
} from '@/utils/scaleReceiptCrop';

const PRINT_CROP_QUALITY = 0.82;
const croppedPreviewUrls = new Map<string, Promise<string | null>>();

export function currentScaleReceiptCrop(): ScaleReceiptCrop {
  return scaleReceiptCropFromSettings(storageService.getSettings());
}

async function loadImage(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
}

/** Draw only the scale-deck crop. The stored upload is unchanged. */
export async function cropScaleReceiptImage(
  source: CanvasImageSource & { width?: number; height?: number },
  crop: ScaleReceiptCrop,
  outputMaxDimension: number,
  quality: number,
  sourceWidth: number,
  sourceHeight: number,
): Promise<string> {
  const pixels = scaleReceiptCropPixels(crop, sourceWidth, sourceHeight);
  const scale = Math.min(1, outputMaxDimension / Math.max(pixels.sw, pixels.sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(pixels.sw * scale));
  canvas.height = Math.max(1, Math.round(pixels.sh * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Photo preparation is unavailable');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, pixels.sx, pixels.sy, pixels.sw, pixels.sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export async function fetchUploadForReceipt(source: string): Promise<{ blob: Blob; fileName: string | null }> {
  const url = new URL(source, window.location.href);
  const response = await fetch(url.href, {
    credentials: url.origin === window.location.origin ? 'include' : 'omit',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('Photo download failed');
  return { blob: await response.blob(), fileName: uploadFileNameFromHeaders(response.headers) };
}

/**
 * Zoom a receipt preview photo when it is an H-Shed scale snapshot.
 * Returns null when the original full photo should stay on screen.
 */
export async function croppedScaleReceiptPreviewUrl(source: string, label: string): Promise<string | null> {
  if (!isSavedUploadUrl(source)) return null;
  const crop = currentScaleReceiptCrop();
  const key = scaleReceiptCropCacheKey(`${source}|${label}`, crop);
  const cached = croppedPreviewUrls.get(key);
  if (cached) return cached;
  const pending = (async () => {
    const { blob, fileName } = await fetchUploadForReceipt(source);
    if (!shouldZoomScaleReceiptPhoto(label, fileName)) return null;
    const objectUrl = URL.createObjectURL(blob);
    try {
      const image = await loadImage(objectUrl);
      return cropScaleReceiptImage(image, crop, 720, PRINT_CROP_QUALITY, image.naturalWidth, image.naturalHeight);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  })().catch(() => null);
  croppedPreviewUrls.set(key, pending);
  return pending;
}
