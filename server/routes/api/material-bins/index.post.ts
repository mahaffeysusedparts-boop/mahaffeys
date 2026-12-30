import { defineHandler } from 'nitro';
import { readBody } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { createMaterialBin } from '../../../utils/materialBins';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  return createMaterialBin(await readBody(event) ?? {}, user);
});
