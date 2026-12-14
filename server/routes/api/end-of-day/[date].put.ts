import { defineHandler } from 'nitro';
import { createError, getRouterParam, readBody } from 'nitro/h3';
import { z } from 'zod';
import { requireUser } from '../../../utils/auth';
import { auditFor, recordAudit } from '../../../utils/audit';
import { saveEndOfDay } from '../../../utils/yardCloseoutStore';

const bodySchema = z.object({
  junkyardSales: z.number().finite().min(0).max(10_000_000),
  customerCount: z.number().int().min(0).max(100_000),
  notes: z.string().max(4000).optional(),
});

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const date = getRouterParam(event, 'date') ?? '';
  const parsed = bodySchema.safeParse(await readBody(event));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Invalid end-of-day entry' });
  const junkyardSales = parsed.data.junkyardSales;
  const customerCount = parsed.data.customerCount;
  if (typeof junkyardSales !== 'number' || typeof customerCount !== 'number') throw createError({ statusCode: 400, statusMessage: 'Enter junkyard sales and a customer count' });
  const saved = await saveEndOfDay(date, { junkyardSales, customerCount, notes: parsed.data.notes }, user);
  await recordAudit(auditFor(user, {
    action: 'end_of_day.save',
    entity: 'end_of_day',
    entityId: date,
    detail: { junkyardSales: saved.entry.junkyardSales, customerCount: saved.entry.customerCount },
  }));
  return saved;
});
