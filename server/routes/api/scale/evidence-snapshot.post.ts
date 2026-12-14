import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { readBody } from "nitro/h3";
import { z } from "zod";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";
import { getAdcCameraConfigs } from "../../../utils/alarmComConfig";
import { getAdcSnapshotCached, isAdcError } from "../../../utils/alarmComClient";
import { pickShedDeviceId } from "../../../utils/shedCamera";
import type { ScaleConfig } from "../../../../src/types/scrap";

const bodySchema = z.object({ scaleId: z.string().max(120).nullable().optional() }).strict();

/**
 * Save one Alarm.com frame for a locked scale reading.
 * Camera trouble returns attached:false. It never fails the weigh itself.
 */
export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const parsed = bodySchema.safeParse(await readBody(event).catch(() => ({})));
  const scaleId = parsed.success ? parsed.data.scaleId ?? null : null;
  try {
    const settings = (await query<{ value: { scales?: ScaleConfig[] } }>("SELECT value FROM app_state WHERE key='mahaffeys_settings'")).rows[0]?.value;
    const cameras = await getAdcCameraConfigs();
    const deviceId = pickShedDeviceId(settings?.scales ?? [], cameras, scaleId);
    if (!deviceId) return { attached: false, reason: "No shed camera is saved on this scale." };
    const frame = await getAdcSnapshotCached(deviceId);
    if (frame.body.byteLength > 10 * 1024 * 1024) return { attached: false, reason: "The shed camera frame was too large to store." };
    const id = randomUUID();
    const content = Buffer.from(frame.body);
    const contentType = frame.contentType.startsWith("image/") ? frame.contentType : "image/jpeg";
    await query(
      `INSERT INTO media_uploads (id, file_name, content_type, byte_size, content, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, `shed-${deviceId}.jpg`, contentType, content.length, content, user.id],
    );
    return { attached: true, url: `/api/uploads/${id}`, capturedAt: new Date(frame.capturedAt).toISOString() };
  } catch (error) {
    const reason = isAdcError(error) ? error.message : "The shed camera could not be reached.";
    console.warn("[scale-evidence] snapshot skipped", reason);
    return { attached: false, reason };
  }
});
