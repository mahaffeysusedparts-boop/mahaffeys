import { createError, getRouterParam, readBody } from 'nitro/h3';
import { defineHandler } from 'nitro';
import { editWeightTicket, editWeightTicketSchema, weightTicketUser } from '../../../utils/weightTickets';

export default defineHandler(async (event) => {
  const user = await weightTicketUser(event);
  const parsed = editWeightTicketSchema.safeParse(await readBody(event));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Check the driver, company, and truck' });
  return editWeightTicket(String(getRouterParam(event, 'id') ?? ''), parsed.data, user);
});
