/**
 * Privacy-safe office TV totals.
 * Seller names, IDs, phones, plates, and per-ticket dollar amounts stay off this board.
 */

import { paidTicket, type PaidTicketSource } from './paidTickets';
import { addYardDays, previousOpenDay, yardDate, yardDayStart, yardWeekdayName } from './yardDates';
import { PEOPLE_COUNTER_DEFAULTS, type PeopleCounterDay, type PeopleCounterId } from './peopleCounter';

export const OFFICE_TV_REFRESH_MS = 45_000;
export const OFFICE_TV_RECENT_LIMIT = 5;
export const OFFICE_TV_CATEGORY_LIMIT = 6;
export const OFFICE_TV_BIN_LIMIT = 5;

export interface OfficeTvTicketSource extends PaidTicketSource {
  id?: string;
  scrapLines?: Array<{ metalName?: string; metalCategory?: string; billableWeight?: number }>;
  carRecord?: { vehicleWeightLbs?: number };
}

export interface OfficeTvBinSource {
  name: string;
  materialName: string;
  currentLbs: number;
  location?: string | null;
}

export interface OfficeTvDelta {
  today: number;
  previous: number;
  change: number;
  percent: number | null;
}

export interface OfficeTvCategory {
  name: string;
  pounds: number;
}

export interface OfficeTvRecentTicket {
  at: string;
  timeLabel: string;
  material: string;
  pounds: number;
}

export interface OfficeTvPeopleCount {
  id: PeopleCounterId;
  name: string;
  forwardLabel: string;
  reverseLabel: string;
  forward: number;
  reverse: number;
  incomplete: boolean;
}

export interface OfficeTvBin {
  name: string;
  materialName: string;
  pounds: number;
  location: string | null;
}

export interface OfficeTvSummary {
  generatedAt: string;
  businessDate: string;
  timezone: 'America/New_York';
  today: {
    tickets: number;
    pounds: number;
    tons: number;
    paidOut: number;
    cashPaid: number;
    checkPaid: number;
    otherPaid: number;
  };
  comparison: {
    label: string;
    date: string;
    tickets: OfficeTvDelta;
    pounds: OfficeTvDelta;
    paidOut: OfficeTvDelta;
  };
  previousOpenDay: {
    label: string;
    date: string;
    tickets: number;
    pounds: number;
    paidOut: number;
  };
  categories: OfficeTvCategory[];
  people: {
    available: boolean;
    counters: OfficeTvPeopleCount[];
  };
  bins: OfficeTvBin[];
  recent: OfficeTvRecentTicket[];
}

const easternTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: 'numeric',
  minute: '2-digit',
});

const numberValue = (value: unknown) => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const positive = (value: unknown) => {
  const parsed = numberValue(value);
  return parsed > 0 ? parsed : 0;
};

export function officeTvTicketPounds(ticket: OfficeTvTicketSource): number {
  if (ticket.ticketType === 'CAR_SALVAGE') {
    return positive(ticket.carRecord?.vehicleWeightLbs);
  }
  return (ticket.scrapLines ?? []).reduce((total, line) => total + positive(line.billableWeight), 0);
}

