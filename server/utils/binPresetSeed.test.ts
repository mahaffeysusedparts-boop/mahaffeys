import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BIN_CATALOG, type BinDeductionCatalog } from '../../src/types/binDeductions';
import { seedStarterBinPresets } from './binInspections';

function memoryDatabase(initial: BinDeductionCatalog | null) {
  let catalog = initial;
  let version4 = false;
  let open = false;
  let txCatalog = catalog;
  let txVersion = version4;
  const client = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql === 'BEGIN') { open = true; txCatalog = catalog; txVersion = version4; return { rows: [] }; }
      if (sql === 'COMMIT') { if (!open) throw new Error('commit without transaction'); catalog = txCatalog; version4 = txVersion; open = false; return { rows: [] }; }
      if (sql === 'ROLLBACK') { open = false; txCatalog = catalog; txVersion = version4; return { rows: [] }; }
      if (sql.startsWith('INSERT INTO buying_price_migrations')) {
        if (txVersion) return { rows: [] };
        txVersion = true;
        return { rows: [{ version: 4 }] };
      }
      if (sql.includes('FROM bin_deduction_catalog')) return { rows: txCatalog ? [{ document: txCatalog }] : [] };
      if (sql.startsWith('INSERT INTO bin_deduction_catalog')) {
        txCatalog = JSON.parse(String(params?.[1]));
        return { rows: [] };
      }
      throw new Error(`Unexpected SQL ${sql}`);
    }),
    release: vi.fn(),
  };
  return { database: { connect: async () => client } as unknown as Pool, read: () => ({ catalog, version4 }) };
}

const legacy: BinDeductionCatalog = { revision: 3, items: [
  { id: 'dirt', name: 'Dirt, Mud, & Excessive Rust', enabled: true, mode: 'FIXED', pounds: 5 },
  { id: 'tire', name: 'Yard tire', enabled: true, mode: 'FIXED', pounds: 150 },
  { id: 'fluids', name: 'Fluids & Hazardous Liquids', enabled: true, mode: 'RANGED', minPounds: 8, maxPounds: 40 },
  { id: 'tanks', name: 'Tanks', enabled: false, mode: 'FIXED', pounds: 200 },
] };

describe('starter bin preset seed', () => {
  it('appends estimates to a saved catalog and leaves every existing deduction value alone', async () => {
    const db = memoryDatabase(legacy);
    await seedStarterBinPresets(db.database);
    const saved = db.read().catalog;
    expect(saved?.revision).toBe(4);
    expect(saved?.items.slice(0, 4)).toEqual(legacy.items);
    expect(saved?.items.find(item => item.id === 'steel-drum-55')).toMatchObject({ pounds: 40, estimate: true });
    expect(saved?.starterPresetsVersion).toBe(1);
    expect(db.read().version4).toBe(true);
    await seedStarterBinPresets(db.database);
    expect(db.read().catalog?.revision).toBe(4);
    const removed = { ...saved!, items: saved!.items.filter(item => item.id !== 'steel-drum-55') };
    const again = memoryDatabase(removed);
    again.read();
    await seedStarterBinPresets(again.database);
    expect(again.read().catalog?.items.some(item => item.id === 'steel-drum-55')).toBe(false);
    expect(again.read().catalog?.revision).toBe(4);
  });

  it('does not write another revision when the catalog was already seeded', async () => {
    const db = memoryDatabase(DEFAULT_BIN_CATALOG);
    await seedStarterBinPresets(db.database);
    expect(db.read().catalog).toEqual(DEFAULT_BIN_CATALOG);
    expect(db.read().version4).toBe(true);
  });

  it('rolls back and retries later when the saved catalog cannot be read', async () => {
    const db = memoryDatabase({ revision: 1, items: [{ id: 'bad', name: 'Bad', enabled: true, mode: 'FIXED', pounds: Number.NaN }] });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await seedStarterBinPresets(db.database);
    expect(db.read().version4).toBe(false);
    expect(db.read().catalog?.revision).toBe(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
