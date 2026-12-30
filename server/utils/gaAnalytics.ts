import { randomUUID } from "node:crypto";
import { query } from "./db";
import { isLocalPreview } from "./databaseMode";
import {
  buildCarBoughtEvent,
  buildCarLeadEvent,
  buildDebugTestEvent,
  buildPeopleCounterAdjustEvent,
  buildPeopleCounterDayEvent,
  buildScaleTicketPaidEvents,
  buildTicketVoidedEvent,
  payloadContainsPii,
  ticketAnalyticsChanges,
  type LeadLike,
  type PeopleCounterDayLike,
  type QueuedGaEvent,
  type TicketLike,
} from "./gaEvents";
import { listDays, peopleCounterEnabled, readStoredConfig } from "./peopleCounter";
import { addYardDays, yardDate, yardDayStart, yardWeekday } from "../../src/utils/yardDates";
import type { PeopleCounterHours } from "../../src/utils/peopleCounter";

const COLLECT_URL = "https://www.google-analytics.com/mp/collect";
const DEBUG_URL = "https://www.google-analytics.com/debug/mp/collect";
const MAX_ATTEMPTS = 8;
const SEND_TIMEOUT_MS = 8_000;
const DEFAULT_CLIENT_ID = "mahaffeys-yard";

export interface GaConfig {
  measurementId: string;
  apiSecret: string;
  clientId: string;
}

export interface GaStatus {
  enabled: boolean;
  measurementId: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  recentFailureCount: number;
  queuedCount: number;
}

type FetchLike = typeof fetch;

let fetchImpl: FetchLike = fetch;
let workerRunning = false;

export function setGaFetch(next: FetchLike | null) {
  fetchImpl = next ?? fetch;
}

export function readGaConfig(env: NodeJS.ProcessEnv = process.env): GaConfig | null {
  const measurementId = (env.GA_MEASUREMENT_ID || env.NITRO_GA_MEASUREMENT_ID || "").trim();
  const apiSecret = (env.GA_API_SECRET || env.NITRO_GA_API_SECRET || "").trim();
  if (!measurementId || !apiSecret) return null;
  const clientId = (env.GA_CLIENT_ID || env.NITRO_GA_CLIENT_ID || DEFAULT_CLIENT_ID).trim() || DEFAULT_CLIENT_ID;
  return { measurementId, apiSecret, clientId };
}

export function gaAnalyticsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(readGaConfig(env));
}

function logGa(message: string, error?: unknown) {
  const detail = error instanceof Error ? error.message : error ? String(error) : "";
  console.warn(`[ga] ${message}${detail ? `: ${detail}` : ""}`);
}

function retryDelayMs(attempts: number): number {
  return Math.min(15 * 60_000, 5_000 * 2 ** Math.max(0, attempts - 1));
}

async function ensureState(clientId: string) {
  await query(
    `INSERT INTO ga_analytics_state (singleton, client_id)
     VALUES (TRUE, $1)
     ON CONFLICT (singleton) DO NOTHING`,
    [clientId],
  );
}

async function markSuccess() {
  await query(
    `UPDATE ga_analytics_state
     SET last_success_at = NOW(), recent_failure_count = 0, updated_at = NOW()
     WHERE singleton = TRUE`,
  );
}

async function markFailure(message: string) {
  await query(
    `UPDATE ga_analytics_state
     SET last_failure_at = NOW(),
         last_failure_message = $1,
         recent_failure_count = recent_failure_count + 1,
         updated_at = NOW()
     WHERE singleton = TRUE`,
    [message.slice(0, 240)],
  );
}

export function buildCollectPayload(config: GaConfig, queued: QueuedGaEvent, debug = false) {
  const payload = {
    client_id: config.clientId,
    timestamp_micros: queued.event.timestamp_micros,
    events: [{
      name: queued.event.name,
      timestamp_micros: queued.event.timestamp_micros,
      params: queued.event.params,
    }],
    ...(debug ? { validation_behavior: "ENFORCE_RECOMMENDATIONS" } : {}),
  };
  const pii = payloadContainsPii(payload);
  if (pii.length) throw new Error(`Refusing to send Google Analytics payload with blocked fields: ${pii.join(", ")}`);
  return payload;
}

async function postMeasurement(config: GaConfig, queued: QueuedGaEvent, debug: boolean) {
  const url = `${debug ? DEBUG_URL : COLLECT_URL}?measurement_id=${encodeURIComponent(config.measurementId)}&api_secret=${encodeURIComponent(config.apiSecret)}`;
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildCollectPayload(config, queued, debug)),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  const text = await response.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) throw new Error(`Measurement Protocol HTTP ${response.status}`);
  return { status: response.status, body };
}

