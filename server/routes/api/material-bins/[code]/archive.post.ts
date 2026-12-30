import { defineHandler } from 'nitro';
import { getRouterParam, readBody } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { setMaterialBinArchived } from '../../../../utils/materialBins';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const body = await readBody(event) ?? {};
  return setMaterialBinArchived(String(getRouterParam(event, 'code') ?? ''), body.archived !== false, user);
});
