import type { PoolClient } from 'pg';
import { createError } from 'nitro/h3';
import { stateValue } from './financialState';
import { withTransaction } from './db';
import {
  COPART_LOTS_STATE_KEY, COPART_SETTINGS_STATE_KEY, END_OF_DAY_STATE_KEY,
  CopartLot, CopartSettings, DayCloseout, EndOfDayEntry, LotPatch, PricedCopartLot, TrueProfitReport,
  blankLot, buildDayCloseout, buildTrueProfit, defaultCopartSettings, isBusinessDate, isYardManagerRole,
  mergeLotPatch, parseLotCsv, parseLotJson, priceCopartLot, recentBusinessRange, roundMoney,
} from '../../src/utils/yardCloseout';

const CLOSEOUT_LOCK = 114683;

export interface CloseoutActor {
  id: string;
  fullName: string;
  role: string;
}

export function assertYardManager(actor: CloseoutActor) {
  if (!isYardManagerRole(actor.role)) {
    throw createError({ statusCode: 403, statusMessage: 'An administrator or yard manager is required' });
  }
}

interface EntryRow {
  business_date: string;
  junkyard_sales: string | number;
  customer_count: number;
  notes: string;
  entered_by_id: string;
  entered_by_name: string;
  entered_at: Date | string;
  updated_by_id: string;
  updated_by_name: string;
  updated_at: Date | string;
}

interface LotRow {
  lot_number: string;
  vin: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  sale_date: string | null;
  auction_location: string | null;
  status: string | null;
  run_count: number | null;
  reserve_price: string | number | null;
  high_bid: string | number | null;
  sale_price: string | number | null;
  copart_charges: string | number;
  tow_cost_override: string | number | null;
  extras: unknown;
  updated_by_id: string | null;
  updated_by_name: string | null;
  updated_at: Date | string | null;
}

interface SettingsRow {
  rate_per_mile: string | number;
  location_miles: unknown;
  seller_account: string;
  default_location: string;
  updated_by_id: string | null;
  updated_by_name: string | null;
  updated_at: Date | string | null;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function money(value: unknown, fallback = 0): number {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? roundMoney(number) : fallback;
}

function moneyOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? roundMoney(number) : null;
}

