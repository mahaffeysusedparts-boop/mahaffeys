import { defineHandler } from 'nitro';
import { getRouterParam, readBody } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { correctMaterialBin } from '../../../../utils/materialBins';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  return correctMaterialBin(String(getRouterParam(event, 'code') ?? ''), await readBody(event) ?? {}, user);
});
