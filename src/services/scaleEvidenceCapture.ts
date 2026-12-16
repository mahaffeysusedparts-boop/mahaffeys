import { SHED_PHOTO_WAIT_MS } from '@/utils/shedPhoto';
import { apiRequest } from './apiClient';

export interface ShedPhoto {
  url?: string;
  capturedAt?: string;
  missed?: boolean;
  reason?: string;
}

function failureReason(error: unknown): string {
  if (!(error instanceof Error)) return "The scale camera did not take a picture.";
  const message = error.message.replace(/\s+/g, " ").trim();
  if (error.name === "TimeoutError" || error.name === "AbortError" || /^(the operation was aborted|this operation was aborted)/i.test(message)) {
    return "The camera did not answer in time.";
  }
  return message ? message.slice(0, 300) : "The scale camera did not take a picture.";
}

/** Ask the scale's load camera for a frame. A miss or a timeout returns the reason and no photo. */
export async function captureShedPhoto(scaleId: string | null): Promise<ShedPhoto> {
  try {
    const result = await apiRequest<{ attached: boolean; url?: string; capturedAt?: string; reason?: string }>('/api/scale/evidence-snapshot', {
      method: 'POST',
      body: JSON.stringify({ scaleId }),
      signal: AbortSignal.timeout(SHED_PHOTO_WAIT_MS),
    });
    if (result.attached && result.url) return { url: result.url, capturedAt: result.capturedAt };
    return { missed: true, reason: result.reason?.trim() || "The scale camera did not take a picture." };
  } catch (error) {
    return { missed: true, reason: failureReason(error) };
  }
}
