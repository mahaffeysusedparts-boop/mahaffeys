import type { ComplianceCaptures } from "../types/scrap";

/** Local snapshot budget. RTSP and HTTP cameras can sit quiet before the first frame. */
export const SHED_SNAPSHOT_TIMEOUT_MS = 25_000;

/** Desk wait. Longer than the snapshot budget so a slow frame can still be saved with the weight. */
export const SHED_PHOTO_WAIT_MS = 30_000;

export const SHED_PHOTO_MISS_NOTE = "Weight saved. The SHED camera did not take a picture.";

const SAVED_UPLOAD = /^\/api\/uploads\/[0-9a-fA-F-]{36}$/;

export interface ShedCameraChoice {
  id: string;
  name: string;
  isActive?: boolean;
}

/**
 * Saved yard cameras plus synced Alarm.com cameras.
 * Alarm.com rows that were copied into the local list are skipped so they are not offered twice.
 */
export function shedCameraChoices(
  local: readonly { id?: string; name?: string; isActive?: boolean; provider?: string }[],
  adc: readonly { deviceId?: string; name?: string; isActive?: boolean }[],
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
  return choices;
}

/**
 * The camera whose saved name is SHED, ignoring capitalization.
 * A scale mapping such as Scale Overview is not a substitute.
 * A yard camera wins when an Alarm.com camera has the same name.
 */
export function pickShedCamera(cameras: readonly ShedCameraChoice[]): ShedCameraChoice | null {
  const named = cameras.filter((camera) => camera.isActive !== false && camera.id.trim() && camera.name.trim().toLowerCase() === "shed");
  return named.find((camera) => !camera.id.startsWith("adc-")) ?? named[0] ?? null;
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