function textOrNull(value: unknown, max = 120): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function mapEntry(row: EntryRow): EndOfDayEntry {
  return {
    date: row.business_date,
    junkyardSales: money(row.junkyard_sales),
    customerCount: row.customer_count,
    notes: row.notes ?? '',
    enteredById: row.entered_by_id,
    enteredByName: row.entered_by_name,
    enteredAt: iso(row.entered_at) ?? new Date(0).toISOString(),
    updatedById: row.updated_by_id,
    updatedByName: row.updated_by_name,
    updatedAt: iso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

function mapLot(row: LotRow): CopartLot {
  const extras = row.extras && typeof row.extras === 'object' && !Array.isArray(row.extras)
    ? Object.fromEntries(Object.entries(row.extras as Record<string, unknown>).map(([key, value]) => [key, String(value)]))
    : {};
  return {
    lotNumber: row.lot_number,
    vin: row.vin,
    year: row.year,
    make: row.make,
    model: row.model,
    saleDate: row.sale_date,
    auctionLocation: row.auction_location,
    status: row.status,
    runCount: row.run_count,
    reserve: moneyOrNull(row.reserve_price),
    highBid: moneyOrNull(row.high_bid),
    salePrice: moneyOrNull(row.sale_price),
    copartCharges: money(row.copart_charges),
    towCostOverride: moneyOrNull(row.tow_cost_override),
    extras,
    updatedById: row.updated_by_id,
    updatedByName: row.updated_by_name,
    updatedAt: iso(row.updated_at),
  };
}

function mapSettings(row: SettingsRow | undefined): CopartSettings {
  if (!row) return defaultCopartSettings();
  const locationMiles: Record<string, number> = {};
  if (row.location_miles && typeof row.location_miles === 'object' && !Array.isArray(row.location_miles)) {
    for (const [name, value] of Object.entries(row.location_miles as Record<string, unknown>)) {
      const miles = Number(value);
      if (name.trim() && Number.isFinite(miles) && miles >= 0) locationMiles[name.trim()] = miles;
    }
  }
  const defaults = defaultCopartSettings();
  return {
    ratePerMile: money(row.rate_per_mile, defaults.ratePerMile),
    locationMiles: Object.keys(locationMiles).length ? locationMiles : defaults.locationMiles,
    sellerAccount: row.seller_account || defaults.sellerAccount,
    defaultLocation: row.default_location || defaults.defaultLocation,
    updatedById: row.updated_by_id,
    updatedByName: row.updated_by_name,
    updatedAt: iso(row.updated_at),
  };
}

async function selectEntries(client: PoolClient, from?: string, to?: string): Promise<EndOfDayEntry[]> {
  const result = await client.query<EntryRow>(
    `SELECT * FROM end_of_day_entries
     WHERE ($1::text IS NULL OR business_date >= $1) AND ($2::text IS NULL OR business_date <= $2)
     ORDER BY business_date`,
    [from ?? null, to ?? null],
  );
  return result.rows.map(mapEntry);
}

async function selectLots(client: PoolClient): Promise<CopartLot[]> {
  const result = await client.query<LotRow>('SELECT * FROM copart_lots ORDER BY lot_number');
  return result.rows.map(mapLot);
}

async function selectSettings(client: PoolClient): Promise<CopartSettings> {
  const result = await client.query<SettingsRow>('SELECT * FROM copart_settings WHERE singleton = TRUE');
  return mapSettings(result.rows[0]);
}

function stamp(value: Date | string | null): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

async function newerThanTable(client: PoolClient, key: string, table: string): Promise<{ value: unknown; updatedAt: Date | string } | null> {
  const state = await client.query<{ value: unknown; updated_at: Date | string }>('SELECT value, updated_at FROM app_state WHERE key = $1', [key]);
  const row = state.rows[0];
  if (!row) return null;
  const tableMax = await client.query<{ updated_at: Date | string | null }>(`SELECT MAX(updated_at) AS updated_at FROM ${table}`);
  const tableUpdated = tableMax.rows[0]?.updated_at;
  if (!tableUpdated && Array.isArray(row.value) && row.value.length === 0) return null;
  if (stamp(row.updated_at) > stamp(tableUpdated)) return { value: row.value, updatedAt: row.updated_at };
  return null;
}

function entryFromJson(value: unknown): EndOfDayEntry | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<EndOfDayEntry>;
  if (!row.date || !isBusinessDate(row.date)) return null;
  const sales = Number(row.junkyardSales);
  const customers = Number(row.customerCount);
  if (!Number.isFinite(sales) || sales < 0 || !Number.isInteger(customers) || customers < 0) return null;
  if (!row.enteredById || !row.enteredByName || !row.enteredAt) return null;
  return {
    date: row.date,
    junkyardSales: roundMoney(sales),
    customerCount: customers,
    notes: typeof row.notes === 'string' ? row.notes.slice(0, 4000) : '',
    enteredById: String(row.enteredById).slice(0, 80),
    enteredByName: String(row.enteredByName).slice(0, 120),
    enteredAt: iso(row.enteredAt) ?? new Date(0).toISOString(),
    updatedById: String(row.updatedById || row.enteredById).slice(0, 80),
    updatedByName: String(row.updatedByName || row.enteredByName).slice(0, 120),
    updatedAt: iso(row.updatedAt || row.enteredAt) ?? new Date(0).toISOString(),
  };
}

async function replaceEntries(client: PoolClient, entries: EndOfDayEntry[], updatedAt: Date | string) {
  await client.query('DELETE FROM end_of_day_entries');
  for (const entry of entries) {
    await client.query(
      `INSERT INTO end_of_day_entries
        (business_date, junkyard_sales, customer_count, notes, entered_by_id, entered_by_name, entered_at, updated_by_id, updated_by_name, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [entry.date, entry.junkyardSales, entry.customerCount, entry.notes, entry.enteredById, entry.enteredByName, entry.enteredAt, entry.updatedById, entry.updatedByName, updatedAt],
    );
  }
}

async function replaceLots(client: PoolClient, lots: CopartLot[], updatedAt: Date | string) {
  await client.query('DELETE FROM copart_lots');
  for (const lot of lots) {
    await insertLot(client, lot, updatedAt);
  }
}

async function insertLot(client: PoolClient, lot: CopartLot, updatedAt: Date | string | null) {
  await client.query(
    `INSERT INTO copart_lots
      (lot_number, vin, year, make, model, sale_date, auction_location, status, run_count, reserve_price, high_bid, sale_price, copart_charges, tow_cost_override, extras, updated_by_id, updated_by_name, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,COALESCE($18::timestamptz, NOW()))
     ON CONFLICT (lot_number) DO UPDATE SET
      vin = EXCLUDED.vin, year = EXCLUDED.year, make = EXCLUDED.make, model = EXCLUDED.model, sale_date = EXCLUDED.sale_date,
      auction_location = EXCLUDED.auction_location, status = EXCLUDED.status, run_count = EXCLUDED.run_count,
      reserve_price = EXCLUDED.reserve_price, high_bid = EXCLUDED.high_bid, sale_price = EXCLUDED.sale_price,
      copart_charges = EXCLUDED.copart_charges, tow_cost_override = EXCLUDED.tow_cost_override, extras = EXCLUDED.extras,
      updated_by_id = EXCLUDED.updated_by_id, updated_by_name = EXCLUDED.updated_by_name, updated_at = EXCLUDED.updated_at`,
    [lot.lotNumber, lot.vin, lot.year, lot.make, lot.model, lot.saleDate, lot.auctionLocation, lot.status, lot.runCount,
      lot.reserve, lot.highBid, lot.salePrice, lot.copartCharges, lot.towCostOverride, JSON.stringify(lot.extras),
      lot.updatedById, lot.updatedByName, updatedAt],
  );
}

async function reconcileCloseoutMirror(client: PoolClient) {
  const entries = await newerThanTable(client, END_OF_DAY_STATE_KEY, 'end_of_day_entries');
  if (entries && Array.isArray(entries.value)) {
    await replaceEntries(client, entries.value.map(entryFromJson).filter((entry): entry is EndOfDayEntry => entry != null), entries.updatedAt);
  }
  const lots = await newerThanTable(client, COPART_LOTS_STATE_KEY, 'copart_lots');
  if (lots && Array.isArray(lots.value)) {
    const restored = lots.value.map(lotFromJson).filter((lot): lot is CopartLot => lot != null);
    await replaceLots(client, restored, lots.updatedAt);
  }
  const settings = await newerThanTable(client, COPART_SETTINGS_STATE_KEY, 'copart_settings');
  if (settings && settings.value && typeof settings.value === 'object') {
    const restored = normalizeSettings(settings.value);
    await client.query('DELETE FROM copart_settings');
    await writeSettings(client, restored, settings.updatedAt);
  }
}

function lotFromJson(value: unknown): CopartLot | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<CopartLot>;
  if (!row.lotNumber || !/^[A-Za-z0-9-]{1,40}$/.test(row.lotNumber)) return null;
  const base = blankLot(row.lotNumber);
  return {
    ...base,
    vin: textOrNull(row.vin, 17),
    year: Number.isInteger(row.year) ? row.year! : null,
    make: textOrNull(row.make),
    model: textOrNull(row.model),
    saleDate: typeof row.saleDate === 'string' && isBusinessDate(row.saleDate) ? row.saleDate : null,
    auctionLocation: textOrNull(row.auctionLocation),
    status: textOrNull(row.status, 80),
    runCount: Number.isInteger(row.runCount) ? row.runCount! : null,
    reserve: moneyOrNull(row.reserve),
    highBid: moneyOrNull(row.highBid),
    salePrice: moneyOrNull(row.salePrice),
    copartCharges: money(row.copartCharges),
    towCostOverride: moneyOrNull(row.towCostOverride),
    extras: row.extras && typeof row.extras === 'object' ? Object.fromEntries(Object.entries(row.extras).slice(0, 40).map(([key, item]) => [key.slice(0, 80), String(item).slice(0, 500)])) : {},
    updatedById: textOrNull(row.updatedById, 80),
    updatedByName: textOrNull(row.updatedByName),
    updatedAt: iso(row.updatedAt),
  };
}

function normalizeSettings(value: unknown): CopartSettings {
  const row = value as Partial<CopartSettings>;
  const defaults = defaultCopartSettings();
  const locationMiles: Record<string, number> = {};
  if (row.locationMiles && typeof row.locationMiles === 'object') {
    for (const [name, miles] of Object.entries(row.locationMiles)) {
      const parsed = Number(miles);
      if (name.trim() && Number.isFinite(parsed) && parsed >= 0 && parsed <= 10000) locationMiles[name.trim().slice(0, 80)] = parsed;
    }
  }
  return {
    ratePerMile: Number.isFinite(Number(row.ratePerMile)) ? roundMoney(Number(row.ratePerMile)) : defaults.ratePerMile,
    locationMiles: Object.keys(locationMiles).length ? locationMiles : defaults.locationMiles,
    sellerAccount: textOrNull(row.sellerAccount, 40) ?? defaults.sellerAccount,
    defaultLocation: textOrNull(row.defaultLocation, 80) ?? defaults.defaultLocation,
    updatedById: textOrNull(row.updatedById, 80),
    updatedByName: textOrNull(row.updatedByName),
    updatedAt: iso(row.updatedAt),
  };
}

async function writeSettings(client: PoolClient, settings: CopartSettings, updatedAt: Date | string | null) {
  await client.query(
    `INSERT INTO copart_settings (singleton, rate_per_mile, location_miles, seller_account, default_location, updated_by_id, updated_by_name, updated_at)
     VALUES (TRUE,$1,$2::jsonb,$3,$4,$5,$6,COALESCE($7::timestamptz, NOW()))
     ON CONFLICT (singleton) DO UPDATE SET
      rate_per_mile = EXCLUDED.rate_per_mile, location_miles = EXCLUDED.location_miles, seller_account = EXCLUDED.seller_account,
      default_location = EXCLUDED.default_location, updated_by_id = EXCLUDED.updated_by_id, updated_by_name = EXCLUDED.updated_by_name, updated_at = EXCLUDED.updated_at`,
    [settings.ratePerMile, JSON.stringify(settings.locationMiles), settings.sellerAccount, settings.defaultLocation, settings.updatedById, settings.updatedByName, updatedAt],
  );
}

function latestStamp(values: Array<string | null | undefined>): string | null {
  let latest = 0;
  let stampValue: string | null = null;
  for (const value of values) {
    if (!value) continue;
    const time = new Date(value).getTime();
    if (time >= latest) { latest = time; stampValue = value; }
  }
  return stampValue;
}

/** Mirror tables into app_state using the rows' own timestamps so a later read does not treat the mirror as a newer edit. */
async function putMirror(client: PoolClient, key: string, value: unknown, actorId: string | null, updatedAt: string | null) {
  await client.query(
    `INSERT INTO app_state(key,value,updated_at,updated_by) VALUES($1,$2::jsonb,COALESCE($3::timestamptz, NOW()),$4)
     ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at, updated_by=EXCLUDED.updated_by`,
    [key, JSON.stringify(value), updatedAt, actorId],
  );
}

async function mirror(client: PoolClient, actorId: string | null) {
  const entries = await selectEntries(client);
  const lots = await selectLots(client);
  const settings = await selectSettings(client);
  await putMirror(client, END_OF_DAY_STATE_KEY, entries, actorId, latestStamp(entries.map((entry) => entry.updatedAt)));
  await putMirror(client, COPART_LOTS_STATE_KEY, lots, actorId, latestStamp(lots.map((lot) => lot.updatedAt)));
  await putMirror(client, COPART_SETTINGS_STATE_KEY, settings, actorId, settings.updatedAt);
}

async function locked<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(${CLOSEOUT_LOCK})`);
    await reconcileCloseoutMirror(client);
    return work(client);
  });
}

