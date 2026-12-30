import { defineHandler } from 'nitro';
import { getQuery } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { listMaterialBins } from '../../../utils/materialBins';

export default defineHandler(async (event) => {
  await requireUser(event);
  const includeArchived = String(getQuery(event).archived ?? '') === '1';
  return { bins: await listMaterialBins(includeArchived) };
});
