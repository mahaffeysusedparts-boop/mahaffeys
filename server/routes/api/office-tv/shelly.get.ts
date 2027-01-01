import { defineHandler } from 'nitro';
import { requireUser } from '../../../utils/auth';
import { listShellyStatus } from '../../../utils/shellyDevices';

export default defineHandler(async (event) => {
  await requireUser(event);
  try {
    return { devices: await listShellyStatus() };
  } catch {
    return { devices: [] };
  }
});
