import { describe, expect, it } from 'vitest';
import {
  buildOfficeTvSummary,
  officeTvContainsPrivateTicketFields,
  officeTvTicketMaterial,
} from './officeTvSummary';
import type { PeopleCounterDay } from './peopleCounter';

const todayMorning = '2026-01-02T15:00:00.000Z'; // Friday 10:00 AM Eastern
const lastFriday = '2025-12-26T16:00:00.000Z';
const yesterday = '2026-01-01T16:00:00.000Z';

const tickets = [
  {
    id: 'T-1',
    status: 'COMPLETED',
    ticketType: 'SCRAP_METAL',
    createdAt: todayMorning,
    customerName: 'Jane Seller',
    customerPhone: '555-0100',
    customerIdNumber: 'D123',
    vehicleLicensePlate: 'ABC123',
    finalPayout: 86.4,
    payoutMethod: 'Cash',
    buying: { stage: 'PAID', payment: { paidAt: todayMorning, method: 'Cash' } },
    scrapLines: [
      { metalName: 'Copper #1', metalCategory: 'Non-Ferrous', billableWeight: 40 },
      { metalName: 'Brass', metalCategory: 'Non-Ferrous', billableWeight: 12 },
    ],
  },
  {
    id: 'T-2',
    status: 'COMPLETED',
    ticketType: 'CAR_SALVAGE',
    createdAt: '2026-01-02T18:30:00.000Z',
    customerName: 'Pat Private',
    finalPayout: 250,
    payoutMethod: 'Check',
    carRecord: { vehicleWeightLbs: 2800 },
  },
  {
    id: 'T-3',
    status: 'COMPLETED',
    ticketType: 'SCRAP_METAL',
    createdAt: lastFriday,
    finalPayout: 40,
    payoutMethod: 'Cash',
    buying: { stage: 'PAID', payment: { paidAt: lastFriday, method: 'Cash' } },
    scrapLines: [{ metalName: 'Steel', metalCategory: 'Ferrous', billableWeight: 900 }],
  },
  {
    id: 'T-4',
    status: 'COMPLETED',
    ticketType: 'SCRAP_METAL',
    createdAt: yesterday,
    finalPayout: 20,
    payoutMethod: 'Check',
    buying: { stage: 'PAID', payment: { paidAt: yesterday, method: 'Check' } },
    scrapLines: [{ metalName: 'Aluminum', metalCategory: 'Non-Ferrous', billableWeight: 50 }],
  },
  {
    id: 'T-draft',
    status: 'DRAFT',
    ticketType: 'SCRAP_METAL',
    createdAt: todayMorning,
    customerName: 'Hidden Draft',
    scrapLines: [{ metalName: 'Copper #2', billableWeight: 999 }],
  },
];

const peopleDays: PeopleCounterDay[] = [
  {
    counterId: 'lobby',
    date: '2026-01-02',
    rawForward: 18,
    rawReverse: 4,
    correctedForward: null,
    correctedReverse: null,
    displayForward: 18,
    displayReverse: 4,
    downtimeSeconds: 0,
    incomplete: false,
    gaps: [],
  },
];

describe('office TV summary', () => {
  it('totals today in Eastern time and compares with the same weekday last week', () => {
    const summary = buildOfficeTvSummary({
      now: new Date('2026-01-02T20:00:00.000Z'),
      tickets,
      bins: [
        { name: 'Copper tote', materialName: 'Copper #1', currentLbs: 420, location: 'Scale house' },
        { name: 'Steel box', materialName: 'Steel', currentLbs: 1800 },
      ],
      peopleDays,
    });

    expect(summary.businessDate).toBe('2026-01-02');
    expect(summary.today.tickets).toBe(2);
    expect(summary.today.pounds).toBe(2852);
    expect(summary.today.paidOut).toBe(336.4);
    expect(summary.today.cashPaid).toBe(86.4);
    expect(summary.today.checkPaid).toBe(250);
    expect(summary.comparison.label).toBe('Last Friday');
    expect(summary.comparison.tickets.previous).toBe(1);
    expect(summary.comparison.pounds.previous).toBe(900);
    expect(summary.previousOpenDay.date).toBe('2026-01-01');
    expect(summary.categories.map((row) => row.name)).toEqual(['Cars', 'Copper #1', 'Brass']);
    expect(summary.bins[0]).toMatchObject({ name: 'Steel box', pounds: 1800 });
    expect(summary.people.available).toBe(true);
    expect(summary.people.counters.find((counter) => counter.id === 'lobby')?.forward).toBe(18);
    expect(summary.recent[0]).toMatchObject({ material: 'Car', pounds: 2800 });
    expect(summary.recent[1]).toMatchObject({ material: 'Copper #1 + Brass', pounds: 52 });
  });

  it('keeps seller identity and per-ticket payouts off the TV payload', () => {
    const summary = buildOfficeTvSummary({
      now: new Date('2026-01-02T20:00:00.000Z'),
      tickets,
    });
    const blob = JSON.stringify(summary);
    expect(blob).not.toContain('Jane Seller');
    expect(blob).not.toContain('Pat Private');
    expect(blob).not.toContain('555-0100');
    expect(blob).not.toContain('D123');
    expect(blob).not.toContain('ABC123');
    expect(summary.recent.every((row) => !('finalPayout' in row) && !('customerName' in row) && !('amount' in row))).toBe(true);
    expect(officeTvContainsPrivateTicketFields(summary)).toBe(false);
  });

  it('hides people counters when no stored days are available', () => {
    const summary = buildOfficeTvSummary({
      now: new Date('2026-01-02T20:00:00.000Z'),
      tickets: [],
      peopleDays: null,
    });
    expect(summary.people).toEqual({ available: false, counters: [] });
    expect(summary.today.tickets).toBe(0);
  });

  it('labels mixed scrap without using seller fields', () => {
    expect(officeTvTicketMaterial({
      ticketType: 'SCRAP_METAL',
      scrapLines: [
        { metalName: 'Steel' },
        { metalName: 'Cast iron' },
        { metalName: 'Tin' },
      ],
    })).toBe('Steel + 2 more');
  });
});
