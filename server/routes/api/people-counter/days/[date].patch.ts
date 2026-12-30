import { defineHandler } from 'nitro';
import { createError, getRouterParam, readBody } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { correctDay, listDays } from '../../../../utils/peopleCounter';
import { isManagerRole, isPeopleCounterId } from '../../../../../src/utils/peopleCounter';
import { auditFor, recordAudit } from '../../../../utils/audit';
import { queuePeopleCounterCorrection } from '../../../../utils/gaAnalytics';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  if (!isManagerRole(user.role)) throw createError({ statusCode: 403, statusMessage: 'A manager or administrator is required' });
  const date = getRouterParam(event, 'date') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw createError({ statusCode: 400, statusMessage: 'Use a YYYY-MM-DD date' });
  const body = await readBody<{ counterId?: unknown; forward?: unknown; reverse?: unknown; note?: unknown }>(event);
  if (!isPeopleCounterId(body?.counterId)) throw createError({ statusCode: 400, statusMessage: 'Choose the lobby or scale counter' });
  const forward = body.forward == null ? null : Number(body.forward);
  const reverse = body.reverse == null ? null : Number(body.reverse);
  if ((forward != null && (!Number.isInteger(forward) || forward < 0)) || (reverse != null && (!Number.isInteger(reverse) || reverse < 0))) {
    throw createError({ statusCode: 400, statusMessage: 'Corrected counts must be whole numbers' });
  }
  await correctDay(body.counterId, date, { forward, reverse, note: typeof body.note === 'string' ? body.note : '' }, user);
  await recordAudit(auditFor(user, { action: 'people-counter.correct', entity: 'people_counter', entityId: `${body.counterId}:${date}`, detail: { forward, reverse } }));
  queuePeopleCounterCorrection(date);
  return { date, days: await listDays(date, date) };
});
