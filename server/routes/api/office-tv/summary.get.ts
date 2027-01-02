import { defineHandler } from 'nitro';
import { refreshSessionIfNeeded, requireUser } from '../../../utils/auth';
import { loadOfficeTvSummary } from '../../../utils/officeTvSummary';

export default defineHandler(async (event) => {
  await requireUser(event);
  await refreshSessionIfNeeded(event);
  return loadOfficeTvSummary();
});
