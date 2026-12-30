import { defineHandler } from 'nitro';
import { requireUser } from '../../../utils/auth';
import { listBinMaterials } from '../../../utils/materialBins';

export default defineHandler(async (event) => {
  await requireUser(event);
  return { materials: await listBinMaterials() };
});
