import { describe, expect, it, vi } from 'vitest';
import type { PoolClient } from 'pg';
import type { YardMapItem } from '../../src/types/scrap';
import { protectFinancialState } from './financialState';

const historical = {
  id: 'historical', ticketType: 'SCRAP_METAL', status: 'COMPLETED', finalPayout: 150,
  payoutMethod: 'Check', checkNumber: '00123', scrapLines: [{ id: 'line-1', amount: 150 }],
};

function clientWithHistory(): PoolClient {
  return { query: vi.fn(async (sql: string) => {
    if (sql.includes('FROM scrap_buying_tickets')) return { rows: [] };
    if (sql.includes('SELECT value FROM app_state')) return { rows: [{ value: [historical] }] };
    return { rows: [] };
  }) } as unknown as PoolClient;
}

describe('historical financial server safeguards', () => {
  it.each([
    { finalPayout: 0 }, { checkNumber: 'replacement' }, { scrapLines: [] },
  ])('continues to reject protected field changes %j', async changes => {
    await expect(protectFinancialState(clientWithHistory(), 'mahaffeys_tickets', [{ ...historical, ...changes }], 'admin', 'Administrator'))
      .rejects.toThrow('Historical financial meaning cannot be replaced by generic state writes');
  });

  it('permits a financially unchanged history snapshot', async () => {
    expect(await protectFinancialState(clientWithHistory(), 'mahaffeys_tickets', [historical], 'admin', 'Administrator')).toEqual([historical]);
  });

  it('rejects generic rewrites of saved car tickets and finalized seller tickets', async () => {
    const car = { id: 'CAR-1', ticketType: 'CAR_SALVAGE', status: 'PENDING', finalPayout: 250, customerName: 'Kim' };
    const client = { query: vi.fn(async (sql: string) => {
      if (sql.includes('FROM scrap_buying_tickets')) return { rows: [] };
      if (sql.includes('SELECT value FROM app_state')) return { rows: [{ value: [car] }] };
      return { rows: [] };
    }) } as unknown as PoolClient;
    expect(await protectFinancialState(client, 'mahaffeys_tickets', [{ ...car, finalPayout: 10, customerName: 'Changed' }], 'scale_operator', 'Scale'))
      .toEqual([car]);
    expect(await protectFinancialState(clientWithHistory(), 'mahaffeys_tickets', [{ ...historical, notes: 'changed' }], 'admin', 'Administrator'))
      .toEqual([historical]);
  });

  it('saves scrap price grouping for an administrator and refuses everyone else', async () => {
    const client = { query: vi.fn(async () => ({ rows: [] })) } as unknown as PoolClient;
    const layout = { version: 1 as const, groups: [{ id: 'copper', name: 'Copper', sortOrder: 0 }], placements: [{ metalId: 'bare', groupId: 'copper', sortOrder: 0 }] };
    await expect(protectFinancialState(client, 'mahaffeys_metal_price_layout', layout, 'scale_operator', 'Scale')).rejects.toThrow('administrator');
    await expect(protectFinancialState(client, 'mahaffeys_metals', [], 'yard_manager', 'Jackson')).rejects.toThrow('administrator');
    await expect(protectFinancialState(client, 'mahaffeys_car_rates', [], 'yard_manager', 'Jackson')).rejects.toThrow('administrator');
    await expect(protectFinancialState(client, 'mahaffeys_cat_codes', [], 'yard_employee', 'Alex')).rejects.toThrow('administrator');
    expect(client.query).not.toHaveBeenCalled();
    expect(await protectFinancialState(client, 'mahaffeys_metal_price_layout', layout, 'admin', 'Ada')).toBe(layout);
  });

  it('keeps scale-posted bin pounds when a stale yard map is saved', async () => {
    const bin: YardMapItem = {
      id: 'bin-mixed', type: 'SCRAP_BIN', label: 'Mixed Metal', x: 1, y: 2, width: 100, height: 80, rotation: 0, color: '#10b981',
      materialGradeId: 'mixed', currentLbs: 56020, postedNetLbs: 1020, capacityLbs: 60000,
    };
    const client = { query: vi.fn(async (sql: string, params?: unknown[]) => {
      if (String(sql).includes('app_state') && params?.[0] === 'mahaffeys_yard_layout') return { rows: [{ value: [bin] }] };
      if (String(sql).includes('app_state')) return { rows: [{ value: [] }] };
      return { rows: [] };
    }) } as unknown as PoolClient;
    const saved = await protectFinancialState(client, 'mahaffeys_yard_layout', [{ ...bin, x: 30, currentLbs: 55000, postedNetLbs: 0 }], 'scale_operator', 'Scale');
    expect(saved).toEqual([{ ...bin, x: 30 }]);
  });
});
