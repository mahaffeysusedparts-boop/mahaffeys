import { acquireGo2rtcFrame, type Go2rtcFrame } from './go2rtcSnapshot';
import { isOfficeTvCameraSrc, type OfficeTvCameraSrc } from '../../src/utils/officeTvCameras';

const CACHE_MS = 3000;
const cache = new Map<string, { frame: Go2rtcFrame; storedAt: number }>();

/** One cached JPEG for a TV camera. Only the office display streams are allowed. */
export async function readOfficeTvCameraFrame(src: string): Promise<Go2rtcFrame> {
  if (!isOfficeTvCameraSrc(src)) throw new Error('That camera is not on the office TV.');
  const cached = cache.get(src);
  if (cached && Date.now() - cached.storedAt < CACHE_MS) return cached.frame;
  const frame = await acquireGo2rtcFrame(src as OfficeTvCameraSrc, undefined, 8000);
  cache.set(src, { frame, storedAt: Date.now() });
  return frame;
}
