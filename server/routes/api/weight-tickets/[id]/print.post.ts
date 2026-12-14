import { defineHandler } from 'nitro';
import { getRouterParam } from 'nitro/h3';
import { markWeightTicketPrinted, weightTicketUser } from '../../../../utils/weightTickets';

export default defineHandler(async (event) => {
  const user = await weightTicketUser(event);
  return markWeightTicketPrinted(String(getRouterParam(event, 'id') ?? ''), user);
});
