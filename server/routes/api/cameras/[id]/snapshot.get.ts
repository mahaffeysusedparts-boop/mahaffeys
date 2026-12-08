import { defineHandler } from 'nitro';
import { createError, getRouterParam } from 'nitro/h3';
import { requireUser } from '../../../../utils/auth';
import { adcErrorStatusCode, getAdcSnapshotCached, isAdcError } from '../../../../utils/alarmComClient';
import { acquireCameraSnapshot } from '../../../../utils/cameraSnapshots';

export default defineHandler(async event => {
  await requireUser(event);
  const id = getRouterParam(event,'id');
  if (!id) throw createError({statusCode:400,statusMessage:'Camera ID is required'});
  if (id.startsWith('adc-')) {
    const deviceId = id.slice(4);
    if (!/^[\w-]{1,64}$/.test(deviceId)) throw createError({statusCode:400,statusMessage:'Invalid Alarm.com camera id'});
    try {
      const frame = await getAdcSnapshotCached(deviceId);
      return new Response(frame.body,{headers:{
        'Content-Type':frame.contentType,'Cache-Control':'no-store, private',
        'X-Content-Type-Options':'nosniff','X-Snapshot-Captured-At':new Date(frame.capturedAt).toISOString(),
      }});
    } catch (error) {
      if (isAdcError(error)) throw createError({statusCode:adcErrorStatusCode(error.reason),statusMessage:error.message});
      throw error;
    }
  }
  try {
    const snapshot = await acquireCameraSnapshot(id,event.req.signal);
    return new Response(new Uint8Array(snapshot.bytes),{headers:{
      'Content-Type':snapshot.contentType,'Cache-Control':'no-store, private',
      'X-Content-Type-Options':'nosniff','X-Snapshot-Captured-At':snapshot.capturedAt,
    }});
  } catch {
    throw createError({statusCode:502,statusMessage:'Camera snapshot unavailable; check the active camera, snapshot URL, credentials and server network access'});
  }
});
