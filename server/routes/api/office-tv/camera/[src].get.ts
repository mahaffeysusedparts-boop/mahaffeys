import { defineHandler } from 'nitro';
import { createError, getRouterParam } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { readOfficeTvCameraFrame } from '../../../../utils/officeTvCameras';

export default defineHandler(async (event) => {
  await requireUser(event);
  const src = String(getRouterParam(event, 'src') ?? '');
  try {
    const frame = await readOfficeTvCameraFrame(src);
    return new Response(new Uint8Array(frame.bytes), {
      headers: {
        'Content-Type': frame.contentType,
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
        'X-Snapshot-Captured-At': frame.capturedAt,
      },
    });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : 'Camera offline';
    throw createError({ statusCode: 502, statusMessage: message });
  }
});
