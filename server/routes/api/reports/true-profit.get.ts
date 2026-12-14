import { defineHandler } from 'nitro';
import { getQuery } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { trueProfit } from '../../../utils/yardCloseoutStore';

export default defineHandler(async (event) => {
  await requireUser(event);
  const query = getQuery(event);
  const days = typeof query.days === 'string' && query.days ? Number(query.days) : undefined;
  const from = typeof query.from === 'string' && query.from ? query.from : undefined;
  const to = typeof query.to === 'string' && query.to ? query.to : undefined;
  return trueProfit({ days: Number.isFinite(days) ? days : undefined, from, to });
});
