import { defineHandler } from 'nitro';
import { createError, getQuery } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { listDays, peopleCounterEnabled, syncWorkerDays } from '../../../utils/peopleCounter';
import { yardDate } from '../../../../src/utils/yardDates';

/** Authenticated daily counts for both cameras. End-of-day summaries can read this later. */
export default defineHandler(async (event) => {
  await requireUser(event);
  const query = getQuery(event);
  const today = yardDate(new Date());
  const from = typeof query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : today;
  const to = typeof query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : today;
  if (from > to) throw createError({ statusCode: 400, statusMessage: 'The start date must be on or before the end date' });
  if (peopleCounterEnabled()) {
    try { await syncWorkerDays(); } catch { /* last stored counts still return */ }
  }
  return { enabled: peopleCounterEnabled(), from, to, days: await listDays(from, to) };
});
