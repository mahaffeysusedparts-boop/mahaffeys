import { defineHandler } from 'nitro';
import { createError, getRouterParam } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { readTicketAmendments } from '../../../../utils/ticketAmend';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  if (user.role !== 'admin') throw createError({ statusCode: 403, statusMessage: 'Only an administrator can view ticket edit history' });
  const id = getRouterParam(event, 'id');
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Ticket id is required' });
  return readTicketAmendments(id, user);
});