async function yardFacts(client: PoolClient) {
  const tickets = await stateValue<unknown[]>(client, 'mahaffeys_tickets', []);
  const shipments = await stateValue<unknown[]>(client, 'mahaffeys_shipments', []);
  const vehicles = await stateValue<unknown[]>(client, 'mahaffeys_pull_yard_vehicles', []);
  return {
    tickets: Array.isArray(tickets) ? tickets as Parameters<typeof buildDayCloseout>[0]['tickets'] : [],
    shipments: Array.isArray(shipments) ? shipments as Parameters<typeof buildDayCloseout>[0]['shipments'] : [],
    vehicles: Array.isArray(vehicles) ? vehicles as Array<{ id?: string; vin?: string; year?: number; make?: string; model?: string; status?: string; purchasePrice?: number }> : [],
  };
}

export async function readCloseoutSnapshot() {
  return locked(async (client) => ({
    [END_OF_DAY_STATE_KEY]: await selectEntries(client),
    [COPART_LOTS_STATE_KEY]: await selectLots(client),
    [COPART_SETTINGS_STATE_KEY]: await selectSettings(client),
  }));
}

export async function listEndOfDay(from?: string, to?: string): Promise<EndOfDayEntry[]> {
  if (from && !isBusinessDate(from)) throw createError({ statusCode: 400, statusMessage: 'Use a YYYY-MM-DD from date' });
  if (to && !isBusinessDate(to)) throw createError({ statusCode: 400, statusMessage: 'Use a YYYY-MM-DD to date' });
  return locked((client) => selectEntries(client, from, to));
}

