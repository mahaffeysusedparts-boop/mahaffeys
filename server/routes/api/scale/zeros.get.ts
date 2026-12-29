import { defineHandler } from 'nitro';
import { requireUser } from '../../../utils/auth';
import { readScaleZeros } from '../../../utils/scaleZeros';

export default defineHandler(async (event) => {
  await requireUser(event);
  return { zeros: await readScaleZeros() };
});
