import { paidTicket } from './paidTickets';
import { yardDate } from './yardDates';

/** Saved end-of-day rows, mirrored into GET /api/state under this key. */
export const END_OF_DAY_STATE_KEY = 'mahaffeys_end_of_day';
/** Copart lots, mirrored into GET /api/state under this key. */
export const COPART_LOTS_STATE_KEY = 'mahaffeys_copart_lots';
/** Tow rate and miles, mirrored into GET /api/state under this key. */
export const COPART_SETTINGS_STATE_KEY = 'mahaffeys_copart_settings';

export const DEFAULT_TOW_RATE_PER_MILE = 3;
export const DEFAULT_COPART_LOCATION = 'SC-Columbia';
export const DEFAULT_COPART_MILES = 70;
export const DEFAULT_SELLER_ACCOUNT = 'HJB3';
export const MAX_PROFIT_DAYS = 400;

export interface EndOfDayEntry {
  date: string;
  junkyardSales: number;
  customerCount: number;
  notes: string;
  enteredById: string;
  enteredByName: string;
  enteredAt: string;
  updatedById: string;
  updatedByName: string;
  updatedAt: string;
}

export interface CopartSettings {
  ratePerMile: number;
  locationMiles: Record<string, number>;
  sellerAccount: string;
  defaultLocation: string;
  updatedById: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
}

export interface CopartLot {
  lotNumber: string;
  vin: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  saleDate: string | null;
  auctionLocation: string | null;
  status: string | null;
  runCount: number | null;
  reserve: number | null;
  highBid: number | null;
  salePrice: number | null;
  copartCharges: number;
  towCostOverride: number | null;
  extras: Record<string, string>;
  updatedById: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
}

export interface LotFields {
  vin: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  saleDate: string | null;
  auctionLocation: string | null;
  status: string | null;
  runCount: number | null;
  reserve: number | null;
  highBid: number | null;
  salePrice: number | null;
  copartCharges: number | null;
  towCostOverride: number | null;
}

/** Fields present in this import row. Blank cells are omitted so they do not erase a saved value. */
export interface LotPatch {
  lotNumber: string;
  fields: Partial<LotFields>;
  extras: Record<string, string>;
}

export interface ScalePayoutSplit {
  cash: number;
  check: number;
  other: number;
  total: number;
  ticketCount: number;
}

export interface DayCloseout {
  date: string;
  scalePayouts: ScalePayoutSplit;
  junkyardSales: number;
  customers: number | null;
  averageSpentPerCustomer: number | null;
  copartNet: number;
  copartSoldCount: number;
  millPayments: number;
  millSettlementCount: number;
  moneyIn: number;
  moneyOut: number;
  profit: number;
  junkyardSalesEntered: boolean;
}

export interface TrueProfitTotals {
  junkyardSales: number;
  customers: number;
  averageSpentPerCustomer: number | null;
  copartNet: number;
  copartSoldCount: number;
  millPayments: number;
  millSettlementCount: number;
  scalePayouts: ScalePayoutSplit;
  moneyIn: number;
  moneyOut: number;
  profit: number;
  daysWithJunkyardEntry: number;
}

export interface TrueProfitReport {
  from: string;
  to: string;
  days: DayCloseout[];
  totals: TrueProfitTotals;
}

export interface VehicleCostMatch {
  id: string;
  vin: string;
  year?: number;
  make?: string;
  model?: string;
  status?: string;
  purchasePrice: number | null;
}

export interface PricedCopartLot extends CopartLot {
  towCost: number;
  towMiles: number;
  towSource: 'override' | 'location' | 'default';
  sold: boolean;
  net: number | null;
  vehicle: VehicleCostMatch | null;
  /** Sale price minus the yard car's purchase price, when both are known. */
  saleVersusCost: number | null;
}

export const defaultCopartSettings = (): CopartSettings => ({
  ratePerMile: DEFAULT_TOW_RATE_PER_MILE,
  locationMiles: { [DEFAULT_COPART_LOCATION]: DEFAULT_COPART_MILES },
  sellerAccount: DEFAULT_SELLER_ACCOUNT,
  defaultLocation: DEFAULT_COPART_LOCATION,
  updatedById: null,
  updatedByName: null,
  updatedAt: null,
});

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function isBusinessDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