export async function enqueueGaEvents(events: QueuedGaEvent[]): Promise<number> {
  const config = readGaConfig();
  if (!config || events.length === 0) return 0;
  let queued = 0;
  try {
    await ensureState(config.clientId);
    for (const event of events) {
      const pii = payloadContainsPii(event);
      if (pii.length) {
        logGa(`dropped ${event.event.name} because the payload contained blocked fields`);
        continue;
      }
      const inserted = await query(
        `INSERT INTO ga_analytics_queue (id, event_key, event_name, payload, occurred_at)
         SELECT $1, $2, $3, $4::jsonb, $5::timestamptz
         WHERE NOT EXISTS (SELECT 1 FROM ga_analytics_sent WHERE event_key = $2)
         ON CONFLICT (event_key) DO NOTHING
         RETURNING id`,
        [randomUUID(), event.eventKey, event.event.name, JSON.stringify(event), event.occurredAt],
      );
      if (inserted.rows[0]) queued += 1;
    }
  } catch (error) {
    logGa("queue skipped", error);
  }
  return queued;
}

export function observeGa(task: () => Promise<unknown>) {
  if (!gaAnalyticsEnabled()) return;
  void task().catch((error) => logGa("background task failed", error));
}

export function queueScaleTicketPaid(ticket: TicketLike) {
  observeGa(() => enqueueGaEvents(buildScaleTicketPaidEvents(ticket)));
}

export function queueCarBought(ticket: TicketLike) {
  const event = buildCarBoughtEvent(ticket);
  observeGa(() => enqueueGaEvents(event ? [event] : []));
}

export function queueTicketVoided(ticket: TicketLike) {
  const event = buildTicketVoidedEvent(ticket);
  observeGa(() => enqueueGaEvents(event ? [event] : []));
}

export function queueCarLead(lead: LeadLike) {
  const event = buildCarLeadEvent(lead);
  observeGa(() => enqueueGaEvents(event ? [event] : []));
}

export function queueTicketListDiff(previous: unknown, next: unknown) {
  const before = Array.isArray(previous) ? previous as TicketLike[] : [];
  const after = Array.isArray(next) ? next as TicketLike[] : [];
  observeGa(() => enqueueGaEvents(ticketAnalyticsChanges(before, after)));
}

