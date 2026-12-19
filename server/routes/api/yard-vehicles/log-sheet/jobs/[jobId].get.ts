import { defineHandler } from 'nitro';
import { createError, getRouterParam } from 'nitro/h3';
import { yardVehicleUser } from '../../../../../utils/yardVehicles';
import { getLogSheetParseJob } from '../../../../../utils/vehicleLogSheetJobs';

const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default defineHandler(async (event) => {
  const user = await yardVehicleUser(event);
  const jobId = (getRouterParam(event, 'jobId') || '').trim();
  if (!JOB_ID_PATTERN.test(jobId)) throw createError({ statusCode: 400, statusMessage: 'Use the log-sheet job ID returned by the upload.' });
  const job = getLogSheetParseJob(jobId, user.id);
  if (!job) throw createError({ statusCode: 404, statusMessage: 'That log-sheet job was not found or has expired.' });
  return job;
});
