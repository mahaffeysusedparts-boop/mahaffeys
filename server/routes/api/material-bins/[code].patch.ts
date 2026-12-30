import { defineHandler } from 'nitro';
import { getRouterParam, readBody } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { updateMaterialBin } from '../../../utils/materialBins';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  return updateMaterialBin(String(getRouterParam(event, 'code') ?? ''), await readBody(event) ?? {}, user);
});