/** Walk Eastern calendar dates without drifting across daylight-saving changes. */
export function addBusinessDays(ymd: string, delta: number): string {
  const [year, month, day] = ymd.split('-').map(Number);
  const anchor = new Date(Date.UTC(year, month - 1, day, 17, 0, 0));
  anchor.setUTCDate(anchor.getUTCDate() + delta);
  return yardDate(anchor);
}

export function businessDatesBetween(from: string, to: string): string[] {
  if (!isBusinessDate(from) || !isBusinessDate(to) || from > to) {
    throw new Error('Use a from date on or before the to date');
  }
  const dates: string[] = [];
  for (let cursor = from; cursor <= to; cursor = addBusinessDays(cursor, 1)) {
    dates.push(cursor);
    if (dates.length > MAX_PROFIT_DAYS) throw new Error(`Choose a range of ${MAX_PROFIT_DAYS} days or fewer`);
  }
  return dates;
}

export function recentBusinessRange(days: number, now = new Date()): { from: string; to: string } {
  const count = Math.trunc(days);
  if (!Number.isInteger(count) || count < 1 || count > MAX_PROFIT_DAYS) {
    throw new Error(`Choose 1 to ${MAX_PROFIT_DAYS} days`);
  }
  const to = yardDate(now);
  return { from: addBusinessDays(to, 1 - count), to };
}

