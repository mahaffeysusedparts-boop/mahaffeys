import { SHED_PHOTO_WAIT_MS } from '@/utils/shedPhoto';
import { apiRequest } from './apiClient';

export interface ShedPhoto {
  url?: string;
  capturedAt?: string;
  missed?: boolean;
}

/** Ask the camera named SHED for a frame. A miss or a timeout returns no photo. */
export async function captureShedPhoto(scaleId: string | null): Promise<ShedPhoto> {
  try {
    const result = await apiRequest<{ attached: boolean; url?: string; capturedAt?: string }>('/api/scale/evidence-snapshot', {
      method: 'POST',
      body: JSON.stringify({ scaleId }),
      signal: AbortSignal.timeout(SHED_PHOTO_WAIT_MS),
    });
    return result.attached && result.url ? { url: result.url, capturedAt: result.capturedAt } : { missed: true };
  } catch {
    return { missed: true };
  }
}
