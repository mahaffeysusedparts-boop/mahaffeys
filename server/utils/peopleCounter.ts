import { createError } from 'nitro/h3';
import { query } from './db';
import { acquireGo2rtcFrame } from './go2rtcSnapshot';
import {
  PEOPLE_COUNTER_DEFAULTS,
  displayCount,
  isPeopleCounterId,
  type PeopleCounterConfig,
  type PeopleCounterDay,
  type PeopleCounterId,
} from '../../src/utils/peopleCounter';

const WORKER_TIMEOUT_MS = 2_500;

export function peopleCounterEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NITRO_PEOPLE_COUNTER_ENABLED === 'true' && Boolean(peopleCounterUrl(env));
}

export function peopleCounterUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = env.NITRO_PEOPLE_COUNTER_URL?.trim() ?? '';
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return url.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export async function workerFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const base = peopleCounterUrl();
  if (!base) throw createError({ statusCode: 503, statusMessage: 'The people counter is not configured.' });
  return fetch(`${base}${path}`, {
    ...init,
    signal: AbortSignal.timeout(WORKER_TIMEOUT_MS),
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });
}

export async function readStoredConfig(): Promise<PeopleCounterConfig> {
  const result = await query<{ value: PeopleCounterConfig }>('SELECT value FROM people_counter_config WHERE singleton = TRUE');
  return result.rows[0]?.value ?? PEOPLE_COUNTER_DEFAULTS;
}

export function mergePeopleCounterConfig(incoming: Partial<PeopleCounterConfig> | null | undefined): PeopleCounterConfig {
  const counters = PEOPLE_COUNTER_DEFAULTS.counters.map((fallback) => {
    const next = incoming?.counters?.find((counter) => counter.id === fallback.id);
    return next ? { ...fallback, ...next, id: fallback.id, stream: fallback.stream } : fallback;
  });
  return {
    ...PEOPLE_COUNTER_DEFAULTS,
    ...incoming,
    hours: { ...PEOPLE_COUNTER_DEFAULTS.hours, ...(incoming?.hours ?? {}) },
    counters,
  };
}

export async function saveStoredConfig(config: PeopleCounterConfig, user: { id: string; fullName: string }) {
  config = mergePeopleCounterConfig(config);
  await query(
    `INSERT INTO people_counter_config (singleton, value, updated_by_id, updated_by_name, updated_at)
     VALUES (TRUE, $1::jsonb, $2, $3, NOW())
     ON CONFLICT (singleton) DO UPDATE SET value = EXCLUDED.value, updated_by_id = EXCLUDED.updated_by_id,
       updated_by_name = EXCLUDED.updated_by_name, updated_at = NOW()`,
    [JSON.stringify(config), user.id, user.fullName],
  );
  if (peopleCounterEnabled()) {
    try {
      await workerFetch('/config', { method: 'PUT', body: JSON.stringify(config) });
    } catch {
      /* the worker will pick the saved config up on the next successful sync */
    }
  }
  return config;
}

export async function syncWorkerDays() {
  if (!peopleCounterEnabled()) return;
  const response = await workerFetch('/days');
  if (!response.ok) throw new Error(`People counter days request failed (${response.status})`);
  const payload = await response.json() as Record<string, Record<string, {
    forward?: number; reverse?: number; downtimeSeconds?: number; gaps?: unknown; openGap?: unknown;
  }>>;
  for (const [counterId, days] of Object.entries(payload || {})) {
    if (!isPeopleCounterId(counterId) || !days || typeof days !== 'object') continue;
    for (const [date, day] of Object.entries(days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !day) continue;
      const gaps = Array.isArray(day.gaps) ? day.gaps : [];
      const openGap = day.openGap && typeof day.openGap === 'object' ? [day.openGap] : [];
      const downtime = Math.max(0, Number(day.downtimeSeconds) || 0);
      await query(
        `INSERT INTO people_counter_days (counter_id, business_date, raw_forward, raw_reverse, downtime_seconds, gaps, incomplete, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, NOW())
         ON CONFLICT (counter_id, business_date) DO UPDATE SET
           raw_forward = GREATEST(people_counter_days.raw_forward, EXCLUDED.raw_forward),
           raw_reverse = GREATEST(people_counter_days.raw_reverse, EXCLUDED.raw_reverse),
           downtime_seconds = GREATEST(people_counter_days.downtime_seconds, EXCLUDED.downtime_seconds),
           gaps = EXCLUDED.gaps,
           incomplete = people_counter_days.incomplete OR EXCLUDED.incomplete,
           updated_at = NOW()`,
        [
          counterId,
          date,
          Math.max(0, Number(day.forward) || 0),
          Math.max(0, Number(day.reverse) || 0),
          downtime,
          JSON.stringify([...gaps, ...openGap]),
          downtime > 0 || openGap.length > 0,
        ],
      );
    }
  }
}

