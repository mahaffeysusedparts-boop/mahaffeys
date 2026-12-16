import type { ComplianceCaptures } from "../types/scrap";
import { bridgeCameraChoices, type BridgeStreamName } from "./bridgeCamera";

/** Local snapshot budget. RTSP and HTTP cameras can sit quiet before the first frame. */
export const SHED_SNAPSHOT_TIMEOUT_MS = 25_000;

/** Desk wait. Longer than the snapshot budget so a slow frame can still be saved with the weight. */
export const SHED_PHOTO_WAIT_MS = 30_000;

/** Used only when the server did not say why the picture was missed. */
export const SHED_PHOTO_MISS_NOTE = "Weight saved. The scale camera did not take a picture.";

/** Desk note. The weight is already saved; the second sentence is the camera's real reason. */
export function shedPhotoMissNote(reason?: string | null): string {
  const detail = reason?.replace(/\s+/g, " ").trim() ?? "";
  if (!detail) return SHED_PHOTO_MISS_NOTE;
  if (/^weight saved\b/i.test(detail)) return /[.!?]$/.test(detail) ? detail : `${detail}.`;
  const sentence = /[.!?]$/.test(detail) ? detail : `${detail}.`;
  return `Weight saved. ${sentence}`;
}

const SAVED_UPLOAD = /^\/api\/uploads\/[0-9a-fA-F-]{36}$/;

export interface ShedCameraChoice {
  id: string;
  name: string;
  isActive?: boolean;
}

/**
 * Saved yard cameras, synced Alarm.com cameras, and live bridge streams.
 * Alarm.com rows that were copied into the local list are skipped so they are not offered twice.
 */
export function shedCameraChoices(
  local: readonly { id?: string; name?: string; isActive?: boolean; provider?: string }[],
  adc: readonly { deviceId?: string; name?: string; isActive?: boolean }[],
  bridge: readonly BridgeStreamName[] = [],
): ShedCameraChoice[] {
  const choices: ShedCameraChoice[] = [];
  for (const camera of Array.isArray(local) ? local : []) {
    if (!camera || camera.provider === "ALARM_COM") continue;
    if (typeof camera.id !== "string" || !camera.id.trim() || typeof camera.name !== "string") continue;
    choices.push({ id: camera.id.trim(), name: camera.name, isActive: camera.isActive });
  }
  for (const camera of Array.isArray(adc) ? adc : []) {
    const deviceId = typeof camera?.deviceId === "string" ? camera.deviceId : "";
    if (!/^[\w-]{1,64}$/.test(deviceId) || typeof camera?.name !== "string") continue;
    choices.push({ id: `adc-${deviceId}`, name: camera.name, isActive: camera.isActive });
  }
  for (const camera of bridgeCameraChoices(bridge)) {
    if (choices.some((choice) => choice.id === camera.id)) continue;
    choices.push(camera);
  }
  return choices;
}

/**
 * The camera whose saved name is SHED, ignoring capitalization.
 * A scale mapping such as Scale Overview is not a substitute.
 * A yard camera wins when a synced or live camera has the same name.
 */
export function pickShedCamera(cameras: readonly ShedCameraChoice[]): ShedCameraChoice | null {
  const named = cameras.filter((camera) => camera.isActive !== false && camera.id.trim() && camera.name.trim().toLowerCase() === "shed");
  return named.find((camera) => !camera.id.startsWith("adc-") && !camera.id.startsWith("bridge-")) ?? named[0] ?? null;
}

export interface WeightPhotoResolution {
  camera: ShedCameraChoice | null;
  reason: string | null;
}

/**
 * The picture saved with a weight comes from the scale's Load camera.
 * When Load is empty, a camera whose whole name is SHED is still used.
 * A selected camera that is gone is not replaced with a different one.
 */
export function resolveWeightPhotoCamera(
  scales: readonly { id?: string; evidenceCameras?: { load?: string | null } }[] | null | undefined,
  cameras: readonly ShedCameraChoice[],
  scaleId: string | null | undefined,
): WeightPhotoResolution {
  const id = typeof scaleId === "string" ? scaleId.trim() : "";
  if (id) {
    const scale = (Array.isArray(scales) ? scales : []).find((item) => item?.id === id);
    if (!scale) return { camera: null, reason: "That scale is no longer configured." };
    const selected = typeof scale.evidenceCameras?.load === "string" ? scale.evidenceCameras.load.trim() : "";
    if (selected) {
      const camera = cameras.find((item) => item.id === selected && item.isActive !== false);
      return camera
        ? { camera, reason: null }
        : { camera: null, reason: "The selected load camera is no longer available." };
    }
  }
  const fallback = pickShedCamera(cameras);
  if (fallback) return { camera: fallback, reason: null };
  return { camera: null, reason: "No load camera is selected for this scale." };
}

/** IN (loaded truck) is the load picture. OUT (empty truck) is the seller's vehicle. */
export function applyShedPhotoToTicket<T extends { complianceCaptures?: ComplianceCaptures }>(
  ticket: T,
  captureType: string,
  photoUrl?: string,
): T {
  const field = captureType === "SCALE_IN" ? "loadPhotoUrl" : captureType === "SCALE_OUT" ? "vehiclePhotoUrl" : null;
  if (!field || !photoUrl || !SAVED_UPLOAD.test(photoUrl)) return ticket;
  return { ...ticket, complianceCaptures: { ...ticket.complianceCaptures, [field]: photoUrl } };
}
