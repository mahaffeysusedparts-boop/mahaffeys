import { describe, expect, it } from 'vitest';
import {
  applyDuplicateFlags,
  isPublicYardVehicle,
  mapLogConditionToStatus,
  parseLogSheetCondition,
  parseLogSheetDate,
  parseLogSheetLines,
  parseVisionLogSheetPayload,
  parseYearMakeModel,
  rowIsImportable,
} from './vehicleLogSheet';

describe('vehicle log sheet parsing and review flags', () => {
  it('parses printed log-sheet lines into the paper fields', () => {
    const rows = parseLogSheetLines([
      { page: 1, text: 'Stock  Date  Year Make Model  VIN  Cond  Seller  Paid' },
      { page: 1, text: '1042  3/12/26  2008 Ford F-150  A10291  Yard  Vance Towing  Cash' },
      { page: 1, text: '1045 3/15/26 2008 Ford F-150 A10291 Yard Vance Towing Cash' },
      { page: 2, text: '1043\t12/1/2026\t2011\tToyota\tCamry\tBU2091\tHold\tDecatur Tow\tCheck' },
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ stockNumber: '1042', year: 2008, make: 'Ford', model: 'F-150', vinLast6: 'A10291', condition: 'yard', seller: 'Vance Towing', paymentMethod: 'Cash' });
    expect(rows[1]).toMatchObject({ stockNumber: '1045', seller: 'Vance Towing', paymentMethod: 'Cash', condition: 'yard' });
    expect(rows[2]).toMatchObject({ stockNumber: '1043', year: 2011, make: 'Toyota', model: 'Camry', condition: 'hold', paymentMethod: 'Check' });
  });

  it('normalizes handwritten condition and date variants', () => {
    expect(parseLogSheetCondition('CRUSHED')).toBe('crush');
    expect(parseLogSheetCondition('Hold')).toBe('hold');
    expect(parseLogSheetDate('3/4/26')).toBe('2026-03-04');
    expect(parseYearMakeModel('08 Honda Civic LX')).toEqual({ year: 2008, make: 'Honda', model: 'Civic LX' });
  });

  it('flags missing required values, sheet duplicates, and inventory duplicates', () => {
    const parsed = parseVisionLogSheetPayload({
      rows: [
        { stockNumber: '2001', year: 2010, make: 'Honda', model: 'Civic', vinLast6: '109186', condition: 'yard', seller: 'A', paymentMethod: 'Cash', confidence: 0.9 },
        { stockNumber: '2001', year: 2012, make: 'Ford', model: 'Focus', vinLast6: '209182', condition: 'crush', seller: 'B', paymentMethod: 'Zelle', confidence: 0.4 },
        { stockNumber: '', year: null, make: '', model: '', condition: '', confidence: 0.2 },
      ],
    }, 1);
    const reviewed = applyDuplicateFlags(parsed, ['1999']);
    expect(reviewed[0].duplicateOnSheet).toBe(true);
    expect(reviewed[1].flags).toContain('Low overall confidence');
    expect(reviewed[2].flags).toEqual(expect.arrayContaining(['Missing stock number', 'Missing make']));
    expect(reviewed.every((row) => !rowIsImportable(row) || row.stockNumber === 'never')).toBe(true);

    const existing = applyDuplicateFlags(parseVisionLogSheetPayload([{ stockNumber: '1999', year: 2008, make: 'Ford', model: 'F-150', condition: 'yard', vinLast6: 'A10291', seller: 'Yard', paymentMethod: 'Cash', confidence: 0.95 }], 1), ['1999']);
    expect(existing[0].duplicateExisting).toBe(true);
    expect(rowIsImportable(existing[0])).toBe(false);
  });

  it('maps Yard / Crush / Hold onto inventory status and public visibility', () => {
    expect(mapLogConditionToStatus('yard')).toBe('AVAILABLE');
    expect(mapLogConditionToStatus('crush')).toBe('CRUSHED');
    expect(mapLogConditionToStatus('hold')).toBe('PENDING');
    expect(isPublicYardVehicle({ status: 'AVAILABLE', logCondition: 'yard' })).toBe(true);
    expect(isPublicYardVehicle({ status: 'CRUSHED', logCondition: 'crush' })).toBe(false);
    expect(isPublicYardVehicle({ status: 'PENDING', logCondition: 'crush' })).toBe(false);
    expect(isPublicYardVehicle({ status: 'PENDING', logCondition: 'hold' })).toBe(false);
    expect(isPublicYardVehicle({ status: 'PENDING' })).toBe(true);
  });
});