export async function getEndOfDay(date: string): Promise<{ entry: EndOfDayEntry | null; closeout: DayCloseout }> {
  if (!isBusinessDate(date)) throw createError({ statusCode: 400, statusMessage: 'Use a YYYY-MM-DD date' });
  return locked(async (client) => {
    const entries = await selectEntries(client, date, date);
    const facts = await yardFacts(client);
    const closeout = buildDayCloseout({
      date, entry: entries[0] ?? null, tickets: facts.tickets, shipments: facts.shipments,
      lots: await selectLots(client), settings: await selectSettings(client),
    });
    return { entry: entries[0] ?? null, closeout };
  });
}

export async function saveEndOfDay(date: string, input: { junkyardSales: number; customerCount: number; notes?: string }, actor: CloseoutActor) {
  assertYardManager(actor);
  if (!isBusinessDate(date)) throw createError({ statusCode: 400, statusMessage: 'Use a YYYY-MM-DD date' });
  const junkyardSales = roundMoney(input.junkyardSales);
  const notes = (input.notes ?? '').trim().slice(0, 4000);
  return locked(async (client) => {
    const existing = await client.query<EntryRow>('SELECT * FROM end_of_day_entries WHERE business_date = $1', [date]);
    if (existing.rows[0]) {
      await client.query(
        `UPDATE end_of_day_entries
         SET junkyard_sales = $2, customer_count = $3, notes = $4, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
         WHERE business_date = $1`,
        [date, junkyardSales, input.customerCount, notes, actor.id, actor.fullName],
      );
    } else {
      await client.query(
        `INSERT INTO end_of_day_entries
          (business_date, junkyard_sales, customer_count, notes, entered_by_id, entered_by_name, entered_at, updated_by_id, updated_by_name, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,NOW(),$5,$6,NOW())`,
        [date, junkyardSales, input.customerCount, notes, actor.id, actor.fullName],
      );
    }
    await mirror(client, actor.id);
    const saved = (await selectEntries(client, date, date))[0];
    const facts = await yardFacts(client);
    const closeout = buildDayCloseout({
      date, entry: saved, tickets: facts.tickets, shipments: facts.shipments,
      lots: await selectLots(client), settings: await selectSettings(client),
    });
    return { entry: saved, closeout };
  });
}

