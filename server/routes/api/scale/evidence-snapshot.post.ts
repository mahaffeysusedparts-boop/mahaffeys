import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { readBody } from "nitro/h3";
import { z } from "zod";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";
import { getAdcCameraConfigs } from "../../../utils/alarmComConfig";
import { getAdcSnapshotCached, isAdcError } from "../../../utils/alarmComClient";
import { acquireCameraSnapshot } from "../../../utils/cameraSnapshots";
import { pickShedCamera, SHED_SNAPSHOT_TIMEOUT_MS, shedCameraChoices } from "../../../utils/shedCamera";
import type { IpCamera } from "../../../../src/types/scrap";

const bodySchema = z.object({ scaleId: z.string().max(120).nullable().optional() }).strict();

/**
 * Save one frame from the camera named SHED for a locked scale reading.
 * A yard camera and an Alarm.com camera are both eligible. Camera trouble
 * returns attached:false and never fails the weigh itself.
 */
export default defineHandler(async (event) => {
  const user = await requireUser(event);
  bodySchema.safeParse(await readBody(event).catch(() => ({})));
  try {
    const stored = (await query<{ value: unknown }>("SELECT value FROM app_state WHERE key='mahaffeys_ip_cameras'")).rows[0]?.value;
    const local = Array.isArray(stored) ? stored as IpCamera[] : [];
    const camera = pickShedCamera(shedCameraChoices(local, await getAdcCameraConfigs()));
    if (!camera) return { attached: false, reason: "No camera named SHED is saved." };
    let content: Buffer;
    let contentType: string;
    let capturedAt: string;
    if (camera.id.startsWith("adc-")) {
      const frame = await getAdcSnapshotCached(camera.id.slice(4));
      if (frame.body.byteLength > 10 * 1024 * 1024) return { attached: false, reason: "The SHED camera frame was too large to store." };
      content = Buffer.from(frame.body);
      contentType = frame.contentType.startsWith("image/") ? frame.contentType : "image/jpeg";
      capturedAt = new Date(frame.capturedAt).toISOString();
    } else {
      const frame = await acquireCameraSnapshot(camera.id, event.req.signal, SHED_SNAPSHOT_TIMEOUT_MS);
      content = frame.bytes;
      contentType = frame.contentType;
      capturedAt = frame.capturedAt;
    }
    const id = randomUUID();
    await query(
      `INSERT INTO media_uploads (id, file_name, content_type, byte_size, content, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, `shed-${camera.id.replace(/[^\w-]/g, "").slice(0, 40)}.jpg`, contentType, content.length, content, user.id],
    );
    return { attached: true, url: `/api/uploads/${id}`, capturedAt };
  } catch (error) {
    const reason = isAdcError(error) ? error.message : error instanceof Error && error.message ? error.message.slice(0, 300) : "The SHED camera could not be reached.";
    console.warn("[scale-evidence] snapshot skipped", reason);
    return { attached: false, reason };
  }
});
