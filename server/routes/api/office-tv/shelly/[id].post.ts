import { defineHandler } from 'nitro';
import { createError, getRouterParam, readBody } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { auditFor, recordAudit } from '../../../../utils/audit';
import { setShellyDevice } from '../../../../utils/shellyDevices';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const id = String(getRouterParam(event, 'id') ?? '').trim();
  const body = await readBody<{ on?: unknown; confirm?: unknown }>(event);
  if (body?.confirm !== true) {
    throw createError({ statusCode: 400, statusMessage: 'Confirm the Shelly change before switching it.' });
  }
  if (typeof body.on !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'Choose on or off.' });
  }
  try {
    const device = await setShellyDevice(id, body.on);
    await recordAudit(auditFor(user, {
      action: 'shelly.toggle',
      entity: 'shelly',
      entityId: id,
      detail: { name: device.name, on: body.on, online: device.online },
    }));
    return device;
  } catch (error) {
    throw createError({
      statusCode: 502,
      statusMessage: error instanceof Error ? error.message : 'The Shelly device did not switch.',
    });
  }
});