export function officeTvTicketMaterial(ticket: OfficeTvTicketSource): string {
  if (ticket.ticketType === 'CAR_SALVAGE') return 'Car';
  const names = [...new Set(
    (ticket.scrapLines ?? [])
      .map((line) => String(line.metalName || line.metalCategory || '').trim())
      .filter(Boolean),
  )];
  if (names.length === 0) return 'Scrap';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} + ${names[1]}`;
  return `${names[0]} + ${names.length - 1} more`;
}

function isCompletedTicket(ticket: OfficeTvTicketSource): boolean {
  return ticket.status === 'COMPLETED';
}

function onYardDay(value: string | undefined, key: string): boolean {
  return Boolean(value) && yardDate(value as string) === key;
}

function delta(today: number, previous: number): OfficeTvDelta {
  const change = today - previous;
  return {
    today,
    previous,
    change,
    percent: previous === 0 ? null : (change / previous) * 100,
  };
}

function payoutOn(tickets: OfficeTvTicketSource[], key: string) {
  let paidOut = 0;
  let cashPaid = 0;
  let checkPaid = 0;
  let otherPaid = 0;
  for (const ticket of tickets) {
    const paid = paidTicket(ticket);
    if (!paid || yardDate(paid.at) !== key) continue;
    paidOut += paid.amount;
    const method = paid.method.trim().toLowerCase();
    if (method === 'cash') cashPaid += paid.amount;
    else if (method === 'check') checkPaid += paid.amount;
    else otherPaid += paid.amount;
  }
  return { paidOut, cashPaid, checkPaid, otherPaid };
}

function dayTotals(tickets: OfficeTvTicketSource[], key: string) {
  const completed = tickets.filter((ticket) => isCompletedTicket(ticket) && onYardDay(ticket.createdAt, key));
  const pounds = completed.reduce((total, ticket) => total + officeTvTicketPounds(ticket), 0);
  const payouts = payoutOn(tickets, key);
  return { tickets: completed.length, pounds, ...payouts };
}

function categoryPounds(tickets: OfficeTvTicketSource[], key: string): OfficeTvCategory[] {
  const totals = new Map<string, number>();
  for (const ticket of tickets) {
    if (!isCompletedTicket(ticket) || !onYardDay(ticket.createdAt, key)) continue;
    if (ticket.ticketType === 'CAR_SALVAGE') {
      totals.set('Cars', (totals.get('Cars') ?? 0) + officeTvTicketPounds(ticket));
      continue;
    }
    for (const line of ticket.scrapLines ?? []) {
      const name = String(line.metalName || line.metalCategory || 'Scrap').trim() || 'Scrap';
      totals.set(name, (totals.get(name) ?? 0) + positive(line.billableWeight));
    }
  }
  return Array.from(totals, ([name, pounds]) => ({ name, pounds }))
    .filter((row) => row.pounds > 0)
    .sort((a, b) => b.pounds - a.pounds || a.name.localeCompare(b.name))
    .slice(0, OFFICE_TV_CATEGORY_LIMIT);
}

function recentTickets(tickets: OfficeTvTicketSource[]): OfficeTvRecentTicket[] {
  return tickets
    .filter((ticket) => isCompletedTicket(ticket) && ticket.createdAt && Number.isFinite(Date.parse(ticket.createdAt)))
    .sort((a, b) => Date.parse(b.createdAt as string) - Date.parse(a.createdAt as string))
    .slice(0, OFFICE_TV_RECENT_LIMIT)
    .map((ticket) => ({
      at: ticket.createdAt as string,
      timeLabel: easternTime.format(new Date(ticket.createdAt as string)),
      material: officeTvTicketMaterial(ticket),
      pounds: officeTvTicketPounds(ticket),
    }));
}

function peopleCounts(days: PeopleCounterDay[] | null | undefined, today: string): OfficeTvSummary['people'] {
  if (!days) return { available: false, counters: [] };
  const todayRows = days.filter((day) => day.date === today);
  if (todayRows.length === 0 && days.length === 0) {
    return { available: false, counters: [] };
  }
  return {
    available: true,
    counters: PEOPLE_COUNTER_DEFAULTS.counters.map((counter) => {
      const stored = todayRows.find((day) => day.counterId === counter.id);
      return {
        id: counter.id,
        name: counter.displayName,
        forwardLabel: counter.forwardLabel,
        reverseLabel: counter.reverseLabel,
        forward: stored?.displayForward ?? 0,
        reverse: stored?.displayReverse ?? 0,
        incomplete: Boolean(stored?.incomplete),
      };
    }),
  };
}

export function buildOfficeTvSummary(input: {
  now?: Date;
  tickets?: OfficeTvTicketSource[];
  bins?: OfficeTvBinSource[];
  peopleDays?: PeopleCounterDay[] | null;
}): OfficeTvSummary {
  const now = input.now ?? new Date();
  const tickets = Array.isArray(input.tickets) ? input.tickets : [];
  const todayKey = yardDate(now);
  const lastWeekKey = addYardDays(todayKey, -7);
  const lastWeek = new Date(yardDayStart(lastWeekKey) + 12 * 60 * 60 * 1000);
  const openDay = previousOpenDay(now);
  const openDayKey = yardDate(openDay);

  const today = dayTotals(tickets, todayKey);
  const lastWeekTotals = dayTotals(tickets, lastWeekKey);
  const openDayTotals = dayTotals(tickets, openDayKey);

  const bins = (input.bins ?? [])
    .map((bin) => ({
      name: String(bin.name || 'Bin'),
      materialName: String(bin.materialName || 'Material'),
      pounds: Math.max(0, numberValue(bin.currentLbs)),
      location: bin.location ? String(bin.location) : null,
    }))
    .sort((a, b) => b.pounds - a.pounds || a.name.localeCompare(b.name))
    .slice(0, OFFICE_TV_BIN_LIMIT);

  return {
    generatedAt: now.toISOString(),
    businessDate: todayKey,
    timezone: 'America/New_York',
    today: {
      tickets: today.tickets,
      pounds: today.pounds,
      tons: today.pounds / 2000,
      paidOut: today.paidOut,
      cashPaid: today.cashPaid,
      checkPaid: today.checkPaid,
      otherPaid: today.otherPaid,
    },
    comparison: {
      label: `Last ${yardWeekdayName(lastWeek)}`,
      date: lastWeekKey,
      tickets: delta(today.tickets, lastWeekTotals.tickets),
      pounds: delta(today.pounds, lastWeekTotals.pounds),
      paidOut: delta(today.paidOut, lastWeekTotals.paidOut),
    },
    previousOpenDay: {
      label: yardWeekdayName(openDay),
      date: openDayKey,
      tickets: openDayTotals.tickets,
      pounds: openDayTotals.pounds,
      paidOut: openDayTotals.paidOut,
    },
    categories: categoryPounds(tickets, todayKey),
    people: peopleCounts(input.peopleDays, todayKey),
    bins,
    recent: recentTickets(tickets),
  };
}

export function officeTvContainsPrivateTicketFields(summary: OfficeTvSummary): boolean {
  const blob = JSON.stringify(summary).toLowerCase();
  return ['customername', 'customerphone', 'customerid', 'idnumber', 'licenseplate', 'finalpayout'].some((field) => blob.includes(field));
}

export function sameWeekdayLastWeek(now: Date): string {
  return addYardDays(yardDate(now), -7);
}
