import { z } from 'zod';
import { STARTER_BIN_PRESETS, STARTER_PRESET_VERSION, type BinDeductionCatalog, type BinDeductionItem, type BinSelection } from '../types/binDeductions';
import { itemDeductionTotal } from './weighingContract';
const positive = z.number().finite().min(0.000001).max(1000000).refine(value => Number(value.toFixed(6)) === value, 'Weights support at most six decimal places');
const base = { id: z.string().regex(/^[a-z][a-z0-9-]{0,79}$/), name: z.string().trim().min(1).max(160), enabled: z.boolean(), estimate: z.boolean().optional() };
export const binCatalogSchema = z.object({
  revision: z.number().int().positive(),
  starterPresetsVersion: z.number().int().nonnegative().optional(),
  items: z.array(z.discriminatedUnion('mode', [
    z.object({ ...base, mode: z.literal('FIXED'), pounds: positive }).strict(),
    z.object({ ...base, mode: z.literal('RANGED'), minPounds: positive, maxPounds: positive }).strict(),
  ])).min(1).max(100),
}).strict().superRefine((catalog, ctx) => {
  if (new Set(catalog.items.map(item => item.id)).size !== catalog.items.length) ctx.addIssue({ code: 'custom', message: 'Item IDs must be unique' });
  if (catalog.items.some(item => item.mode === 'RANGED' && item.minPounds > item.maxPounds)) ctx.addIssue({ code: 'custom', message: 'Minimum pounds must not exceed maximum' });
});
export const binSubmissionSchema = z.object({ cycleId: z.string().uuid(), expectedRevision: z.number().int().nonnegative(), catalogRevision: z.number().int().positive(),
  selections: z.array(z.object({ itemId: z.string().max(80), quantity: z.number().int().positive().max(10000), poundsPerUnit: positive.optional() }).strict()).max(100),
}).strict();
export function resolveBinSelections(catalog: BinDeductionCatalog, selections: BinSelection[]) {
  if (new Set(selections.map(item => item.itemId)).size !== selections.length) throw new Error('Duplicate deduction item');
  return selections.map(selection => {
    const item = catalog.items.find(item => item.id === selection.itemId && item.enabled);
    if (!item || !Number.isInteger(selection.quantity) || selection.quantity <= 0 || selection.quantity > 10000) throw new Error('Invalid item or quantity');
    const poundsPerUnit = item.mode === 'FIXED' ? item.pounds : selection.poundsPerUnit;
    if (item.mode === 'FIXED' && selection.poundsPerUnit !== undefined) throw new Error('Fixed weights cannot be supplied by employee');
    if (poundsPerUnit === undefined || !Number.isFinite(poundsPerUnit) || (item.mode === 'RANGED' && (poundsPerUnit < item.minPounds || poundsPerUnit > item.maxPounds))) throw new Error('Pounds per unit outside allowed range');
    return { itemId: item.id, name: item.name, quantity: selection.quantity, poundsPerUnit };
  });
}

/** Append missing starter presets once. Existing ids, names, and weights are copied through unchanged. */
export function mergeStarterPresets(catalog: BinDeductionCatalog): { catalog: BinDeductionCatalog; changed: boolean; added: number } {
  if ((catalog.starterPresetsVersion ?? 0) >= STARTER_PRESET_VERSION) return { catalog, changed: false, added: 0 };
  const seen = new Set(catalog.items.map(item => item.id));
  const additions = STARTER_BIN_PRESETS.filter(item => !seen.has(item.id)).map(item => ({ ...item }));
  return {
    changed: true,
    added: additions.length,
    catalog: {
      ...catalog,
      starterPresetsVersion: STARTER_PRESET_VERSION,
      items: [...catalog.items.map(item => ({ ...item })), ...additions],
    },
  };
}

export function formatPounds(value: number): string {
  if (!Number.isFinite(value)) return '';
  return Number(value.toFixed(6)).toString();
}

export function parsePounds(text: string, allowZero = false): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  const rounded = Number(value.toFixed(6));
  if (allowZero && rounded === 0) return 0;
  if (rounded < 0.000001 || rounded > 1000000) return null;
  return rounded;
}

export function stepPounds(value: number, delta: number, allowZero = false): number {
  const next = Number((value + delta).toFixed(6));
  const min = allowZero ? 0 : 1;
  if (next > 1000000) return 1000000;
  if (next < min) return !allowZero && value < 1 ? Math.max(0.000001, next) : min;
  return next;
}

export function createBinPreset(existingIds: readonly string[]): BinDeductionItem {
  let id = '';
  do {
    id = `item-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  } while (existingIds.includes(id));
  return { id, name: 'New item', enabled: true, mode: 'FIXED', pounds: 10, estimate: true };
}

export function presetDeductionLbs(catalog: BinDeductionCatalog, selections: BinSelection[]): number {
  if (!selections.length) return 0;
  return itemDeductionTotal(resolveBinSelections(catalog, selections));
}
