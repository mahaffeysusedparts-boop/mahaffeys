import { defineHandler } from 'nitro';
import { assertBodySize, createError, getRouterParam, readBody } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { executeTicketAmend, ticketAmendSchema } from '../../../../utils/ticketAmend';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  if (user.role !== 'admin') throw createError({ statusCode: 403, statusMessage: 'Only an administrator can edit a finalized seller ticket' });
  const id = getRouterParam(event, 'id');
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Ticket id is required' });
  assertBodySize(event, 2 * 1024 * 1024);
  const parsed = ticketAmendSchema.safeParse(await readBody(event));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Invalid ticket edit' });
  try {
    return await executeTicketAmend(id, parsed.data, user);
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error;
    throw createError({ statusCode: 400, statusMessage: error instanceof Error ? error.message : 'Ticket edit rejected' });
  }
});
