import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeDatabase, query } from './db';
import {
  applyMaterialBinWeight,
  correctMaterialBin,
  createMaterialBin,
  getMaterialBinByCode,
  listMaterialBinEvents,
  listMaterialBins,
  setMaterialBinArchived,
  updateMaterialBin,
} from './materialBins';
import type { PublicUser } from './auth';

let directory: string | undefined;

const admin: PublicUser = {
  id: 'usr-admin',
  fullName: 'Yard Admin',
  username: 'admin',
  role: 'admin',
  status: 'approved',
  createdAt: '2026-12-30T00:00:00.000Z',
};
const staff: PublicUser = { ...admin, id: 'usr-staff', fullName: 'Scale Tech', username: 'scale', role: 'scale_operator' };

afterEach(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

async function openPreview() {
  directory = await mkdtemp(join(tmpdir(), 'mahaffeys-bins-'));
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('NITRO_PREVIEW_DATA_DIR', join(directory, 'local-preview'));
  await query(
    `INSERT INTO app_state(key, value, updated_at) VALUES ('mahaffeys_metals', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [JSON.stringify([{ id: 'cu1', name: 'Copper #1', category: 'Non-Ferrous', code: 'CU1', ratePerLb: 3.2, description: '' }])],
  );
}

describe('material bins', () => {
  it('lets an admin create a bin and keeps the QR code after a rename', async () => {
    await openPreview();
    const created = await createMaterialBin({ name: 'Copper #1 bin A', materialId: 'cu1', location: 'Pad 2' }, admin);
    expect(created.code).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{10}$/);
    const renamed = await updateMaterialBin(created.code, { name: 'Copper east' }, admin);
    expect(renamed.code).toBe(created.code);
    expect(renamed.name).toBe('Copper east');
    expect((await getMaterialBinByCode(created.code)).name).toBe('Copper east');
  });

  it('lets staff add, remove, and set weight and writes an audit line for each change', async () => {
    await openPreview();
    const created = await createMaterialBin({ name: 'Copper #1 bin A', materialId: 'cu1' }, admin);
    await applyMaterialBinWeight(created.code, { action: 'ADD', amountLbs: 120.4, note: 'Bought from Jones' }, staff);
    await applyMaterialBinWeight(created.code, { action: 'REMOVE', amountLbs: 20 }, staff);
    const set = await applyMaterialBinWeight(created.code, { action: 'SET', amountLbs: 95.5 }, staff);
    expect(set.bin.currentLbs).toBe(95.5);
    const events = await listMaterialBinEvents(created.id);
    expect(events.map((event) => event.action)).toEqual(['SET', 'REMOVE', 'ADD', 'CREATED']);
    expect(events[2]).toMatchObject({ actorName: 'Scale Tech', amountLbs: 120.4, beforeLbs: 0, afterLbs: 120.4, note: 'Bought from Jones' });
  });

  it('warns instead of going negative unless an administrator confirms', async () => {
    await openPreview();
    const created = await createMaterialBin({ name: 'Copper #1 bin A', materialId: 'cu1' }, admin);
    await applyMaterialBinWeight(created.code, { action: 'ADD', amountLbs: 10 }, staff);
    await expect(applyMaterialBinWeight(created.code, { action: 'REMOVE', amountLbs: 12 }, staff)).rejects.toMatchObject({ statusCode: 409 });
    await expect(applyMaterialBinWeight(created.code, { action: 'REMOVE', amountLbs: 12 }, admin)).rejects.toMatchObject({ statusCode: 409 });
    const confirmed = await applyMaterialBinWeight(created.code, { action: 'REMOVE', amountLbs: 12, confirmNegative: true }, admin);
    expect(confirmed.bin.currentLbs).toBe(-2);
  });

  it('blocks staff from creating bins or rewriting history, and makes archived bins read-only', async () => {
    await openPreview();
    await expect(createMaterialBin({ name: 'Nope', materialId: 'cu1' }, staff)).rejects.toMatchObject({ statusCode: 403 });
    const created = await createMaterialBin({ name: 'Copper #1 bin A', materialId: 'cu1' }, admin);
    const added = await applyMaterialBinWeight(created.code, { action: 'ADD', amountLbs: 40 }, staff);
    await expect(correctMaterialBin(created.code, { eventId: added.event.id, note: 'oops' }, staff)).rejects.toMatchObject({ statusCode: 403 });
    const corrected = await correctMaterialBin(created.code, { eventId: added.event.id, note: 'Ticket was entered twice' }, admin);
    expect(corrected.bin.currentLbs).toBe(0);
    expect(corrected.event.action).toBe('CORRECT');
    expect(corrected.event.correctsEventId).toBe(added.event.id);
    await setMaterialBinArchived(created.code, true, admin);
    await expect(applyMaterialBinWeight(created.code, { action: 'ADD', amountLbs: 5 }, staff)).rejects.toMatchObject({ statusCode: 409 });
    expect((await listMaterialBins(false)).some((bin) => bin.id === created.id)).toBe(false);
    expect((await listMaterialBins(true)).some((bin) => bin.id === created.id)).toBe(true);
  });
});
