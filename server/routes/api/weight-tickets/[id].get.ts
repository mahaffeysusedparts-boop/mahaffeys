import { defineHandler } from 'nitro';
import { getRouterParam } from 'nitro/h3';
import { getWeightTicket, weightTicketUser } from '../../../utils/weightTickets';

export default defineHandler(async (event) => {
  await weightTicketUser(event);
  return getWeightTicket(String(getRouterParam(event, 'id') ?? ''));
});
