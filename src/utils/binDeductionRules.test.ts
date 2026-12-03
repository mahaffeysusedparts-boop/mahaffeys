import { describe, it, expect } from 'vitest';
import { DEFAULT_BIN_CATALOG, STARTER_BIN_PRESETS, STARTER_PRESET_VERSION } from '../types/binDeductions';
import { binCatalogSchema, binSubmissionSchema, createBinPreset, mergeStarterPresets, parsePounds, resolveBinSelections, stepPounds } from './binDeductionRules';
import { validatedItemBreakdown, validatedBreakdown } from './weighingContract';
describe('bin item deduction contract', () => {
  it('preserves real captures and replaces percentages with item pounds', () => {
    const items = resolveBinSelections(DEFAULT_BIN_CATALOG, [{itemId:'tire',quantity:2},{itemId:'tanks',quantity:2},{itemId:'dirt',quantity:3},{itemId:'fluids',quantity:2,poundsPerUnit:50}]);
    expect(validatedItemBreakdown(5000,3000,items,0.1)).toEqual({grossWeight:5000,tareWeight:3000,netWeight:2000,deductionPercent:0,deductionLbs:815,billableWeight:1185,ratePerLb:0.1,lineTotal:118.5});
    expect(validatedBreakdown(100,0,10,1).billableWeight).toBe(90);
  });
  it.each([5,50])('accepts fluid boundary %s', poundsPerUnit => expect(resolveBinSelections(DEFAULT_BIN_CATALOG,[{itemId:'fluids',quantity:2,poundsPerUnit}])[0].poundsPerUnit).toBe(poundsPerUnit));
  it.each([-1,0,0.5,Infinity,10001])('rejects quantity %s', quantity => expect(() => resolveBinSelections(DEFAULT_BIN_CATALOG,[{itemId:'tire',quantity}])).toThrow());
  it.each([4.99,50.01,NaN,Infinity])('rejects fluid pounds %s', poundsPerUnit => expect(() => resolveBinSelections(DEFAULT_BIN_CATALOG,[{itemId:'fluids',quantity:1,poundsPerUnit}])).toThrow());
  it('rejects fixed tampering, duplicate or disabled selections', () => {
    expect(() => resolveBinSelections(DEFAULT_BIN_CATALOG,[{itemId:'tire',quantity:1,poundsPerUnit:1}])).toThrow();
    expect(() => resolveBinSelections(DEFAULT_BIN_CATALOG,[{itemId:'tire',quantity:1},{itemId:'tire',quantity:2}])).toThrow();
    expect(() => resolveBinSelections({...DEFAULT_BIN_CATALOG,items:DEFAULT_BIN_CATALOG.items.map(item=>({...item,enabled:false}))},[{itemId:'tire',quantity:1}])).toThrow();
  });
  it('rounds once to tenths and money to cents; rejects excessive totals', () => {
    expect(validatedItemBreakdown(100,0,[{quantity:3,poundsPerUnit:5.05}],0.15)).toMatchObject({deductionLbs:15.2,billableWeight:84.8,lineTotal:12.72});
    expect(() => validatedItemBreakdown(100,0,[{quantity:1,poundsPerUnit:150}],1)).toThrow('exceed');
    expect(validatedItemBreakdown(100,0,[],1).billableWeight).toBe(100);
  });
  it('strictly rejects injected fields, duplicate IDs and invalid policy', () => {
    expect(binSubmissionSchema.safeParse({cycleId:'00000000-0000-4000-8000-000000000001',expectedRevision:0,catalogRevision:1,selections:[],ticket:{finalPayout:99}}).success).toBe(false);
    expect(binCatalogSchema.safeParse({...DEFAULT_BIN_CATALOG,items:[DEFAULT_BIN_CATALOG.items[0],DEFAULT_BIN_CATALOG.items[0]]}).success).toBe(false);
    expect(binCatalogSchema.safeParse({revision:1,items:[{id:'fluids',name:'Fluids',enabled:true,mode:'RANGED',minPounds:50,maxPounds:5}]}).success).toBe(false);
    expect(binCatalogSchema.safeParse({revision:1,items:[{id:'fixed',name:'Fixed',enabled:true,mode:'FIXED',pounds:NaN}]}).success).toBe(false);
    expect(binCatalogSchema.safeParse(DEFAULT_BIN_CATALOG).success).toBe(true);
    expect(binCatalogSchema.safeParse({...DEFAULT_BIN_CATALOG, surprise:true}).success).toBe(false);
  });
  it('keeps the original yard weights and labels starter containers as estimates', () => {
    expect(DEFAULT_BIN_CATALOG.items.find(item => item.id === 'tire')).toMatchObject({ name: 'Tire', mode: 'FIXED', pounds: 150 });
    expect(DEFAULT_BIN_CATALOG.items.find(item => item.id === 'fluids')).toMatchObject({ mode: 'RANGED', minPounds: 5, maxPounds: 50 });
    expect(DEFAULT_BIN_CATALOG.items.find(item => item.id === 'dirt')).toMatchObject({ pounds: 5 });
    expect(DEFAULT_BIN_CATALOG.items.find(item => item.id === 'tanks')).toMatchObject({ pounds: 200 });
    expect(DEFAULT_BIN_CATALOG.starterPresetsVersion).toBe(STARTER_PRESET_VERSION);
    for (const preset of STARTER_BIN_PRESETS) {
      expect(preset.estimate).toBe(true);
      expect(preset.mode === 'FIXED' && preset.pounds > 0).toBe(true);
      expect(DEFAULT_BIN_CATALOG.items).toContainEqual(preset);
    }
  });
  it('adds missing starter presets without changing or restoring saved deduction values', () => {
    const saved = { revision: 4, items: [
      { id: 'tire', name: 'Yard tire', enabled: false, mode: 'FIXED' as const, pounds: 150 },
      { id: 'gaylord', name: 'Our gaylord', enabled: true, mode: 'FIXED' as const, pounds: 12 },
      { id: 'fluids', name: 'Fluids & Hazardous Liquids', enabled: true, mode: 'RANGED' as const, minPounds: 5, maxPounds: 50 },
    ] };
    const first = mergeStarterPresets(saved);
    expect(first.changed).toBe(true);
    expect(first.added).toBe(STARTER_BIN_PRESETS.length - 1);
    expect(first.catalog.items.slice(0, 3)).toEqual(saved.items);
    expect(first.catalog.items.filter(item => item.id === 'gaylord')).toEqual([saved.items[1]]);
    expect(first.catalog.starterPresetsVersion).toBe(STARTER_PRESET_VERSION);
    expect(saved.items[0].pounds).toBe(150);
    const removed = { ...first.catalog, items: first.catalog.items.filter(item => item.id !== 'steel-drum-55') };
    const second = mergeStarterPresets(removed);
    expect(second.changed).toBe(false);
    expect(second.catalog.items.some(item => item.id === 'steel-drum-55')).toBe(false);
    expect(mergeStarterPresets(DEFAULT_BIN_CATALOG)).toMatchObject({ changed: false, added: 0 });
  });
  it('steps and parses pound edits inside the supported range', () => {
    expect(stepPounds(40, 1)).toBe(41);
    expect(stepPounds(40, -10)).toBe(30);
    expect(stepPounds(5, -10)).toBe(1);
    expect(stepPounds(0.4, -1)).toBe(0.000001);
    expect(stepPounds(2, -10, true)).toBe(0);
    expect(parsePounds('175')).toBe(175);
    expect(parsePounds('0')).toBeNull();
    expect(parsePounds('0', true)).toBe(0);
    expect(parsePounds('nope')).toBeNull();
    expect(createBinPreset(['item-1']).id).toMatch(/^[a-z][a-z0-9-]{0,79}$/);
  });
});
