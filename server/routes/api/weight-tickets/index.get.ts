import { defineHandler } from 'nitro';
import { getQuery } from 'nitro/h3';
import { listWeightTickets, weightTicketUser } from '../../../utils/weightTickets';

export default defineHandler(async (event) => {
  await weightTicketUser(event);
  const search = String(getQuery(event).q ?? '');
  return { tickets: await listWeightTickets(search.slice(0, 80)) };
});
