import { describe, expect, it } from 'vitest';
import { applyWeightTicketEdit, assertWeightOnly, buildWeightWeigh, weightTicketCopies, weightTicketMatches, weightsAreLocked, type WeightTicketDocument } from './weightTicket';

const yard = { name: "Mahaffey's Used Cars & Parts", address: '123 Yard Rd', cityStateZip: 'Lancaster, SC', phone: '803-555-0100' };

function ticket(printed = false): WeightTicketDocument {
  const weigh = buildWeightWeigh({
    grossLbs: 50000, tareLbs: 20000, weighedAt: '2026-12-09T15:30:00.000Z',
    stages: { grossStages: [{ label: 'Steer axle', weightLbs: 18000 }, { label: 'Drive axles', weightLbs: 32000 }] },
  });
  return {
    ...weigh, id: 'wt-1', ticketNumber: 'WT-000041', operatorId: 'op', operatorName: 'Sam Scale',
    driverName: 'Riley Driver', companyName: 'Haul Co', truckNumber: 'TRK-9', trailerNumber: 'TRL-2', material: 'Mixed steel',
    source: 'WEIGHT_ONLY', createdAt: weigh.weighedAt, reprintCount: printed ? 1 : 0, printed,
    firstPrintedAt: printed ? weigh.weighedAt : undefined, firstPrintedBy: printed ? 'Sam Scale' : undefined,
  };
}

describe('weight tickets', () => {
  it('states the weights, the parts, and no money', () => {
    const copies = weightTicketCopies(ticket(), yard, true);
    expect(copies.map((copy) => copy.copy)).toEqual(['CUSTOMER COPY', 'YARD COPY']);
    const text = copies[0].lines.join('\n');
    expect(text).toContain('WT-000041');
    expect(text).toContain("Mahaffey's Used Cars & Parts");
    expect(text).toContain('Lancaster, SC');
    expect(text).toContain('803-555-0100');
    expect(text).toContain('Riley Driver');
    expect(text).toContain('Haul Co');
    expect(text).toContain('Gross 50,000 LBS');
    expect(text).toContain('Tare 20,000 LBS');
    expect(text).toContain('Net 30,000 LBS');
    expect(text).toContain('Steer axle');
    expect(text).toContain('split weight');
    expect(text).toContain('Weighmaster signature');
    expect(text).toContain('Driver signature');
    expect(text.toLowerCase()).not.toMatch(/payout|payment|\$|price|rate/);
    expect(copies[0].reprint).toBe(false);
  });

  it('can print one copy, and a later print is marked reprint', () => {
    expect(weightTicketCopies(ticket(), yard, false)).toHaveLength(1);
    expect(weightTicketCopies(ticket(true), yard, true).every((copy) => copy.reprint)).toBe(true);
    expect(weightTicketCopies({ ...ticket(), printed: true, reprintCount: 0 }, yard, true).every((copy) => copy.reprint)).toBe(false);
  });

  it('searches number, driver, company, truck, and date', () => {
    const row = ticket();
    expect(weightTicketMatches(row, 'WT-000041')).toBe(true);
    expect(weightTicketMatches(row, 'haul')).toBe(true);
    expect(weightTicketMatches(row, 'trk-9')).toBe(true);
    expect(weightTicketMatches(row, 'riley')).toBe(true);
    expect(weightTicketMatches(row, '2026-12-09')).toBe(true);
    expect(weightTicketMatches(row, 'copper')).toBe(false);
  });

  it('logs a wording change and will not rewrite the weight', () => {
    const original = ticket(true);
    const edited = applyWeightTicketEdit(original, { companyName: 'Other Haul' });
    expect(edited.changes).toEqual(['companyName']);
    expect(weightsAreLocked(original, edited.next)).toBe(true);
    expect(() => assertWeightOnly({ grossLbs: 1, payout: 5 })).toThrow(/payment/);
    expect(() => buildWeightWeigh({ grossLbs: 10, tareLbs: 40, weighedAt: '2026-12-09T15:30:00.000Z' })).toThrow(/Tare/);
    expect(() => buildWeightWeigh({
      grossLbs: 10, tareLbs: 4, weighedAt: '2026-12-09T15:30:00.000Z',
      stages: { grossStages: [{ label: 'Only one', weightLbs: 10 }] },
    })).toThrow(/two parts/);
  });
});
