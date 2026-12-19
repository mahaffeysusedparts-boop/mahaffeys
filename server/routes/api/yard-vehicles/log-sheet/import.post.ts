import { defineHandler } from 'nitro';
import { createError, readBody } from 'nitro/h3';
import { withTransaction } from '../../../../utils/db';
import { lockFinancialState } from '../../../../utils/financialState';
import { yardVehicleUser } from '../../../../utils/yardVehicles';
import { importLogSheetRows, logSheetImportSchema } from '../../../../utils/vehicleLogSheetImport';

export default defineHandler(async (event) => {
  const user = await yardVehicleUser(event);
  const parsed = logSheetImportSchema.safeParse(await readBody(event, { limit: 512 * 1024 }));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Invalid log-sheet import' });
  return withTransaction(async (client) => {
    await lockFinancialState(client);
    return importLogSheetRows(client, parsed.data.rows, user);
  });
});
