import { defineHandler } from 'nitro';
import { yardVehicleUser } from '../../../../utils/yardVehicles';
import { logSheetVisionStatus } from '../../../../utils/vehicleLogSheetExtract';

export default defineHandler(async (event) => {
  await yardVehicleUser(event);
  return logSheetVisionStatus();
});
