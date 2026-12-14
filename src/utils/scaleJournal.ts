import type { ScaleWeightEvent } from '@/types/scrap';

export const MAX_SCALE_EVENTS = 500;
export const SCALE_EVENTS_KEY = 'mahaffeys_scale_events';
export const SCALE_JOURNAL_EPOCH_KEY = 'mahaffeys_scale_journal_epoch';

const DUPLICATE_WINDOW_MS = 2000;

function isEvent(value: unknown): value is ScaleWeightEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as ScaleWeightEvent;
  return typeof event.id === 'string' && typeof event.detectedAt === 'string' && (event.direction === 'ADDED' || event.direction === 'REMOVED');
}

/** Two browser tabs confirming the same settled reading. A later truck is kept. */
export function isDuplicateScaleEvent(existing: readonly ScaleWeightEvent[], event: ScaleWeightEvent): boolean {
  const at = Date.parse(event.detectedAt);
  return existing.some((prior) =>
    prior.scaleId === event.scaleId &&
    prior.direction === event.direction &&
    prior.deltaLbs === event.deltaLbs &&
    prior.grossAfterLbs === event.grossAfterLbs &&
    Math.abs(Date.parse(prior.detectedAt) - at) <= DUPLICATE_WINDOW_MS
  );
}

function preferPhoto(current: ScaleWeightEvent, incoming: ScaleWeightEvent): ScaleWeightEvent {
  if (current.evidencePhotoUrl && !incoming.evidencePhotoUrl) return { ...incoming, evidencePhotoUrl: current.evidencePhotoUrl, evidenceCapturedAt: current.evidenceCapturedAt };
  if (incoming.evidencePhotoUrl && !current.evidencePhotoUrl) return { ...current, evidencePhotoUrl: incoming.evidencePhotoUrl, evidenceCapturedAt: incoming.evidenceCapturedAt };
  return incoming.evidencePhotoUrl ? incoming : current;
}

/**
 * Union of journal rows from two workstations. Clearing uses an epoch:
 * rows at or before that time stay gone. The newest 500 rows are kept.
 */
export function journalEpoch(local: unknown, remote: unknown): string | null {
  const values = [local, remote].filter((value): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)));
  return values.sort().at(-1) ?? null;
}

export function mergeScaleEvents(localValue: unknown, remoteValue: unknown, epoch?: string | null): ScaleWeightEvent[] {
  const byId = new Map<string, ScaleWeightEvent>();
  for (const value of [...(Array.isArray(localValue) ? localValue : []), ...(Array.isArray(remoteValue) ? remoteValue : [])]) {
    if (!isEvent(value)) continue;
    if (epoch && value.detectedAt <= epoch) continue;
    const current = byId.get(value.id);
    byId.set(value.id, current ? preferPhoto(current, value) : value);
  }
  return [...byId.values()].sort((a, b) => b.detectedAt.localeCompare(a.detectedAt)).slice(0, MAX_SCALE_EVENTS);
}
