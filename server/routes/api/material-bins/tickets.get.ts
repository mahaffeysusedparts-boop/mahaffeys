import { defineHandler } from 'nitro';
import { getQuery } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { lookupWeightTicketsForBin } from '../../../utils/materialBins';

/** Read-only ticket lookup so a bin can take net pounds without changing scale flows. */
export default defineHandler(async (event) => {
  await requireUser(event);
  return { tickets: await lookupWeightTicketsForBin(String(getQuery(event).q ?? '')) };
});
