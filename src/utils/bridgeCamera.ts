/**
 * Live Alarm.com pictures come from the go2rtc bridge on the office network.
 * Their ids use this prefix so a snapshot never goes through the Alarm.com login.
 */
export const BRIDGE_CAMERA_PREFIX = "bridge-";

/** Same characters go2rtc stream ids already allow, so every live camera can be chosen. */
const BRIDGE_SRC = /^[\w .,'()-]{1,80}$/;

export interface BridgeStreamName {
  src?: string;
  name?: string;
}

export function bridgeCameraId(src: string): string {
  return `${BRIDGE_CAMERA_PREFIX}${src}`;
}

/** Stream id for a saved live-camera choice, or null when the id is not one of those cameras. */
export function bridgeCameraSrc(id: string): string | null {
  if (!id.startsWith(BRIDGE_CAMERA_PREFIX)) return null;
  const src = id.slice(BRIDGE_CAMERA_PREFIX.length);
  return BRIDGE_SRC.test(src) ? src : null;
}

/** One choice per live stream, using the same display name as the Cameras page. */
export function bridgeCameraChoices(streams: readonly BridgeStreamName[] | null | undefined): Array<{ id: string; name: string; isActive: true }> {
  const choices: Array<{ id: string; name: string; isActive: true }> = [];
  for (const stream of Array.isArray(streams) ? streams : []) {
    const src = typeof stream?.src === "string" ? stream.src.trim() : "";
    const name = typeof stream?.name === "string" ? stream.name.trim() : "";
    if (!src || !name || !bridgeCameraSrc(bridgeCameraId(src))) continue;
    const id = bridgeCameraId(src);
    if (choices.some((choice) => choice.id === id)) continue;
    choices.push({ id, name, isActive: true });
  }
  return choices;
}
