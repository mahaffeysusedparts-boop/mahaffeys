import { z } from 'zod';
import { createError } from 'nitro/h3';
import type { PoolClient } from 'pg';
import type { ScaleConfig } from '../../src/types/scrap';
import { bridgeCameraChoices, type BridgeStreamName } from '../../src/utils/bridgeCamera';

export const evidenceMappingSchema = z.object({
  load: z.string().trim().min(1).max(120).optional(),
  vehicle: z.string().trim().min(1).max(120).optional(),
  plate: z.string().trim().min(1).max(120).optional(),
}).strict();

export interface EvidenceCameraChoice {
  id: string;
  name: string;
  isActive: boolean;
}

/** Saved yard cameras, synced Alarm.com cameras, and the live bridge streams. */
export function evidenceCameraChoices(
  local: Array<{id?: string; name?: string; isActive?: boolean; provider?: string}>,
  adc: Array<{deviceId: string; name: string; isActive: boolean}>,
  bridge: readonly BridgeStreamName[] = [],
): EvidenceCameraChoice[] {
  const choices: EvidenceCameraChoice[] = [];
  const saved = Array.isArray(local) ? local : [];
  const cloud = Array.isArray(adc) ? adc : [];
  for (const camera of saved) {
    if (!camera || camera.isActive !== true || camera.provider === 'ALARM_COM') continue;
    if (typeof camera.id !== 'string' || !camera.id.trim()) continue;
    choices.push({id: camera.id, name: typeof camera.name === 'string' && camera.name.trim() ? camera.name.trim() : camera.id, isActive: true});
  }
  for (const camera of cloud) {
    if (!camera || camera.isActive !== true || typeof camera.deviceId !== 'string' || !/^[\w-]{1,64}$/.test(camera.deviceId)) continue;
    const id = `adc-${camera.deviceId}`;
    if (choices.some(choice => choice.id === id)) continue;
    choices.push({id, name: camera.name, isActive: true});
  }
  for (const camera of bridgeCameraChoices(bridge)) {
    if (choices.some(choice => choice.id === camera.id)) continue;
    choices.push(camera);
  }
  return choices;
}

export function validateEvidenceMappings(value: unknown, cameras: Array<{id: string; isActive?: boolean}>) {
  const parsed = evidenceMappingSchema.safeParse(value);
  if (!parsed.success) throw createError({statusCode:400,statusMessage:'Invalid scale evidence camera mappings'});
  if (Object.values(parsed.data).some(id => !cameras.some(camera => camera.id === id && camera.isActive === true))) {
    throw createError({statusCode:400,statusMessage:'Select a saved camera or a live Alarm.com camera'});
  }
  return parsed.data;
}

// Whole-settings synchronization must not replace a newer narrow mapping edit.
export async function preserveEvidenceMappings(client: PoolClient, incoming: unknown) {
  if (!incoming || typeof incoming !== 'object') return incoming;
  const settings = incoming as {scales?: ScaleConfig[]};
  if (!Array.isArray(settings.scales)) return incoming;
  const stored = (await client.query("SELECT value FROM app_state WHERE key='mahaffeys_settings'")).rows[0]?.value as {scales?: ScaleConfig[]} | undefined;
  return {...settings,scales:settings.scales.map(scale => {
    const next = {...scale};
    delete next.evidenceCameras;
    const previous = stored?.scales?.find(row => row.id === scale.id);
    return previous?.evidenceCameras ? {...next,evidenceCameras:previous.evidenceCameras} : next;
  })};
}