export async function flushGaQueue(limit = 20): Promise<number> {
  const config = readGaConfig();
  if (!config || isLocalPreview()) return 0;
  if (workerRunning) return 0;
  workerRunning = true;
  let sent = 0;
  try {
    await ensureState(config.clientId);
    const due = await query<{ id: string; event_key: string; payload: QueuedGaEvent; attempts: number }>(
      `SELECT id, event_key, payload, attempts
       FROM ga_analytics_queue
       WHERE next_attempt_at <= NOW()
       ORDER BY created_at
       LIMIT $1`,
      [limit],
    );
    for (const row of due.rows) {
      const queued = row.payload;
      try {
        await postMeasurement(config, queued, false);
        await query(`INSERT INTO ga_analytics_sent (event_key, event_name) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [row.event_key, queued.event.name]);
        await query(`DELETE FROM ga_analytics_queue WHERE id = $1`, [row.id]);
        await markSuccess();
        sent += 1;
      } catch (error) {
        const attempts = row.attempts + 1;
        const message = error instanceof Error ? error.message : "send failed";
        await markFailure(message);
        if (attempts >= MAX_ATTEMPTS) {
          await query(`DELETE FROM ga_analytics_queue WHERE id = $1`, [row.id]);
          logGa(`gave up on ${row.event_key}`, error);
        } else {
          await query(
            `UPDATE ga_analytics_queue
             SET attempts = $2, last_error = $3, next_attempt_at = NOW() + ($4::int * INTERVAL '1 millisecond')
             WHERE id = $1`,
            [row.id, attempts, message.slice(0, 240), retryDelayMs(attempts)],
          );
        }
      }
    }
  } catch (error) {
    logGa("flush skipped", error);
  } finally {
    workerRunning = false;
  }
  return sent;
}

export async function sendGaDebugEvent(): Promise<{ enabled: boolean; validationMessages: unknown[]; collectStatus: number | null }> {
  const config = readGaConfig();
  if (!config) return { enabled: false, validationMessages: [], collectStatus: null };
  const queued = buildDebugTestEvent();
  const debug = await postMeasurement(config, queued, true);
  const validationMessages = Array.isArray((debug.body as { validationMessages?: unknown[] } | null)?.validationMessages)
    ? (debug.body as { validationMessages: unknown[] }).validationMessages
    : [];
  if (validationMessages.length) return { enabled: true, validationMessages, collectStatus: null };
  if (isLocalPreview()) return { enabled: true, validationMessages, collectStatus: null };
  const collect = await postMeasurement(config, queued, false);
  await ensureState(config.clientId);
  await markSuccess();
  return { enabled: true, validationMessages, collectStatus: collect.status };
}

export async function readGaStatus(): Promise<GaStatus> {
  const config = readGaConfig();
  if (!config) {
    return { enabled: false, measurementId: null, lastSuccessAt: null, lastFailureAt: null, recentFailureCount: 0, queuedCount: 0 };
  }
  try {
    await ensureState(config.clientId);
    const state = await query<{ last_success_at: Date | string | null; last_failure_at: Date | string | null; recent_failure_count: number }>(
      `SELECT last_success_at, last_failure_at, recent_failure_count FROM ga_analytics_state WHERE singleton = TRUE`,
    );
    const queued = await query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM ga_analytics_queue`);
    const row = state.rows[0];
    return {
      enabled: true,
      measurementId: config.measurementId,
      lastSuccessAt: row?.last_success_at ? new Date(row.last_success_at).toISOString() : null,
      lastFailureAt: row?.last_failure_at ? new Date(row.last_failure_at).toISOString() : null,
      recentFailureCount: row?.recent_failure_count ?? 0,
      queuedCount: Number(queued.rows[0]?.count || 0),
    };
  } catch (error) {
    logGa("status unavailable", error);
    return { enabled: true, measurementId: config.measurementId, lastSuccessAt: null, lastFailureAt: null, recentFailureCount: 0, queuedCount: 0 };
  }
}

function weekdayKey(value: Date): keyof Record<string, PeopleCounterHours | null> {
  return yardWeekday(value).slice(0, 3).toLowerCase() as "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
}

function closeInstant(date: string, hours: Record<string, PeopleCounterHours | null>): number {
  const key = weekdayKey(new Date(yardDayStart(date) + 12 * 60 * 60 * 1000));
  const close = hours[key]?.close;
  if (!close || !/^\d{2}:\d{2}$/.test(close)) return yardDayStart(addYardDays(date, 1));
  const [hour, minute] = close.split(":").map(Number);
  return yardDayStart(date) + ((hour * 60) + minute) * 60_000;
}

export function peopleCounterDayReady(date: string, now: Date, hours: Record<string, PeopleCounterHours | null>): boolean {
  const today = yardDate(now);
  if (date < today) return true;
  if (date > today) return false;
  return now.getTime() >= closeInstant(date, hours) + 15 * 60_000;
}

export async function syncPeopleCounterGaDays(now = new Date()) {
  if (!gaAnalyticsEnabled() || !peopleCounterEnabled()) return;
  try {
    const config = await readStoredConfig();
    const today = yardDate(now);
    const from = addYardDays(today, -2);
    const days = await listDays(from, today);
    for (const day of days) {
      if (!peopleCounterDayReady(day.date, now, config.hours)) continue;
      const occurredAt = new Date(Math.min(now.getTime(), closeInstant(day.date, config.hours))).toISOString();
      const snapshot = await query<{ count_forward: number; count_reverse: number }>(
        `SELECT count_forward, count_reverse FROM ga_analytics_counter_days WHERE business_date = $1 AND counter_id = $2`,
        [day.date, day.counterId],
      );
      const previous = snapshot.rows[0];
      const like: PeopleCounterDayLike = day;
      if (!previous) {
        const event = buildPeopleCounterDayEvent(like, occurredAt, now.getTime());
        if (event) await enqueueGaEvents([event]);
        await query(
          `INSERT INTO ga_analytics_counter_days (business_date, counter_id, count_forward, count_reverse)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (business_date, counter_id) DO NOTHING`,
          [day.date, day.counterId, day.displayForward, day.displayReverse],
        );
        continue;
      }
      const adjust = buildPeopleCounterAdjustEvent(like, { countForward: previous.count_forward, countReverse: previous.count_reverse }, occurredAt, now.getTime());
      if (adjust) {
        await enqueueGaEvents([adjust]);
        await query(
          `UPDATE ga_analytics_counter_days
           SET count_forward = $3, count_reverse = $4, sent_at = NOW()
           WHERE business_date = $1 AND counter_id = $2`,
          [day.date, day.counterId, day.displayForward, day.displayReverse],
        );
      }
    }
  } catch (error) {
    logGa("people-counter daily send skipped", error);
  }
}

export async function queuePeopleCounterCorrection(date: string) {
  if (!gaAnalyticsEnabled()) return;
  observeGa(async () => {
    await syncPeopleCounterGaDays();
    void date;
  });
}
