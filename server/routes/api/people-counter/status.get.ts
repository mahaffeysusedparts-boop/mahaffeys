import { defineHandler } from 'nitro';
import { requireUser } from '../../../utils/auth';
import { readStatusPayload } from '../../../utils/peopleCounter';
import { isManagerRole } from '../../../../src/utils/peopleCounter';
import { createError } from 'nitro/h3';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  if (!isManagerRole(user.role)) throw createError({ statusCode: 403, statusMessage: 'A manager or administrator is required' });
  return readStatusPayload();
});
