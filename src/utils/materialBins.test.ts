import { describe, expect, it } from 'vitest';
import {
  binLabelModel,
  binPagePath,
  binQrUrl,
  formatBinTons,
  groupBinsByMaterial,
  isBinCode,
  nextBinWeight,
  parseBinWeight,
  wouldGoNegative,
  type MaterialBinRecord,
} from './materialBins';

function bin(partial: Partial<MaterialBinRecord> & Pick<MaterialBinRecord, 'id' | 'code' | 'name' | 'materialId' | 'materialName'>): MaterialBinRecord {
  return {
    location: null,
    notes: null,
    currentLbs: 0,
    archivedAt: null,
    createdAt: '2026-12-30T00:00:00.000Z',
    createdBy: 'usr-1',
    updatedAt: '2026-12-30T00:00:00.000Z',
    updatedBy: 'usr-1',
    updatedByName: 'Pat',
    ...partial,
  };
}

describe('material bin weights', () => {
  it('adds, removes, and sets pounds to one decimal', () => {
    expect(nextBinWeight('ADD', 100, 20.25)).toBe(120.3);
    expect(nextBinWeight('REMOVE', 100, 15)).toBe(85);
    expect(nextBinWeight('SET', 100, 42.2)).toBe(42.2);
    expect(parseBinWeight('18.26')).toBe(18.3);
    expect(wouldGoNegative(nextBinWeight('REMOVE', 10, 12))).toBe(true);
  });

  it('groups live bins by material and totals pounds and tons', () => {
    const groups = groupBinsByMaterial([
      bin({ id: '1', code: 'abcdefghjk', name: 'Copper B', materialId: 'cu', materialName: 'Copper #1', currentLbs: 200 }),
      bin({ id: '2', code: 'mnpqrstuvw', name: 'Copper A', materialId: 'cu', materialName: 'Copper #1', currentLbs: 50.5 }),
      bin({ id: '3', code: 'xyz2345678', name: 'Steel pile', materialId: 'st', materialName: 'Steel', currentLbs: 4000 }),
    ]);
    expect(groups.map((group) => group.materialName)).toEqual(['Copper #1', 'Steel']);
    expect(groups[0].bins.map((row) => row.name)).toEqual(['Copper A', 'Copper B']);
    expect(groups[0].totalLbs).toBe(250.5);
    expect(formatBinTons(4000)).toBe('2.00');
  });
});

describe('printed bin labels', () => {
  it('encodes a stable live-app URL from the bin code, not the bin name', () => {
    expect(isBinCode('k7m2p9xq4w')).toBe(true);
    expect(isBinCode('Copper')).toBe(false);
    expect(binPagePath('k7m2p9xq4w')).toBe('/bins/k7m2p9xq4w');
    expect(binQrUrl('k7m2p9xq4w')).toBe('https://app.mahaffeysusedparts.com/bins/k7m2p9xq4w');
    const renamed = binLabelModel({ code: 'k7m2p9xq4w', name: 'Copper #1 bin A', materialName: 'Copper #1', location: 'Pad 2' });
    const afterRename = binLabelModel({ code: 'k7m2p9xq4w', name: 'Copper east', materialName: 'Copper #1', location: 'Pad 2' });
    expect(renamed.qrUrl).toBe(afterRename.qrUrl);
    expect(renamed.materialName).toBe('Copper #1');
    expect(renamed.scanText).toBe('Scan to add / remove / set weight');
    expect(renamed.yardName).toBe("Mahaffey's Used Cars & Parts");
  });
});
