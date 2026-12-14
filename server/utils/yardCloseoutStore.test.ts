import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { closeDatabase, query, withTransaction } from './db';
import { putState } from './financialState';
import { getCopart, getEndOfDay, importCopartLots, listEndOfDay, readCloseoutSnapshot, saveEndOfDay } from './yardCloseoutStore';

let directory: string | undefined;
const manager = { id: 'mgr', fullName: 'Ada Manager', role: 'yard_manager' };
const editor = { id: 'bob', fullName: 'Bob Manager', role: 'admin' };

afterEach(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

async function preview() {
  directory = await mkdtemp(join(tmpdir(), 'mahaffeys-closeout-'));
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('NITRO_PREVIEW_DATA_DIR', join(directory, 'local-preview'));
  await query(
    `INSERT INTO users (id, full_name, username, password_hash, role, status, created_at) VALUES
      ('mgr', 'Ada Manager', 'ada', 'x', 'yard_manager', 'approved', NOW()),
      ('bob', 'Bob Manager', 'bob', 'x', 'admin', 'approved', NOW())`,
  );
}

test('end of day is one row per date, keeps who entered it, and rejects employees', async () => {
  await preview();
  await expect(saveEndOfDay('2026-01-02', { junkyardSales: 10, customerCount: 1 }, { id: 'emp', fullName: 'Eve', role: 'yard_employee' })).rejects.toMatchObject({ statusCode: 403 });
  const first = await saveEndOfDay('2026-01-02', { junkyardSales: 200, customerCount: 4, notes: 'busy' }, manager);
  const second = await saveEndOfDay('2026-01-02', { junkyardSales: 220, customerCount: 5, notes: 'revised' }, editor);
  expect(second.entry.enteredByName).toBe('Ada Manager');
  expect(second.entry.enteredAt).toBe(first.entry.enteredAt);
  expect(second.entry.updatedByName).toBe('Bob Manager');
  expect(second.entry.junkyardSales).toBe(220);
  expect(await listEndOfDay()).toHaveLength(1);
}, 60000);

test('copart import upserts by lot number and close-out profit is readable from state', async () => {
  await preview();
  await withTransaction(async (client) => {
    await putState(client, 'mahaffeys_tickets', [
      { status: 'COMPLETED', createdAt: '2026-01-02T04:30:00Z', finalPayout: 100, payoutMethod: 'Cash', buying: { payment: { paidAt: '2026-01-02T05:30:00Z', method: 'Check' } } },
      { status: 'COMPLETED', createdAt: '2026-01-02T15:00:00Z', finalPayout: 40, payoutMethod: 'Cash' },
      { status: 'VOIDED', createdAt: '2026-01-02T15:00:00Z', finalPayout: 999, payoutMethod: 'Cash' },
    ], 'mgr');
    await putState(client, 'mahaffeys_shipments', [
      { status: 'SETTLED', settlement: { settledAt: '2026-01-02T18:00:00Z', amountPaid: 500 } },
    ], 'mgr');
    await putState(client, 'mahaffeys_pull_yard_vehicles', [
      { id: 'car-1', vin: '1HGCM82633A004352', year: 2003, make: 'Honda', model: 'Accord', status: 'AVAILABLE', purchasePrice: 250 },
    ], 'mgr');
  });
  const csv = 'Lot Number,VIN,Year,Make,Model,Sale Date,Location,Status,Sale Price,Seller Fees,Unknown Col\n55,1hgcm82633a004352,2003,Honda,Accord,1/2/2026,SC-Columbia,Sold,1000,100,kept\n';
  const imported = await importCopartLots(csv, manager);
  expect(imported).toMatchObject({ inserted: 1, updated: 0, skipped: [] });
  const again = await importCopartLots({ lots: [{ lotNumber: '55', salePrice: 1100, status: 'Sold', saleDate: '2026-01-02' }] }, manager);
  expect(again).toMatchObject({ inserted: 0, updated: 1 });
  const priced = await getCopart();
  expect(priced.lots[0]).toMatchObject({ lotNumber: '55', salePrice: 1100, copartCharges: 100, towCost: 210, net: 790, saleVersusCost: 850 });
  expect(priced.lots[0].extras['Unknown Col']).toBe('kept');
  expect(priced.lots[0].vehicle?.purchasePrice).toBe(250);
  await saveEndOfDay('2026-01-02', { junkyardSales: 200, customerCount: 4 }, manager);
  const beforeImportTouch = await getEndOfDay('2026-01-02');
  await importCopartLots({ lots: [{ lotNumber: '56', status: 'Awaiting Sale', auctionLocation: 'SC-Columbia' }] }, manager);
  const afterImportTouch = await getEndOfDay('2026-01-02');
  expect(afterImportTouch.entry?.updatedAt).toBe(beforeImportTouch.entry?.updatedAt);
  const day = afterImportTouch;
  expect(day.closeout.scalePayouts).toMatchObject({ cash: 40, check: 100, total: 140 });
  expect(day.closeout.copartNet).toBe(790);
  expect(day.closeout.millPayments).toBe(500);
  expect(day.closeout.averageSpentPerCustomer).toBe(50);
  expect(day.closeout.profit).toBe(200 + 790 + 500 - 140);
  const snapshot = await readCloseoutSnapshot();
  expect(snapshot.mahaffeys_end_of_day).toHaveLength(1);
  expect(snapshot.mahaffeys_copart_lots).toHaveLength(2);
  expect(snapshot.mahaffeys_copart_settings.sellerAccount).toBe('HJB3');
  await query('DELETE FROM end_of_day_entries');
  await query("UPDATE app_state SET updated_at = NOW() WHERE key = 'mahaffeys_end_of_day'");
  expect(await listEndOfDay()).toHaveLength(1);
}, 60000);
