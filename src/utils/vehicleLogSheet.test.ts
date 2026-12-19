import { describe, expect, it } from 'vitest';
import {
  applyDuplicateFlags,
  expandLogSheetYear,
  isPublicYardVehicle,
  mapLogConditionToStatus,
  normalizeMakeModel,
  normalizeVinLast6,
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

  it('parses Jackson handwritten sheet columns, 2-digit years, implied makes, and free-text payment', () => {
    expect(expandLogSheetYear(89)).toBe(1989);
    expect(expandLogSheetYear('77')).toBe(1977);
    expect(expandLogSheetYear('00')).toBe(2000);
    expect(expandLogSheetYear('17')).toBe(2017);
    expect(normalizeMakeModel('F-150')).toEqual({ make: 'Ford', model: 'F-150' });
    expect(normalizeMakeModel('Transit Connect')).toEqual({ make: 'Ford', model: 'Transit Connect' });
    expect(normalizeMakeModel('S10 Chevy')).toEqual({ make: 'Chevrolet', model: 'S10' });
    expect(normalizeMakeModel('Buick')).toEqual({ make: 'Buick', model: '' });
    expect(normalizeMakeModel('Catillac Brougham')).toEqual({ make: 'Cadillac', model: 'Brougham' });
    expect(normalizeVinLast6('N/A')).toBe('');
    expect(parseLogSheetCondition('Front')).toBe('front');

    const rows = parseLogSheetLines([
      { page: 1, text: 'STICKER#  DATE  YR  MAKE/MODEL  VIN (6)  CONDITION  PUR FROM  PYMT CASH/CHK' },
      { page: 1, text: '4412\t03-18-26\t89\tF-150\tA10291\tYard\tShannon\tCK 1734' },
      { page: 1, text: '4413\t03-19-26\t77\tS10 Chevy\tN/A\tFront\tCounty\tBB' },
      { page: 1, text: '4414\t04-01-26\t00\tBuick\t\tHold\tWest Tow\tFree' },
      { page: 1, text: '4415\t04-02-26\t17\tCatillac Brougham\t123456\t\tJohn\tCK 1735' },
      { page: 1, text: '4416\t04-03-26\t12\tTransit Connect\tN/A\tCrush\tEast\tCash' },
    ]);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ stockNumber: '4412', dateIn: '2026-03-18', year: 1989, make: 'Ford', model: 'F-150', vinLast6: 'A10291', condition: 'yard', seller: 'Shannon', paymentMethod: 'CK 1734' });
    expect(rows[1]).toMatchObject({ stockNumber: '4413', year: 1977, make: 'Chevrolet', model: 'S10', vinLast6: '', condition: 'front', paymentMethod: 'BB' });
    expect(rows[2]).toMatchObject({ stockNumber: '4414', year: 2000, make: 'Buick', model: '', condition: 'hold', paymentMethod: 'Free' });
    expect(rows[3].flags).toContain('Missing condition (Yard / Front / Crush / Hold)');
    expect(rowIsImportable(rows[3])).toBe(false);
    expect(rows[4]).toMatchObject({ make: 'Ford', model: 'Transit Connect', vinLast6: '', condition: 'crush' });
    expect(rowIsImportable({ ...rows[1], include: true })).toBe(true);
  });

  it('normalizes handwritten condition and date variants', () => {
    expect(parseLogSheetCondition('CRUSHED')).toBe('crush');
    expect(parseLogSheetCondition('Hold')).toBe('hold');
    expect(parseLogSheetDate('3/4/26')).toBe('2026-03-04');
    expect(parseLogSheetDate('03-18-26')).toBe('2026-03-18');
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

    const blankVins = applyDuplicateFlags(parseVisionLogSheetPayload([
      { stockNumber: '3001', year: 89, make: 'Ford', model: 'F-150', vinLast6: 'N/A', condition: 'yard', seller: 'A', paymentMethod: 'CK', confidence: 0.9 },
      { stockNumber: '3002', year: 77, make: 'Buick', model: '', vinLast6: '', condition: 'front', seller: 'B', paymentMethod: 'BB', confidence: 0.9 },
    ], 1), []);
    expect(blankVins.every((row) => !row.duplicateOnSheet && row.vinLast6 === '')).toBe(true);
    expect(blankVins.every((row) => rowIsImportable(row))).toBe(true);
  });

  it('maps Yard / Front / Crush / Hold onto inventory status and public visibility', () => {
    expect(mapLogConditionToStatus('yard')).toBe('AVAILABLE');
    expect(mapLogConditionToStatus('front')).toBe('PENDING');
    expect(mapLogConditionToStatus('crush')).toBe('CRUSHED');
    expect(mapLogConditionToStatus('hold')).toBe('PENDING');
    expect(isPublicYardVehicle({ status: 'AVAILABLE', logCondition: 'yard' })).toBe(true);
    expect(isPublicYardVehicle({ status: 'AVAILABLE' })).toBe(true);
    expect(isPublicYardVehicle({ status: 'PENDING', logCondition: 'front' })).toBe(false);
    expect(isPublicYardVehicle({ status: 'CRUSHED', logCondition: 'crush' })).toBe(false);
    expect(isPublicYardVehicle({ status: 'PENDING', logCondition: 'crush' })).toBe(false);
    expect(isPublicYardVehicle({ status: 'PENDING', logCondition: 'hold' })).toBe(false);
    expect(isPublicYardVehicle({ status: 'PENDING' })).toBe(false);
  });
});
