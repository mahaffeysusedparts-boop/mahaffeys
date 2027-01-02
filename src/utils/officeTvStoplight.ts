import type { StoplightStatus } from '@/services/stoplightService';

/** Same relay-reported labels the intake desk shows. */
export function officeTvStoplightLabel(status: Pick<StoplightStatus, 'configured' | 'state'>): string {
  if (!status.configured) return 'Not set up';
  if (status.state === 'conflict') return 'BOTH LIGHTS ON — CHECK SWITCH';
  if (status.state === 'unknown') return 'OUTPUT UNKNOWN — CHECK LIGHTS';
  if (status.state === 'red') return 'HOLD — STAY ON SCALE';
  if (status.state === 'green') return 'PROCEED OFF SCALE';
  return 'LIGHTS OFF';
}

export function officeTvStoplightShortState(status: Pick<StoplightStatus, 'configured' | 'state'>): string {
  if (!status.configured) return 'Not set up';
  if (status.state === 'conflict') return 'CONFLICT';
  if (status.state === 'unknown') return 'UNKNOWN';
  if (status.state === 'red') return 'RED';
  if (status.state === 'green') return 'GREEN';
  return 'OFF';
}