export function formatBusinessDate(ymd: string): string {
  const [year, month, day] = ymd.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 17)).toLocaleDateString('en-US', {
    timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

export function formatEasternTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function isYardManagerRole(role: string | undefined): boolean {
  return role === 'admin' || role === 'yard_manager';
}

interface PayoutTicket {
  status?: string;
  ticketType?: string;
  createdAt?: string;
  finalPayout?: number;
  payoutMethod?: string;
  buying?: { stage?: string; payment?: { paidAt?: string; method?: string } };
}

export function ticketPayoutInstant(ticket: PayoutTicket): string | null {
  return paidTicket(ticket)?.at ?? null;
}

export function scalePayoutsOn(tickets: PayoutTicket[], date: string): ScalePayoutSplit {
  let cash = 0;
  let check = 0;
  let other = 0;
  let ticketCount = 0;
  for (const ticket of tickets) {
    const paid = paidTicket(ticket);
    if (!paid || yardDate(paid.at) !== date) continue;
    const cents = Math.round(paid.amount * 100);
    if (paid.method === 'Cash') cash += cents;
    else if (paid.method === 'Check') check += cents;
    else other += cents;
    ticketCount += 1;
  }
  const total = cash + check + other;
  return { cash: cash / 100, check: check / 100, other: other / 100, total: total / 100, ticketCount };
}

interface SettlementShipment {
  status?: string;
  settlement?: { settledAt?: string; amountPaid?: number };
}

export function millPaymentsOn(shipments: SettlementShipment[], date: string): { total: number; count: number } {
  let cents = 0;
  let count = 0;
  for (const shipment of shipments) {
    if (shipment.status === 'VOIDED' || !shipment.settlement?.settledAt) continue;
    if (yardDate(shipment.settlement.settledAt) !== date) continue;
    const amount = Number(shipment.settlement.amountPaid);
    if (!Number.isFinite(amount)) continue;
    cents += Math.round(amount * 100);
    count += 1;
  }
  return { total: cents / 100, count };
}

const NOT_SOLD = /not[\s-]*sold|unsold|no[\s-]*sale|awaiting sale|on approval|owner retained|relist|seller hold|minimum bid|pure sale|upcoming|assigned to sale|in inventory|cancel|pending sale|live auction|preliminary|ready for auction|future sale|on hold/;

export function isSoldLot(lot: { status?: string | null; salePrice?: number | null }): boolean {
  const status = (lot.status ?? '').trim().toLowerCase();
  if (/not[\s-]*sold|unsold|no[\s-]*sale/.test(status)) return false;
  if (/\bsold\b/.test(status)) return true;
  if (status && NOT_SOLD.test(status)) return false;
  return Number(lot.salePrice) > 0;
}

function compactLocation(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function isColumbiaSouthCarolina(value: string): boolean {
  const words = value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter(Boolean);
  const joined = words.join('');
  return words.includes('columbia') && (words.includes('sc') || joined.includes('southcarolina'));
}

export function milesForLocation(location: string | null | undefined, settings: CopartSettings): { miles: number; source: 'location' | 'default' } {
  const entries = Object.entries(settings.locationMiles).filter(([, miles]) => Number.isFinite(miles) && miles >= 0);
  const named = location?.trim();
  if (named) {
    const key = compactLocation(named);
    const exact = entries.find(([name]) => compactLocation(name) === key);
    if (exact) return { miles: exact[1], source: 'location' };
    if (isColumbiaSouthCarolina(named)) {
      const columbia = entries.find(([name]) => isColumbiaSouthCarolina(name));
      if (columbia) return { miles: columbia[1], source: 'location' };
    }
  }
  const fallback = entries.find(([name]) => compactLocation(name) === compactLocation(settings.defaultLocation));
  return { miles: fallback?.[1] ?? entries[0]?.[1] ?? DEFAULT_COPART_MILES, source: 'default' };
}

export function resolveTowCost(lot: { auctionLocation?: string | null; towCostOverride?: number | null }, settings: CopartSettings): { towCost: number; towMiles: number; towSource: 'override' | 'location' | 'default' } {
  const located = milesForLocation(lot.auctionLocation, settings);
  if (lot.towCostOverride != null && Number.isFinite(lot.towCostOverride)) {
    return { towCost: roundMoney(lot.towCostOverride), towMiles: located.miles, towSource: 'override' };
  }
  const rate = Number.isFinite(settings.ratePerMile) ? settings.ratePerMile : DEFAULT_TOW_RATE_PER_MILE;
  return { towCost: roundMoney(rate * located.miles), towMiles: located.miles, towSource: located.source };
}

export function lotNet(salePrice: number | null, charges: number, towCost: number): number {
  return roundMoney((salePrice ?? 0) - (charges || 0) - towCost);
}

export function copartNetOn(lots: CopartLot[], settings: CopartSettings, date: string): { net: number; count: number } {
  let cents = 0;
  let count = 0;
  for (const lot of lots) {
    if (lot.saleDate !== date || !isSoldLot(lot)) continue;
    const tow = resolveTowCost(lot, settings);
    cents += Math.round(lotNet(lot.salePrice, lot.copartCharges, tow.towCost) * 100);
    count += 1;
  }
  return { net: cents / 100, count };
}

export function averageSpent(sales: number, customers: number | null): number | null {
  if (customers == null || customers <= 0) return null;
  return roundMoney(sales / customers);
}

export function buildDayCloseout(input: {
  date: string;
  entry: EndOfDayEntry | null;
  tickets: PayoutTicket[];
  shipments: SettlementShipment[];
  lots: CopartLot[];
  settings: CopartSettings;
}): DayCloseout {
  const scalePayouts = scalePayoutsOn(input.tickets, input.date);
  const mill = millPaymentsOn(input.shipments, input.date);
  const copart = copartNetOn(input.lots, input.settings, input.date);
  const entered = input.entry != null;
  const junkyardSales = entered ? roundMoney(input.entry!.junkyardSales) : 0;
  const customers = entered ? input.entry!.customerCount : null;
  const moneyIn = roundMoney(junkyardSales + copart.net + mill.total);
  const moneyOut = scalePayouts.total;
  return {
    date: input.date,
    scalePayouts,
    junkyardSales,
    customers,
    averageSpentPerCustomer: averageSpent(junkyardSales, customers),
    copartNet: copart.net,
    copartSoldCount: copart.count,
    millPayments: mill.total,
    millSettlementCount: mill.count,
    moneyIn,
    moneyOut,
    profit: roundMoney(moneyIn - moneyOut),
    junkyardSalesEntered: entered,
  };
}

export function buildTrueProfit(input: {
  from: string;
  to: string;
  entries: EndOfDayEntry[];
  tickets: PayoutTicket[];
  shipments: SettlementShipment[];
  lots: CopartLot[];
  settings: CopartSettings;
}): TrueProfitReport {
  const byDate = new Map(input.entries.map((entry) => [entry.date, entry]));
  const days = businessDatesBetween(input.from, input.to).map((date) => buildDayCloseout({
    date,
    entry: byDate.get(date) ?? null,
    tickets: input.tickets,
    shipments: input.shipments,
    lots: input.lots,
    settings: input.settings,
  }));
  const sum = (pick: (day: DayCloseout) => number) => roundMoney(days.reduce((total, day) => total + Math.round(pick(day) * 100), 0) / 100);
  const enteredDays = days.filter((day) => day.junkyardSalesEntered);
  const customers = enteredDays.reduce((total, day) => total + (day.customers ?? 0), 0);
  const junkyardSales = sum((day) => day.junkyardSales);
  const scalePayouts: ScalePayoutSplit = {
    cash: sum((day) => day.scalePayouts.cash),
    check: sum((day) => day.scalePayouts.check),
    other: sum((day) => day.scalePayouts.other),
    total: sum((day) => day.scalePayouts.total),
    ticketCount: days.reduce((total, day) => total + day.scalePayouts.ticketCount, 0),
  };
  const copartNet = sum((day) => day.copartNet);
  const millPayments = sum((day) => day.millPayments);
  const moneyIn = roundMoney(junkyardSales + copartNet + millPayments);
  return {
    from: input.from,
    to: input.to,
    days,
    totals: {
      junkyardSales,
      customers,
      averageSpentPerCustomer: averageSpent(junkyardSales, customers),
      copartNet,
      copartSoldCount: days.reduce((total, day) => total + day.copartSoldCount, 0),
      millPayments,
      millSettlementCount: days.reduce((total, day) => total + day.millSettlementCount, 0),
      scalePayouts,
      moneyIn,
      moneyOut: scalePayouts.total,
      profit: roundMoney(moneyIn - scalePayouts.total),
      daysWithJunkyardEntry: enteredDays.length,
    },
  };
}

export function normalizeVin(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function matchVehicleByVin(vin: string | null, vehicles: Array<{ id?: string; vin?: string; year?: number; make?: string; model?: string; status?: string; purchasePrice?: number }>): VehicleCostMatch | null {
  const key = normalizeVin(vin);
  if (key.length < 11) return null;
  const matches = vehicles.filter((vehicle) => normalizeVin(vehicle.vin) === key && vehicle.id);
  const vehicle = matches.find((item) => item.status !== 'CRUSHED') ?? matches[0];
  if (!vehicle?.id) return null;
  const price = Number(vehicle.purchasePrice);
  return {
    id: vehicle.id,
    vin: normalizeVin(vehicle.vin),
    year: vehicle.year,
    make: vehicle.make,
    model: vehicle.model,
    status: vehicle.status,
    purchasePrice: Number.isFinite(price) ? roundMoney(price) : null,
  };
}

export function priceCopartLot(lot: CopartLot, settings: CopartSettings, vehicles: Array<{ id?: string; vin?: string; year?: number; make?: string; model?: string; status?: string; purchasePrice?: number }>): PricedCopartLot {
  const tow = resolveTowCost(lot, settings);
  const sold = isSoldLot(lot);
  const vehicle = matchVehicleByVin(lot.vin, vehicles);
  const saleVersusCost = sold && lot.salePrice != null && vehicle?.purchasePrice != null
    ? roundMoney(lot.salePrice - vehicle.purchasePrice)
    : null;
  return {
    ...lot,
    ...tow,
    sold,
    net: sold ? lotNet(lot.salePrice, lot.copartCharges, tow.towCost) : null,
    vehicle,
    saleVersusCost,
  };
}

const MULTI_WORD_MAKES = ['land rover', 'mercedes benz', 'mercedes-benz', 'alfa romeo', 'aston martin', 'rolls royce'];

export function splitVehicleDescription(description: string): { year: number; make: string; model: string } | null {
  const trimmed = description.trim();
  const yearMatch = /^(19|20)\d{2}\b/.exec(trimmed);
  if (!yearMatch) return null;
  const year = Number(yearMatch[0]);
  const rest = trimmed.slice(yearMatch[0].length).trim();
  const lower = rest.toLowerCase();
  const multi = MULTI_WORD_MAKES.find((make) => lower.startsWith(make));
  if (multi) {
    const model = rest.slice(multi.length).trim();
    if (!model) return null;
    return { year, make: rest.slice(0, multi.length), model };
  }
  const parts = rest.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return null;
  return { year, make: parts[0], model: parts.slice(1).join(' ') };
}

const COLUMN_FIELDS: Record<string, keyof LotFields | 'lotNumber' | 'description' | 'reserveAmount'> = {
  lotnumber: 'lotNumber', lotno: 'lotNumber', lotnum: 'lotNumber', lot: 'lotNumber', sellerlotnumber: 'lotNumber', lotid: 'lotNumber',
  vin: 'vin', vinnumber: 'vin', vehicleidentificationnumber: 'vin', fullvin: 'vin',
  year: 'year', modelyear: 'year', vehicleyear: 'year', yr: 'year',
  make: 'make', vehiclemake: 'make', manufacturer: 'make',
  model: 'model', vehiclemodel: 'model', modelname: 'model',
  description: 'description', vehicledescription: 'description', itemdescription: 'description', vehicle: 'description', ymm: 'description',
  saledate: 'saleDate', solddate: 'saleDate', auctiondate: 'saleDate', datesold: 'saleDate', datesale: 'saleDate', saledatetime: 'saleDate',
  location: 'auctionLocation', auctionlocation: 'auctionLocation', yardname: 'auctionLocation', yardlocation: 'auctionLocation',
  facility: 'auctionLocation', branch: 'auctionLocation', saleyard: 'auctionLocation', yard: 'auctionLocation',
  copartlocation: 'auctionLocation', auctionfacility: 'auctionLocation',
  status: 'status', lotstatus: 'status', itemstatus: 'status', salestatus: 'status', itemstatusdesc: 'status',
  runcount: 'runCount', runs: 'runCount', timesrun: 'runCount', numberofruns: 'runCount', saleruns: 'runCount', runtimes: 'runCount',
  reserve: 'reserve', reserveprice: 'reserve', minimumbid: 'reserve', minbid: 'reserve', reservebid: 'reserve',
  reserveamount: 'reserveAmount', reserveamt: 'reserveAmount',
  highbid: 'highBid', currentbid: 'highBid', highbidamount: 'highBid', currenthighbid: 'highBid', highestbid: 'highBid',
  saleprice: 'salePrice', soldprice: 'salePrice', hammerprice: 'salePrice', finalbid: 'salePrice', saleamount: 'salePrice',
  winningbid: 'salePrice', soldamount: 'salePrice', finalprice: 'salePrice', salepriceamount: 'salePrice',
  copartcharges: 'copartCharges', charges: 'copartCharges', sellerfees: 'copartCharges', totalfees: 'copartCharges',
  fees: 'copartCharges', copartfees: 'copartCharges', totalcharges: 'copartCharges', sellercharge: 'copartCharges',
  totalfee: 'copartCharges', copartfee: 'copartCharges',
  towcost: 'towCostOverride', towing: 'towCostOverride', tow: 'towCostOverride', towingcost: 'towCostOverride', towfee: 'towCostOverride',
};

export function headerKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') { cell += '"'; index += 1; }
        else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((cells) => cells.some((value) => value.trim()));
}

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

export function parseFlexibleDate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/[Tt]/.test(trimmed) && /(?:Z|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return yardDate(parsed);
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (iso && isBusinessDate(`${iso[1]}-${iso[2]}-${iso[3]}`)) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(trimmed);
  if (us) {
    const year = us[3].length === 2 ? (Number(us[3]) >= 70 ? `19${us[3]}` : `20${us[3]}`) : us[3].padStart(4, '0');
    const ymd = `${year}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
    return isBusinessDate(ymd) ? ymd : null;
  }
  const named = /^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{2,4})/.exec(trimmed);
  if (named) {
    const month = MONTHS[named[2].slice(0, 3).toLowerCase()];
    if (!month) return null;
    const year = named[3].length === 2 ? (Number(named[3]) >= 70 ? `19${named[3]}` : `20${named[3]}`) : named[3];
    const ymd = `${year}-${month}-${named[1].padStart(2, '0')}`;
    return isBusinessDate(ymd) ? ymd : null;
  }
  return null;
}

function parseMoney(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const negative = /^\(.*\)$/.test(trimmed) || trimmed.startsWith('-');
  const numeric = Number(trimmed.replace(/[$,\s()]/g, ''));
  if (!Number.isFinite(numeric)) return null;
  return roundMoney(negative ? -Math.abs(numeric) : numeric);
}

function asText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') return value;
  return '';
}

function applyMappedValue(fields: Partial<LotFields>, key: keyof LotFields, raw: string): string | null {
  if (key === 'vin') {
    const vin = normalizeVin(raw).slice(0, 17);
    if (vin.length < 11) return `VIN ${raw} is too short`;
    fields.vin = vin;
    return null;
  }
  if (key === 'year') {
    const year = Number(raw.trim());
    if (!Number.isInteger(year) || year < 1900 || year > 2100) return `Year ${raw} is not valid`;
    fields.year = year;
    return null;
  }
  if (key === 'make' || key === 'model' || key === 'auctionLocation' || key === 'status') {
    const text = raw.trim().slice(0, 120);
    if (!text) return null;
    fields[key] = text;
    return null;
  }
  if (key === 'saleDate') {
    const date = parseFlexibleDate(raw);
    if (!date) return `Sale date ${raw} is not valid`;
    fields.saleDate = date;
    return null;
  }
  if (key === 'runCount') {
    const count = Number(raw.trim().match(/\d+/)?.[0]);
    if (!Number.isInteger(count) || count < 0 || count > 1000) return `Run count ${raw} is not valid`;
    fields.runCount = count;
    return null;
  }
  const amount = parseMoney(raw);
  if (amount == null || amount < 0 || amount > 10_000_000) return `${key} ${raw} is not a valid amount`;
  fields[key] = amount;
  return null;
}

export function lotPatchFromRecord(record: Record<string, unknown>, row: number): { patch: LotPatch | null; error?: string } {
  const fields: Partial<LotFields> = {};
  const extras: Record<string, string> = {};
  let lotNumber = '';
  let description = '';
  let reserveFlag: string | null = null;
  let reserveAmountRaw: string | null = null;
  for (const [original, value] of Object.entries(record)) {
    const raw = asText(value).trim();
    if (!raw) continue;
    const mapped = COLUMN_FIELDS[headerKey(original)];
    if (!mapped) {
      if (Object.keys(extras).length < 40) extras[original.trim().slice(0, 80)] = raw.slice(0, 500);
      continue;
    }
    if (mapped === 'lotNumber') lotNumber = raw.replace(/\s+/g, '').slice(0, 40);
    else if (mapped === 'description') description = raw;
    else if (mapped === 'reserve') {
      if (/^(yes|y|true|no|n|false)$/i.test(raw)) reserveFlag = raw;
      else {
        const error = applyMappedValue(fields, 'reserve', raw);
        if (error) return { patch: null, error: `Row ${row}: ${error}` };
      }
    } else if (mapped === 'reserveAmount') {
      reserveAmountRaw = raw;
    } else {
      const error = applyMappedValue(fields, mapped, raw);
      if (error) return { patch: null, error: `Row ${row}: ${error}` };
    }
  }
  if (reserveFlag && /^(yes|y|true)$/i.test(reserveFlag)) {
    if (!reserveAmountRaw) return { patch: null, error: `Row ${row}: Reserve is Yes but Reserve Amount is missing` };
    const error = applyMappedValue(fields, 'reserve', reserveAmountRaw);
    if (error) return { patch: null, error: `Row ${row}: ${error}` };
  } else if (reserveAmountRaw && fields.reserve == null) {
    const error = applyMappedValue(fields, 'reserve', reserveAmountRaw);
    if (error) return { patch: null, error: `Row ${row}: ${error}` };
  }
  if (!/^[A-Za-z0-9-]{1,40}$/.test(lotNumber)) return { patch: null, error: `Row ${row}: a lot number is required` };
  if (description && (fields.year == null || !fields.make || !fields.model)) {
    const split = splitVehicleDescription(description);
    if (split) {
      fields.year ??= split.year;
      fields.make ??= split.make;
      fields.model ??= split.model;
    }
  }
  return { patch: { lotNumber, fields, extras } };
}

export function parseLotCsv(text: string): { patches: LotPatch[]; skipped: Array<{ row: number; reason: string }> } {
  const table = parseCsv(text);
  if (table.length < 2) return { patches: [], skipped: [{ row: 1, reason: 'The file needs a header row and at least one lot' }] };
  const headers = table[0].map((header) => header.trim());
  if (!headers.some((header) => COLUMN_FIELDS[headerKey(header)] === 'lotNumber')) {
    return { patches: [], skipped: [{ row: 1, reason: 'The file needs a lot number column' }] };
  }
  const skipped: Array<{ row: number; reason: string }> = [];
  const patches: LotPatch[] = [];
  table.slice(1).forEach((cells, index) => {
    const record: Record<string, unknown> = {};
    headers.forEach((header, cellIndex) => { if (header) record[header] = cells[cellIndex] ?? ''; });
    const parsed = lotPatchFromRecord(record, index + 2);
    if (parsed.patch) patches.push(parsed.patch);
    else skipped.push({ row: index + 2, reason: parsed.error ?? 'Skipped' });
  });
  return { patches: foldLotPatches(patches), skipped };
}

export function parseLotJson(value: unknown): { patches: LotPatch[]; skipped: Array<{ row: number; reason: string }> } {
  const records = Array.isArray(value) ? value : value && typeof value === 'object' && Array.isArray((value as { lots?: unknown }).lots) ? (value as { lots: unknown[] }).lots : null;
  if (!records) return { patches: [], skipped: [{ row: 0, reason: 'JSON must be a list of lots or { lots: [...] }' }] };
  const skipped: Array<{ row: number; reason: string }> = [];
  const patches: LotPatch[] = [];
  records.forEach((record, index) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      skipped.push({ row: index + 1, reason: `Row ${index + 1}: each lot must be an object` });
      return;
    }
    const parsed = lotPatchFromRecord(record as Record<string, unknown>, index + 1);
    if (parsed.patch) patches.push(parsed.patch);
    else skipped.push({ row: index + 1, reason: parsed.error ?? 'Skipped' });
  });
  return { patches: foldLotPatches(patches), skipped };
}

export function foldLotPatches(patches: LotPatch[]): LotPatch[] {
  const folded = new Map<string, LotPatch>();
  for (const patch of patches) {
    const previous = folded.get(patch.lotNumber);
    if (!previous) folded.set(patch.lotNumber, patch);
    else folded.set(patch.lotNumber, { lotNumber: patch.lotNumber, fields: { ...previous.fields, ...patch.fields }, extras: { ...previous.extras, ...patch.extras } });
  }
  return [...folded.values()];
}

export function blankLot(lotNumber: string): CopartLot {
  return {
    lotNumber,
    vin: null, year: null, make: null, model: null, saleDate: null, auctionLocation: null, status: null,
    runCount: null, reserve: null, highBid: null, salePrice: null, copartCharges: 0, towCostOverride: null,
    extras: {}, updatedById: null, updatedByName: null, updatedAt: null,
  };
}

export function mergeLotPatch(existing: CopartLot | null, patch: LotPatch): CopartLot {
  const next = { ...(existing ?? blankLot(patch.lotNumber)), extras: { ...(existing?.extras ?? {}), ...patch.extras } };
  for (const [key, value] of Object.entries(patch.fields) as Array<[keyof LotFields, LotFields[keyof LotFields]]>) {
    if (value !== undefined) (next[key] as LotFields[keyof LotFields]) = value;
  }
  if (next.copartCharges == null || !Number.isFinite(next.copartCharges)) next.copartCharges = 0;
  return next;
}
