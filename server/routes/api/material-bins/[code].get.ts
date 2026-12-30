import { defineHandler } from 'nitro';
import { getRouterParam } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { getMaterialBinByCode, listMaterialBinEvents } from '../../../utils/materialBins';

export default defineHandler(async (event) => {
  await requireUser(event);
  const bin = await getMaterialBinByCode(String(getRouterParam(event, 'code') ?? ''));
  return { bin, events: await listMaterialBinEvents(bin.id) };
});
