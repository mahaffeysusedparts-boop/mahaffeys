import { defineHandler } from 'nitro';
import { requireUser } from '../../../utils/auth';
import { getCopart } from '../../../utils/yardCloseoutStore';

export default defineHandler(async (event) => {
  await requireUser(event);
  return getCopart();
});