export async function getCopart(): Promise<{ lots: PricedCopartLot[]; settings: CopartSettings }> {
  return locked(async (client) => {
    const settings = await selectSettings(client);
    const facts = await yardFacts(client);
    const lots = (await selectLots(client)).map((lot) => priceCopartLot(lot, settings, facts.vehicles));
    return { lots, settings };
  });
}

export async function saveCopartSettings(input: CopartSettings, actor: CloseoutActor): Promise<CopartSettings> {
  assertYardManager(actor);
  const settings = normalizeSettings({ ...input, updatedById: actor.id, updatedByName: actor.fullName });
  if (!Object.prototype.hasOwnProperty.call(settings.locationMiles, settings.defaultLocation)) {
    throw createError({ statusCode: 400, statusMessage: 'Add miles for the default Copart location' });
  }
  return locked(async (client) => {
    await writeSettings(client, settings, null);
    await mirror(client, actor.id);
    return selectSettings(client);
  });
}

export async function saveCopartLot(lotNumber: string, patch: LotPatch, actor: CloseoutActor): Promise<PricedCopartLot> {
  assertYardManager(actor);
  if (patch.lotNumber !== lotNumber) throw createError({ statusCode: 400, statusMessage: 'Lot number does not match' });
  return locked(async (client) => {
    const existing = (await selectLots(client)).find((lot) => lot.lotNumber === lotNumber) ?? null;
    const merged = mergeLotPatch(existing, patch);
    merged.updatedById = actor.id;
    merged.updatedByName = actor.fullName;
    await insertLot(client, merged, null);
    await mirror(client, actor.id);
    const settings = await selectSettings(client);
    const facts = await yardFacts(client);
    const saved = (await selectLots(client)).find((lot) => lot.lotNumber === lotNumber)!;
    return priceCopartLot(saved, settings, facts.vehicles);
  });
}

