import { apiRequest } from './apiClient';

export interface ShedPhoto {
  url?: string;
  capturedAt?: string;
}

/** Ask the shed camera for a frame. A miss or a timeout returns no photo. */
export async function captureShedPhoto(scaleId: string | null): Promise<ShedPhoto> {
  try {
    const result = await Promise.race([
      apiRequest<{ attached: boolean; url?: string; capturedAt?: string }>('/api/scale/evidence-snapshot', {
        method: 'POST',
        body: JSON.stringify({ scaleId }),
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
    ]);
    return result.attached && result.url ? { url: result.url, capturedAt: result.capturedAt } : {};
  } catch {
    return {};
  }
}
