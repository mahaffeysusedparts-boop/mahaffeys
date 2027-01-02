import { useRuntimeConfig } from 'nitro/runtime-config';
import { query } from './db';
import { connectionKey, decideScalePoll } from './scaleConnection';
import { readingForConnection, rememberScaleReading, serverScale } from './scale';
import { getScaleConfig } from './scaleConfig';

export interface OfficeTvScaleReading {
  name: string;
  connected: boolean;
  stale: boolean;
  weight: number | null;
  unit: 'LBS' | 'KG';
  isStable: boolean;
  updatedAt: string | null;
  offlineReason: string | null;
}

interface YardScale {
  id?: string;
  name?: string;
  location?: string;
  connectionType?: string;
  portName?: string;
  baudRate?: number;
  webSocketUrl?: string;
  isDefault?: boolean;
}

const STALE_MS = 8000;

function pickScale(scales: YardScale[], currentScaleId: string | null): YardScale | null {
  if (currentScaleId) {
    const current = scales.find((scale) => scale.id === currentScaleId);
    if (current) return current;
  }
  return scales.find((scale) => scale.isDefault) ?? scales[0] ?? null;
}

function hostFallback(scales: YardScale[], scale: YardScale | null): boolean {
  if (!scale || scale.connectionType !== 'SERVER' || scale.portName || scale.webSocketUrl) return false;
  const candidates = scales.filter((item) => item.connectionType === 'SERVER' && !item.portName && !item.webSocketUrl);
  return (candidates.find((item) => item.isDefault) ?? candidates[0])?.id === scale.id;
}

/** Read-only live weight from the same server scale path the weigh screen polls. */
export async function readOfficeTvScale(): Promise<OfficeTvScaleReading> {
  const settings = (await query<{ value: { scales?: YardScale[]; currentScaleId?: string | null } }>(
    "SELECT value FROM app_state WHERE key = 'mahaffeys_settings'",
  )).rows[0]?.value;
  const scales = Array.isArray(settings?.scales) ? settings.scales : [];
  const scale = pickScale(scales, settings?.currentScaleId ?? null);
  const runtimeConfig = useRuntimeConfig();
  const configuredBaudRate = Number(runtimeConfig.scaleSerialBaudRate);
  const fallback = await getScaleConfig({
    type: 'serial',
    path: typeof runtimeConfig.scaleSerialPort === 'string' ? runtimeConfig.scaleSerialPort : '',
    baudRate: Number.isFinite(configuredBaudRate) && configuredBaudRate > 0 ? configuredBaudRate : 2400,
  });

  const queryParams: Record<string, string | undefined> = {};
  if (scale?.id) queryParams.scaleId = scale.id;
  if (scale?.connectionType) queryParams.connectionType = scale.connectionType;
  if (scale?.portName) queryParams.portName = scale.portName;
  if (scale?.baudRate) queryParams.baudRate = String(scale.baudRate);
  if (scale?.webSocketUrl) queryParams.webSocketUrl = scale.webSocketUrl;
  if (hostFallback(scales, scale)) queryParams.hostFallback = '1';

  const decision = decideScalePoll(queryParams, fallback);
  if (decision.kind === 'offline') {
    return {
      name: scale?.name || 'Truck scale',
      connected: false,
      stale: true,
      weight: null,
      unit: 'LBS',
      isStable: false,
      updatedAt: null,
      offlineReason: decision.reason,
    };
  }

  const status = decision.key === connectionKey(fallback) && !queryParams.portName
    ? (await serverScale.start(decision.config), serverScale.getStatus())
    : await readingForConnection(decision.key, decision.config);
  if (scale?.id) rememberScaleReading(scale.id, status);

  const updatedAt = status.updatedAt ?? null;
  const fresh = Boolean(updatedAt && Date.now() - Date.parse(updatedAt) <= STALE_MS);
  const connected = Boolean(status.connected && fresh);
  return {
    name: scale?.name || 'Truck scale',
    connected,
    stale: !fresh,
    weight: connected && Number.isFinite(status.weight) ? status.weight : null,
    unit: status.unit === 'KG' ? 'KG' : 'LBS',
    isStable: Boolean(connected && status.isStable),
    updatedAt,
    offlineReason: connected ? null : 'Scale offline',
  };
}
