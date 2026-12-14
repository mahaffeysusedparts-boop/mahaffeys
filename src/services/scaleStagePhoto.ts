import type { ScaleConfig } from '@/types/scrap';
import { uploadDataUrl } from './mediaService';

/**
 * A normal one-shot weigh does not attach a scale photo. When the scale has an
 * evidence camera, each split-weigh part gets its own snapshot. A missing or
 * failed camera never blocks the weight.
 */
export async function captureScaleStagePhoto(scale: ScaleConfig | null): Promise<string | undefined> {
  const cameraId = scale?.evidenceCameras?.load || scale?.evidenceCameras?.vehicle;
  if (!cameraId) return undefined;
  try {
    const response = await fetch(`/api/cameras/${encodeURIComponent(cameraId)}/snapshot?t=${Date.now()}`, {
      credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) return undefined;
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read the scale photo'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    });
    return await uploadDataUrl(dataUrl, `scale-part-${Date.now()}.jpg`);
  } catch {
    return undefined;
  }
}
