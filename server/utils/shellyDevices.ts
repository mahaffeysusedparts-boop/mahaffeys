export interface ShellyDeviceConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  channel: number;
  username?: string;
  password?: string;
}

export interface ShellyDeviceStatus {
  id: string;
  name: string;
  online: boolean;
  on: boolean | null;
  generation: 1 | 2 | null;
  error: string | null;
}

const PRIVATE_IP = /^(?:(?:10|127)\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})$/;
const HOSTNAME = /^[a-zA-Z][a-zA-Z0-9.-]{0,253}$/;

function allowedShellyHost(host: string): boolean {
  return PRIVATE_IP.test(host) || HOSTNAME.test(host);
}
const generations = new Map<string, 1 | 2>();

export function parseShellyDevices(raw: string | undefined = process.env.SHELLY_DEVICES || process.env.NITRO_SHELLY_DEVICES): ShellyDeviceConfig[] {
  if (!raw?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const devices: ShellyDeviceConfig[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = String(row.id ?? '').trim();
    const name = String(row.name ?? '').trim();
    const host = String(row.host ?? '').trim();
    const channel = row.channel == null || row.channel === '' ? 0 : Number(row.channel);
    const port = row.port == null || row.port === '' ? 80 : Number(row.port);
    if (!id || !name || !allowedShellyHost(host) || !Number.isInteger(channel) || channel < 0 || channel > 3) continue;
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
    if (devices.some((device) => device.id === id)) continue;
    devices.push({
      id,
      name,
      host,
      port,
      channel,
      username: typeof row.username === 'string' ? row.username : typeof row.user === 'string' ? row.user : undefined,
      password: typeof row.password === 'string' ? row.password : undefined,
    });
  }
  return devices;
}

function authHeader(device: ShellyDeviceConfig): Record<string, string> {
  if (!device.username) return {};
  return { Authorization: `Basic ${Buffer.from(`${device.username}:${device.password ?? ''}`).toString('base64')}` };
}

async function shellyFetch(device: ShellyDeviceConfig, path: string): Promise<unknown> {
  const response = await fetch(`http://${device.host}:${device.port}${path}`, {
    headers: { Accept: 'application/json', ...authHeader(device) },
    signal: AbortSignal.timeout(3000),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`Shelly answered HTTP ${response.status}`);
  return response.json();
}

export async function detectShellyGeneration(device: ShellyDeviceConfig): Promise<1 | 2> {
  const cached = generations.get(device.id);
  if (cached) return cached;
  const info = await shellyFetch(device, '/shelly') as { gen?: unknown };
  const generation = Number(info?.gen) >= 2 ? 2 : 1;
  generations.set(device.id, generation);
  return generation;
}

async function readState(device: ShellyDeviceConfig, generation: 1 | 2): Promise<boolean> {
  if (generation === 1) {
    const data = await shellyFetch(device, `/relay/${device.channel}`) as { ison?: unknown };
    if (typeof data?.ison !== 'boolean') throw new Error('Shelly did not report an on/off state');
    return data.ison;
  }
  const data = await shellyFetch(device, `/rpc/Switch.GetStatus?id=${device.channel}`) as { output?: unknown };
  if (typeof data?.output !== 'boolean') throw new Error('Shelly did not report an on/off state');
  return data.output;
}

export async function readShellyDevice(device: ShellyDeviceConfig): Promise<ShellyDeviceStatus> {
  try {
    const generation = await detectShellyGeneration(device);
    const on = await readState(device, generation);
    return { id: device.id, name: device.name, online: true, on, generation, error: null };
  } catch (error) {
    generations.delete(device.id);
    return {
      id: device.id,
      name: device.name,
      online: false,
      on: null,
      generation: null,
      error: error instanceof Error ? error.message : 'offline',
    };
  }
}

export async function listShellyStatus(): Promise<ShellyDeviceStatus[]> {
  const devices = parseShellyDevices();
  return Promise.all(devices.map((device) => readShellyDevice(device)));
}

export async function setShellyDevice(id: string, on: boolean): Promise<ShellyDeviceStatus> {
  const device = parseShellyDevices().find((item) => item.id === id);
  if (!device) throw new Error('That Shelly device is not configured');
  const generation = await detectShellyGeneration(device);
  if (generation === 1) await shellyFetch(device, `/relay/${device.channel}?turn=${on ? 'on' : 'off'}`);
  else await shellyFetch(device, `/rpc/Switch.Set?id=${device.channel}&on=${on ? 'true' : 'false'}`);
  return readShellyDevice(device);
}

export function resetShellyGenerationCache() {
  generations.clear();
}
