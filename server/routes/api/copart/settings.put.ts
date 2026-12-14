import { defineHandler } from 'nitro';
import { createError, readBody } from 'nitro/h3';
import { z } from 'zod';
import { requireUser } from '../../../utils/auth';
import { auditFor, recordAudit } from '../../../utils/audit';
import { saveCopartSettings } from '../../../utils/yardCloseoutStore';

const bodySchema = z.object({
  ratePerMile: z.number().finite().min(0).max(1000),
  locationMiles: z.record(z.string().trim().min(1).max(80), z.number().finite().min(0).max(10000)),
  sellerAccount: z.string().trim().min(1).max(40),
  defaultLocation: z.string().trim().min(1).max(80),
});

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const parsed = bodySchema.safeParse(await readBody(event));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Invalid Copart settings' });
  const { ratePerMile, locationMiles, sellerAccount, defaultLocation } = parsed.data;
  if (typeof ratePerMile !== 'number' || !locationMiles || !sellerAccount || !defaultLocation) {
    throw createError({ statusCode: 400, statusMessage: 'Enter the tow rate, seller account, and auction miles' });
  }
  if (!Object.prototype.hasOwnProperty.call(locationMiles, defaultLocation)) {
    throw createError({ statusCode: 400, statusMessage: 'Add miles for the default Copart location' });
  }
  const settings = await saveCopartSettings({ ratePerMile, locationMiles, sellerAccount, defaultLocation, updatedById: user.id, updatedByName: user.fullName, updatedAt: null }, user);
  await recordAudit(auditFor(user, { action: 'copart.settings', entity: 'copart_settings', entityId: 'settings', detail: { ratePerMile: settings.ratePerMile, defaultLocation: settings.defaultLocation } }));
  return { settings };
});
