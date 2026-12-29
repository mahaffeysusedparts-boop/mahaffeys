export const SCALE_ZEROS_STATE_KEY = 'mahaffeys_scale_zeros';

export interface ScaleZeroRecord {
  scaleId: string;
  offsetLbs: number;
  setBy: string;
  setById: string;
  setAt: string;
}

export type ScaleZeroMap = Record<string, ScaleZeroRecord>;

export function normalizeScaleZeros(value: unknown): ScaleZeroMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const next: ScaleZeroMap = {};
  for (const [scaleId, row] of Object.entries(value as Record<string, unknown>)) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Partial<ScaleZeroRecord>;
    if (typeof record.offsetLbs !== 'number' || !Number.isFinite(record.offsetLbs)) continue;
    if (typeof record.setBy !== 'string' || typeof record.setAt !== 'string') continue;
    next[scaleId] = {
      scaleId,
      offsetLbs: record.offsetLbs,
      setBy: record.setBy,
      setById: typeof record.setById === 'string' ? record.setById : '',
      setAt: record.setAt,
    };
  }
  return next;
}
