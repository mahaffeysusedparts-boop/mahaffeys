import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PullYardVehicle } from '../../src/types/scrap';
import type { ParsedLogSheetRow } from '../../src/types/vehicleLogSheet';

const mocks = vi.hoisted(() => ({ read: vi.fn(), put: vi.fn() }));
vi.mock('./yardVehicles', () => ({ readYardVehicles: mocks.read }));
vi.mock('./financialState', () => ({ putState: mocks.put }));
vi.mock('nitro/h3', () => ({ createError: ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) => Object.assign(new Error(statusMessage), { statusCode }) }));

import { buildVehicleFromLogRow, importLogSheetRows } from './vehicleLogSheetImport';
import { isPublicYardVehicle } from '../../src/utils/vehicleLogSheet';

const admin = { id: 'admin-1', fullName: 'Jackson Admin', username: 'jackson', role: 'admin' as const, status: 'approved' as const, createdAt: '2026-01-01T00:00:00Z' };
const worker = { ...admin, id: 'worker-1', fullName: 'Yard Tech', role: 'yard_employee' as const };

const row = (overrides: Partial<ParsedLogSheetRow> = {}): ParsedLogSheetRow => ({
  id: 'row-1', page: 1, stockNumber: '1042', dateIn: '2026-03-12', year: 2008, make: 'Ford', model: 'F-150',
  vinLast6: 'A10291', condition: 'yard', seller: 'Vance Towing', paymentMethod: 'Cash', confidence: 0.95,
  fieldConfidence: {}, flags: [], include: true, duplicateExisting: false, duplicateOnSheet: false, ...overrides,
});

let stored: PullYardVehicle[];
beforeEach(() => {
  vi.clearAllMocks();
  stored = [{
    id: 'veh-existing', section: 'Ford & Lincoln', year: 2004, make: 'Ford', model: 'Ranger', color: 'White', vin: 'LAST6-ZZ9999',
    stockNumber: '1000', dateSetInYard: '2020-01-01T00:00:00Z', status: 'AVAILABLE', partsRemaining: ['Engine'],
    dismantlingLog: { catalyticConvertersRemoved: 0, wheelsRemoved: 0, gasDrained: false, oilDrained: false },
  }];
  mocks.read.mockImplementation(async () => ({ stored, vehicles: stored, tickets: [], layout: [], settings: { crushHoldEnabled: true, crushHoldDays: 30 } }));
  mocks.put.mockImplementation(async (_client, _key, value) => { stored = value; });
});

describe('log sheet bulk import', () => {
  it('stores stock, last-6 VIN, seller, payment, and maps Yard to public AVAILABLE', async () => {
    const result = await importLogSheetRows({} as never, [row()], admin);
    expect(result.imported).toHaveLength(1);
    expect(result.imported[0]).toMatchObject({
      stockNumber: '1042', vinLast6: 'A10291', vin: 'LAST6-A10291', originSource: 'Vance Towing', paymentMethod: 'Cash',
      status: 'AVAILABLE', logCondition: 'yard', dateSetInYard: '2026-03-12T12:00:00.000Z',
    });
    expect(isPublicYardVehicle(result.imported[0])).toBe(true);
    expect(stored[0].stockNumber).toBe('1042');
  });

  it('keeps Front, Crush, and Hold cars off the public yard listing', async () => {
    const crush = buildVehicleFromLogRow(row({ stockNumber: '1044', condition: 'crush', dateIn: '2020-01-01' }), admin, { crushHoldEnabled: true, crushHoldDays: 30 });
    const hold = buildVehicleFromLogRow(row({ stockNumber: '1045', condition: 'hold' }), admin, { crushHoldEnabled: true, crushHoldDays: 30 });
    const front = buildVehicleFromLogRow(row({ stockNumber: '1046', condition: 'front', vinLast6: 'N/A', paymentMethod: 'CK 1734' }), admin, { crushHoldEnabled: true, crushHoldDays: 30 });
    expect(crush.status).toBe('CRUSHED');
    expect(hold.status).toBe('PENDING');
    expect(front).toMatchObject({ status: 'PENDING', logCondition: 'front', paymentMethod: 'CK 1734', vin: 'NO-VIN-1046' });
    expect(isPublicYardVehicle(crush)).toBe(false);
    expect(isPublicYardVehicle(hold)).toBe(false);
    expect(isPublicYardVehicle(front)).toBe(false);
  });

  it('does not let a non-admin silently crush a car still inside the title-hold window', () => {
    const crush = buildVehicleFromLogRow(row({ condition: 'crush', dateIn: new Date().toISOString().slice(0, 10) }), worker, { crushHoldEnabled: true, crushHoldDays: 30 });
    expect(crush.status).toBe('PENDING');
    expect(crush.logCondition).toBe('crush');
    expect(isPublicYardVehicle(crush)).toBe(false);
  });

  it('rejects duplicate stock numbers against inventory and the same sheet', async () => {
    await expect(importLogSheetRows({} as never, [row({ stockNumber: '1000' })], admin)).rejects.toMatchObject({ statusCode: 409 });
    await expect(importLogSheetRows({} as never, [row({ id: 'a' }), row({ id: 'b' })], admin)).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.put).not.toHaveBeenCalled();
  });
});
