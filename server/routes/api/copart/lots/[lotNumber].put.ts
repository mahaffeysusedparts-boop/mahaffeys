import { defineHandler } from 'nitro';
import { createError, getRouterParam, readBody } from 'nitro/h3';
import { z } from 'zod';
import { requireUser } from '../../../../utils/auth';
import { auditFor, recordAudit } from '../../../../utils/audit';
import { saveCopartLot } from '../../../../utils/yardCloseoutStore';
import { isBusinessDate, normalizeVin, type LotFields } from '../../../../../src/utils/yardCloseout';

const dollars = z.number().finite().min(0).max(10_000_000);
const bodySchema = z.object({
  vin: z.string().max(32).nullable().optional(),
  year: z.number().int().min(1900).max(2100).nullable().optional(),
  make: z.string().max(120).nullable().optional(),
  model: z.string().max(120).nullable().optional(),
  saleDate: z.string().max(10).nullable().optional(),
  auctionLocation: z.string().max(120).nullable().optional(),
  status: z.string().max(80).nullable().optional(),
  runCount: z.number().int().min(0).max(1000).nullable().optional(),
  reserve: dollars.nullable().optional(),
  highBid: dollars.nullable().optional(),
  salePrice: dollars.nullable().optional(),
  copartCharges: dollars.optional(),
  towCostOverride: dollars.nullable().optional(),
}).strict();

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const lotNumber = (getRouterParam(event, 'lotNumber') ?? '').trim();
  if (!/^[A-Za-z0-9-]{1,40}$/.test(lotNumber)) throw createError({ statusCode: 400, statusMessage: 'Lot number is required' });
  const parsed = bodySchema.safeParse(await readBody(event));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Invalid Copart lot' });
  const fields: Partial<LotFields> = {};
  if ('vin' in parsed.data) fields.vin = parsed.data.vin ? normalizeVin(parsed.data.vin) : null;
  if (fields.vin && fields.vin.length < 11) throw createError({ statusCode: 400, statusMessage: 'Enter a full VIN or leave it blank' });
  if ('year' in parsed.data) fields.year = parsed.data.year ?? null;
  if ('make' in parsed.data) fields.make = parsed.data.make?.trim() || null;
  if ('model' in parsed.data) fields.model = parsed.data.model?.trim() || null;
  if ('saleDate' in parsed.data) {
    if (parsed.data.saleDate && !isBusinessDate(parsed.data.saleDate)) throw createError({ statusCode: 400, statusMessage: 'Use a YYYY-MM-DD sale date' });
    fields.saleDate = parsed.data.saleDate || null;
  }
  if ('auctionLocation' in parsed.data) fields.auctionLocation = parsed.data.auctionLocation?.trim() || null;
  if ('status' in parsed.data) fields.status = parsed.data.status?.trim() || null;
  if ('runCount' in parsed.data) fields.runCount = parsed.data.runCount ?? null;
  if ('reserve' in parsed.data) fields.reserve = parsed.data.reserve ?? null;
  if ('highBid' in parsed.data) fields.highBid = parsed.data.highBid ?? null;
  if ('salePrice' in parsed.data) fields.salePrice = parsed.data.salePrice ?? null;
  if ('copartCharges' in parsed.data) fields.copartCharges = parsed.data.copartCharges ?? 0;
  if ('towCostOverride' in parsed.data) fields.towCostOverride = parsed.data.towCostOverride ?? null;
  const lot = await saveCopartLot(lotNumber, { lotNumber, fields, extras: {} }, user);
  await recordAudit(auditFor(user, { action: 'copart.lot', entity: 'copart_lot', entityId: lotNumber, detail: { salePrice: lot.salePrice, copartCharges: lot.copartCharges, towCostOverride: lot.towCostOverride } }));
  return { lot };
});