export async function listDays(from: string, to: string): Promise<PeopleCounterDay[]> {
  const result = await query<{
    counter_id: PeopleCounterId;
    business_date: string;
    raw_forward: number;
    raw_reverse: number;
    downtime_seconds: number;
    gaps: PeopleCounterDay['gaps'];
    incomplete: boolean;
    corrected_forward: number | null;
    corrected_reverse: number | null;
    note: string | null;
    corrected_by_name: string | null;
    corrected_at: Date | string | null;
  }>(`
    SELECT d.counter_id, d.business_date, d.raw_forward, d.raw_reverse, d.downtime_seconds, d.gaps, d.incomplete,
           c.corrected_forward, c.corrected_reverse, c.note, c.corrected_by_name, c.corrected_at
    FROM people_counter_days d
    LEFT JOIN people_counter_corrections c
      ON c.counter_id = d.counter_id AND c.business_date = d.business_date
    WHERE d.business_date >= $1 AND d.business_date <= $2
    ORDER BY d.business_date DESC, d.counter_id
  `, [from, to]);
  return result.rows.map((row) => ({
    counterId: row.counter_id,
    date: row.business_date,
    rawForward: row.raw_forward,
    rawReverse: row.raw_reverse,
    correctedForward: row.corrected_forward,
    correctedReverse: row.corrected_reverse,
    displayForward: displayCount(row.raw_forward, row.corrected_forward),
    displayReverse: displayCount(row.raw_reverse, row.corrected_reverse),
    downtimeSeconds: row.downtime_seconds,
    incomplete: row.incomplete,
    gaps: Array.isArray(row.gaps) ? row.gaps : [],
    correctionNote: row.note || undefined,
    correctedByName: row.corrected_by_name || undefined,
    correctedAt: row.corrected_at ? new Date(row.corrected_at).toISOString() : undefined,
  }));
}

export async function correctDay(
  counterId: PeopleCounterId,
  date: string,
  patch: { forward?: number | null; reverse?: number | null; note?: string },
  user: { id: string; fullName: string },
) {
  await query(
    `INSERT INTO people_counter_days (counter_id, business_date) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [counterId, date],
  );
  await query(
    `INSERT INTO people_counter_corrections (
       counter_id, business_date, corrected_forward, corrected_reverse, note, corrected_by_id, corrected_by_name, corrected_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (counter_id, business_date) DO UPDATE SET
       corrected_forward = EXCLUDED.corrected_forward,
       corrected_reverse = EXCLUDED.corrected_reverse,
       note = EXCLUDED.note,
       corrected_by_id = EXCLUDED.corrected_by_id,
       corrected_by_name = EXCLUDED.corrected_by_name,
       corrected_at = NOW()`,
    [counterId, date, patch.forward ?? null, patch.reverse ?? null, patch.note?.slice(0, 240) ?? '', user.id, user.fullName],
  );
}

export async function readLiveFrame(src: string) {
  if (src !== 'i-lobby' && src !== 'h-shed') {
    throw createError({ statusCode: 400, statusMessage: 'That camera is not used by the people counter.' });
  }
  return acquireGo2rtcFrame(src);
}

export async function readStatusPayload() {
  const enabled = peopleCounterEnabled();
  const config = await readStoredConfig();
  if (!enabled) {
    return { enabled: false, worker: 'off', config, counters: [] as unknown[] };
  }
  try {
    await syncWorkerDays();
    const response = await workerFetch('/status');
    if (!response.ok) throw new Error(`status ${response.status}`);
    const status = await response.json() as { counters?: unknown[]; detector?: boolean };
    return { enabled: true, worker: 'up', detector: status.detector !== false, config, counters: status.counters ?? [] };
  } catch {
    return { enabled: true, worker: 'down', detector: false, config, counters: [] as unknown[] };
  }
}
