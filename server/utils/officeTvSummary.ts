import { query } from './db';
import { listDays, peopleCounterEnabled } from './peopleCounter';
import { yardDate } from '../../src/utils/yardDates';
import {
  buildOfficeTvSummary,
  type OfficeTvBinSource,
  type OfficeTvSummary,
  type OfficeTvTicketSource,
} from '../../src/utils/officeTvSummary';
import type { PeopleCounterDay } from '../../src/utils/peopleCounter';

interface AppStateRow {
  value: unknown;
}

interface BinRow {
  name: string;
  material_name: string;
  current_lbs: string | number;
  location: string | null;
}

function ticketRecords(value: unknown): OfficeTvTicketSource[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is OfficeTvTicketSource => Boolean(item) && typeof item === 'object' && !Array.isArray(item));
}

async function loadTickets(): Promise<OfficeTvTicketSource[]> {
  const [state, canonical] = await Promise.all([
    query<AppStateRow>("SELECT value FROM app_state WHERE key = 'mahaffeys_tickets'"),
    query<{ document: unknown }>("SELECT document FROM scrap_buying_tickets").catch(() => ({ rows: [] as Array<{ document: unknown }> })),
  ]);
  const merged = new Map<string, OfficeTvTicketSource>();
  for (const ticket of ticketRecords(state.rows[0]?.value)) {
    if (typeof ticket.id === 'string' && ticket.id) merged.set(ticket.id, ticket);
  }
  for (const row of canonical.rows) {
    const ticket = ticketRecords([row.document])[0];
    if (ticket && typeof ticket.id === 'string' && ticket.id) merged.set(ticket.id, ticket);
  }
  return Array.from(merged.values());
}

async function loadFullestBins(): Promise<OfficeTvBinSource[]> {
  try {
    const result = await query<BinRow>(
      `SELECT name, material_name, current_lbs, location
       FROM material_bins
       WHERE archived_at IS NULL
       ORDER BY current_lbs DESC, name ASC
       LIMIT 5`,
    );
    return result.rows.map((row) => ({
      name: row.name,
      materialName: row.material_name,
      currentLbs: Number(row.current_lbs) || 0,
      location: row.location,
    }));
  } catch {
    return [];
  }
}

async function loadPeopleDays(today: string): Promise<PeopleCounterDay[] | null> {
  try {
    const days = await listDays(today, today);
    if (days.length === 0 && !peopleCounterEnabled()) return null;
    return days;
  } catch {
    return null;
  }
}

/** One round of light reads for the office TV. Does not return seller identity or ticket payouts. */
export async function loadOfficeTvSummary(now = new Date()): Promise<OfficeTvSummary> {
  const today = yardDate(now);
  const [tickets, bins, peopleDays] = await Promise.all([
    loadTickets(),
    loadFullestBins(),
    loadPeopleDays(today),
  ]);
  return buildOfficeTvSummary({ now, tickets, bins, peopleDays });
}
