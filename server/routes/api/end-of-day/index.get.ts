import { defineHandler } from 'nitro';
import { getQuery } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { listEndOfDay } from '../../../utils/yardCloseoutStore';

export default defineHandler(async (event) => {
  await requireUser(event);
  const query = getQuery(event);
  const from = typeof query.from === 'string' && query.from ? query.from : undefined;
  const to = typeof query.to === 'string' && query.to ? query.to : undefined;
  return { entries: await listEndOfDay(from, to) };
});
