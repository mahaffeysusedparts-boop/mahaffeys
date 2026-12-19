import { randomUUID } from 'node:crypto';
import { createError } from 'nitro/h3';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import type { PublicUser } from './auth';
import { putState } from './financialState';
import { readYardVehicles } from './yardVehicles';
import { recordVehicleChanges } from './vehicleActivity';
import { computeHoldUntilForIntake, isCrushLocked } from '../../src/utils/holdUtils';
import {
  applyDuplicateFlags,
  existingStockNumbersFromVehicles,
  logSheetDateToIso,
  mapLogConditionToStatus,
  normalizeStockNumber,
  reviewLogSheetRow,
  sectionForVehicleMake,
  vehicleVinFromLogRow,
} from '../../src/utils/vehicleLogSheet';
import type { ParsedLogSheetRow } from '../../src/types/vehicleLogSheet';
import type { PullYardVehicle } from '../../src/types/scrap';

export const logSheetRowSchema = z.object({
  id: z.string().min(1).max(80),
  page: z.number().int().min(1).max(20).default(1),
  stockNumber: z.string().max(40),
  dateIn: z.string().max(40),
  year: z.number().int().nullable(),
  make: z.string().max(80),
  model: z.string().max(80),
  vinLast6: z.string().max(12),
  condition: z.enum(['yard', 'front', 'crush', 'hold', '']),
  seller: z.string().max(200),
  paymentMethod: z.string().max(80),
  confidence: z.number().min(0).max(1).default(1),
  fieldConfidence: z.record(z.number()).default({}),
  flags: z.array(z.string()).default([]),
  include: z.boolean(),
  duplicateExisting: z.boolean().default(false),
  duplicateOnSheet: z.boolean().default(false),
}).strict();

export const logSheetImportSchema = z.object({
  rows: z.array(logSheetRowSchema).min(1).max(500),
}).strict();

export function buildVehicleFromLogRow(row: ParsedLogSheetRow, user: PublicUser, settings: { crushHoldEnabled?: boolean; crushHoldDays?: number }): PullYardVehicle {
  const reviewed = reviewLogSheetRow(row);
  if (!reviewed.condition || !reviewed.year) throw createError({ statusCode: 400, statusMessage: `Stock ${reviewed.stockNumber || '(missing)'} is missing required year or condition.` });
  const dateSetInYard = logSheetDateToIso(reviewed.dateIn);
  const holdOptions = { enabled: settings.crushHoldEnabled !== false, crushHoldDays: settings.crushHoldDays ?? 30 };
  const holdUntil = computeHoldUntilForIntake(new Date(dateSetInYard), holdOptions) ?? undefined;
  let status = mapLogConditionToStatus(reviewed.condition);
  let holdOverride: PullYardVehicle['holdOverride'];
  const notes: string[] = [`Imported from paper inventory log${reviewed.page ? ` · page ${reviewed.page}` : ''}.`];
  if (reviewed.condition === 'crush' && isCrushLocked({ holdUntil, startDateFallback: dateSetInYard }, new Date(), holdOptions)) {
    if (user.role === 'admin') {
      holdOverride = { by: user.fullName, at: new Date().toISOString(), reason: 'Imported from paper log as Crush' };
    } else {
      status = 'PENDING';
      notes.push('Paper log marked Crush, but the title-hold window is still active. An administrator must crush this vehicle.');
    }
  }
  if (reviewed.condition === 'hold') notes.push('Paper log marked Hold. Hidden from the public pull-a-part inventory.');
  if (reviewed.condition === 'front') notes.push('Paper log marked Front. Hidden from the public pull-a-part inventory.');
  return {
    id: `veh-log-${randomUUID()}`,
    section: sectionForVehicleMake(reviewed.make),
    year: reviewed.year,
    make: reviewed.make,
    model: reviewed.model || 'Unknown',
    color: 'Unknown',
    vin: vehicleVinFromLogRow(reviewed),
    vinLast6: reviewed.vinLast6 || undefined,
    stockNumber: reviewed.stockNumber,
    paymentMethod: reviewed.paymentMethod || undefined,
    logCondition: reviewed.condition,
    dateSetInYard,
    status,
    holdUntil,
    holdOverride,
    partsRemaining: ['Engine', 'Transmission', 'Doors', 'Wheels', 'Fenders'],
    purchasePrice: undefined,
    originSource: reviewed.seller || undefined,
    notes: notes.join(' '),
    dismantlingLog: { catalyticConvertersRemoved: 0, wheelsRemoved: 0, gasDrained: false, oilDrained: false },
  };
}

export async function importLogSheetRows(client: PoolClient, rows: ParsedLogSheetRow[], user: PublicUser) {
  const state = await readYardVehicles(client);
  const existing = existingStockNumbersFromVehicles(state.vehicles);
  const reviewed = applyDuplicateFlags(rows.map((row) => ({ ...row, include: row.include !== false })), existing);
  const selected = reviewed.filter((row, index) => rows[index]?.include !== false);
  if (!selected.length) throw createError({ statusCode: 400, statusMessage: 'Select at least one reviewed row to import.' });
  const blocked = selected.filter((row) => row.duplicateExisting || row.duplicateOnSheet || !row.stockNumber || !row.year || !row.make || !row.condition);
  if (blocked.length) throw createError({ statusCode: 409, statusMessage: `Cannot import ${blocked.map((row) => row.stockNumber || 'a row').join(', ')}. Fix missing fields or duplicate stock numbers first.` });
  const seen = new Set(existing.map(normalizeStockNumber));
  const imported: PullYardVehicle[] = [];
  for (const row of selected) {
    const stock = normalizeStockNumber(row.stockNumber);
    if (seen.has(stock)) throw createError({ statusCode: 409, statusMessage: `Stock number ${row.stockNumber} is already in inventory.` });
    seen.add(stock);
    imported.push(recordVehicleChanges(undefined, buildVehicleFromLogRow(row, user, state.settings), user.fullName));
  }
  const stored = [...imported, ...state.stored];
  await putState(client, 'mahaffeys_pull_yard_vehicles', stored, user.id);
  return { imported, vehicles: (await readYardVehicles(client)).vehicles, skipped: rows.filter((row) => row.include === false).length };
}
