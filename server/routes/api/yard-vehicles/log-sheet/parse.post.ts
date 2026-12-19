import { defineHandler } from 'nitro';
import { assertBodySize, createError, readBody } from 'nitro/h3';
import { z } from 'zod';
import { yardVehicleUser, readYardVehicles } from '../../../../utils/yardVehicles';
import { MAX_LOG_SHEET_BYTES, parseVehicleLogSheet } from '../../../../utils/vehicleLogSheetExtract';
import { existingStockNumbersFromVehicles } from '../../../../../src/utils/vehicleLogSheet';

export default defineHandler(async (event) => {
  await yardVehicleUser(event);
  assertBodySize(event, 22 * 1024 * 1024);
  const parsed = z.object({
    fileName: z.string().min(1).max(200),
    contentType: z.string().max(120).optional(),
    base64: z.string().min(1).max(Math.ceil(MAX_LOG_SHEET_BYTES / 3) * 4 + 8),
  }).strict().safeParse(await readBody(event));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Upload a PDF or photo of the paper log sheet, maximum 15 MB.' });
  const bytes = Buffer.from(parsed.data.base64.replace(/^data:[^;]+;base64,/, ''), 'base64');
  const state = await readYardVehicles();
  return parseVehicleLogSheet({
    fileName: parsed.data.fileName,
    contentType: parsed.data.contentType,
    bytes,
    existingStockNumbers: existingStockNumbersFromVehicles(state.vehicles),
  });
});
