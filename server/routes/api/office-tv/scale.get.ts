import { defineHandler } from 'nitro';
import { requireUser } from '../../../utils/auth';
import { readOfficeTvScale } from '../../../utils/officeTvScale';

/** Read-only live weight. This route cannot zero the scale or capture a ticket weight. */
export default defineHandler(async (event) => {
  await requireUser(event);
  try {
    return await readOfficeTvScale();
  } catch {
    return {
      name: 'Truck scale',
      connected: false,
      stale: true,
      weight: null,
      unit: 'LBS',
      isStable: false,
      updatedAt: null,
      offlineReason: 'Scale offline',
    };
  }
});
