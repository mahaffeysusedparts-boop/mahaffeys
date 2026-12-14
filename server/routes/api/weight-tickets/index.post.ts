import { createError, readBody } from 'nitro/h3';
import { defineHandler } from 'nitro';
import { createWeightTicket, createWeightTicketSchema, weightTicketUser } from '../../../utils/weightTickets';

export default defineHandler(async (event) => {
  const user = await weightTicketUser(event);
  const parsed = createWeightTicketSchema.safeParse(await readBody(event));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Check the driver, truck, and weights' });
  return createWeightTicket(parsed.data, user);
});
