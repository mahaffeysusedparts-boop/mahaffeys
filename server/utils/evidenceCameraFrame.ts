import { bridgeCameraSrc } from "../../src/utils/bridgeCamera";
import { getAdcSnapshotCached } from "./alarmComClient";
import { acquireCameraSnapshot } from "./cameraSnapshots";
import { acquireGo2rtcFrame } from "./go2rtcSnapshot";

export interface EvidenceFrame {
  bytes: Buffer;
  contentType: string;
  capturedAt: string;
}

const ADC_MAX_BYTES = 10 * 1024 * 1024;

/** The sentence shown when a weight is saved but the picture is not. */
export function cameraFailureReason(cameraName: string, error: unknown): string {
  const name = cameraName.trim() || "scale";
  const detail = error instanceof Error ? error.message.replace(/\s+/g, " ").trim() : "";
  const clean = detail.slice(0, 280);
  if (!clean) return `The ${name} camera could not be reached.`;
  if (clean.toLowerCase().includes(name.toLowerCase())) return /[.!?]$/.test(clean) ? clean : `${clean}.`;
  const sentence = /[.!?]$/.test(clean) ? clean : `${clean}.`;
  return `The ${name} camera did not take a picture. ${sentence}`.slice(0, 300);
}

/**
 * One frame for a scale evidence camera.
 * Live bridge cameras are read from go2rtc. Synced Alarm.com cameras still use the login.
 */
export async function captureEvidenceCameraFrame(
  camera: { id: string; name: string },
  requestSignal?: AbortSignal,
  timeoutMs = 15_000,
): Promise<EvidenceFrame> {
  if (camera.id.startsWith("bridge-")) {
    const src = bridgeCameraSrc(camera.id);
    if (!src) throw new Error(`The ${camera.name} camera is not a live Alarm.com camera.`);
    return acquireGo2rtcFrame(src, requestSignal, timeoutMs);
  }
  if (camera.id.startsWith("adc-")) {
    const deviceId = camera.id.slice(4);
    if (!/^[\w-]{1,64}$/.test(deviceId)) throw new Error(`The ${camera.name} camera is not a valid Alarm.com camera.`);
    const frame = await getAdcSnapshotCached(deviceId);
    if (frame.body.byteLength > ADC_MAX_BYTES) throw new Error(`The ${camera.name} frame was too large to store.`);
    return {
      bytes: Buffer.from(frame.body),
      contentType: frame.contentType.startsWith("image/") ? frame.contentType : "image/jpeg",
      capturedAt: new Date(frame.capturedAt).toISOString(),
    };
  }
  const frame = await acquireCameraSnapshot(camera.id, requestSignal, timeoutMs);
  return { bytes: frame.bytes, contentType: frame.contentType, capturedAt: frame.capturedAt };
}
