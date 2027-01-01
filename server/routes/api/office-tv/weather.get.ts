import { defineHandler } from 'nitro';
import { requireUser } from '../../../utils/auth';
import { loadOfficeTvWeather } from '../../../utils/officeTvWeather';

export default defineHandler(async (event) => {
  await requireUser(event);
  return loadOfficeTvWeather();
});