export async function importCopartLots(body: unknown, actor: CloseoutActor) {
  assertYardManager(actor);
  const parsed = typeof body === 'string' || (body && typeof body === 'object' && typeof (body as { csv?: unknown }).csv === 'string')
    ? parseLotCsv(typeof body === 'string' ? body : (body as { csv: string }).csv)
    : parseLotJson(body);
  if (parsed.patches.length > 5000) throw createError({ statusCode: 400, statusMessage: 'Import 5,000 lots or fewer at a time' });
  return locked(async (client) => {
    const current = new Map((await selectLots(client)).map((lot) => [lot.lotNumber, lot]));
    let inserted = 0;
    let updated = 0;
    for (const patch of parsed.patches) {
      const existing = current.get(patch.lotNumber) ?? null;
      const merged = mergeLotPatch(existing, patch);
      merged.updatedById = actor.id;
      merged.updatedByName = actor.fullName;
      await insertLot(client, merged, null);
      if (existing) updated += 1;
      else inserted += 1;
      current.set(patch.lotNumber, merged);
    }
    await mirror(client, actor.id);
    return { inserted, updated, skipped: parsed.skipped };
  });
}

export async function trueProfit(query: { days?: number; from?: string; to?: string }): Promise<TrueProfitReport> {
  let range: { from: string; to: string };
  try {
    range = query.from || query.to
      ? { from: query.from ?? '', to: query.to ?? '' }
      : recentBusinessRange(query.days ?? 30);
    if (query.from || query.to) {
      if (!isBusinessDate(range.from) || !isBusinessDate(range.to)) throw new Error('Use YYYY-MM-DD dates');
    }
  } catch (error) {
    throw createError({ statusCode: 400, statusMessage: error instanceof Error ? error.message : 'Invalid date range' });
  }
  return locked(async (client) => {
    const facts = await yardFacts(client);
    try {
      return buildTrueProfit({
        ...range,
        entries: await selectEntries(client, range.from, range.to),
        tickets: facts.tickets,
        shipments: facts.shipments,
        lots: await selectLots(client),
        settings: await selectSettings(client),
      });
    } catch (error) {
      throw createError({ statusCode: 400, statusMessage: error instanceof Error ? error.message : 'Invalid date range' });
    }
  });
}
