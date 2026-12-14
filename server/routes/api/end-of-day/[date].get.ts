import { defineHandler } from 'nitro';
import { getRouterParam } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { getEndOfDay } from '../../../utils/yardCloseoutStore';

export default defineHandler(async (event) => {
  await requireUser(event);
  return getEndOfDay(getRouterParam(event, 'date') ?? '');
});
