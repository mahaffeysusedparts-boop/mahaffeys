export interface ShedCameraChoice {
  deviceId: string;
  name: string;
  isActive?: boolean;
}

export interface ShedScaleChoice {
  id: string;
  evidenceCameras?: { load?: string };
}

/** Prefer the scale's saved load camera, then an Alarm.com camera whose name is the shed. */
export function pickShedDeviceId(scales: readonly ShedScaleChoice[], cameras: readonly ShedCameraChoice[], scaleId?: string | null): string | null {
  const scale = scales.find((item) => item.id === scaleId);
  const mapped = scale?.evidenceCameras?.load;
  if (mapped?.startsWith("adc-")) {
    const deviceId = mapped.slice(4);
    if (/^[\w-]{1,64}$/.test(deviceId)) return deviceId;
  }
  const active = cameras.filter((camera) => camera.isActive !== false && /^[\w-]{1,64}$/.test(camera.deviceId));
  const named = active.find((camera) => camera.name.trim().toLowerCase() === "shed")
    ?? active.find((camera) => /\bshed\b/i.test(camera.name));
  return named?.deviceId ?? null;
}
