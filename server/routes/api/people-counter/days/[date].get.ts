import { defineHandler } from 'nitro';
import { createError, getRouterParam } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { listDays, peopleCounterEnabled, syncWorkerDays } from '../../../../utils/peopleCounter';

export default defineHandler(async (event) => {
  await requireUser(event);
  const date = getRouterParam(event, 'date') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw createError({ statusCode: 400, statusMessage: 'Use a YYYY-MM-DD date' });
  if (peopleCounterEnabled()) {
    try { await syncWorkerDays(); } catch { /* last stored counts still return */ }
  }
  return { enabled: peopleCounterEnabled(), date, days: await listDays(date, date) };
});
