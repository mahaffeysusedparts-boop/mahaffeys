import { defineHandler } from 'nitro';
import { createError, getQuery } from 'nitro/h3';
import { requireAdmin } from '../../../utils/auth';
import { readLiveFrame } from '../../../utils/peopleCounter';

export default defineHandler(async (event) => {
  await requireAdmin(event);
  const src = String(getQuery(event).src ?? '');
  try {
    const frame = await readLiveFrame(src);
    return new Response(new Uint8Array(frame.bytes), {
      headers: {
        'Content-Type': frame.contentType,
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The camera did not return a picture.';
    throw createError({ statusCode: 502, statusMessage: message });
  }
});
