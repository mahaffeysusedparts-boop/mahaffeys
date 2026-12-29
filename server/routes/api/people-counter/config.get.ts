import { defineHandler } from 'nitro';
import { createError } from 'nitro/h3';
import { requireAdmin } from '../../../utils/auth';
import { readStoredConfig } from '../../../utils/peopleCounter';

export default defineHandler(async (event) => {
  await requireAdmin(event);
  return readStoredConfig();
});
