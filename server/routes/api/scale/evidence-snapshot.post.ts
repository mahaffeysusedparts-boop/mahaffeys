import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import { readBody } from "nitro/h3";
import { z } from "zod";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";
import { getAdcCameraConfigs } from "../../../utils/alarmComConfig";
import { cameraFailureReason, captureEvidenceCameraFrame } from "../../../utils/evidenceCameraFrame";
import { readGo2rtcLiveConfig } from "../../../utils/go2rtcConfig";
import { resolveWeightPhotoCamera, SHED_SNAPSHOT_TIMEOUT_MS, shedCameraChoices } from "../../../utils/shedCamera";
import type { IpCamera, ScaleConfig } from "../../../../src/types/scrap";

const bodySchema = z.object({ scaleId: z.string().max(120).nullable().optional() }).strict();

/**
 * Save one frame from the scale's Load camera for a locked scale reading.
 * A live bridge camera is grabbed from go2rtc and does not use the Alarm.com login.
 * Camera trouble returns attached:false and never fails the weigh itself.
 */
export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const parsed = bodySchema.safeParse(await readBody(event).catch(() => ({})));
  const scaleId = parsed.success ? parsed.data.scaleId ?? null : null;
  try {
    const storedRows = await query<{ key: string; value: unknown }>(
      "SELECT key, value FROM app_state WHERE key = ANY($1::text[])",
      [["mahaffeys_settings", "mahaffeys_ip_cameras"]],
    );
    const settings = storedRows.rows.find((row) => row.key === "mahaffeys_settings")?.value as { scales?: ScaleConfig[] } | undefined;
    const storedCameras = storedRows.rows.find((row) => row.key === "mahaffeys_ip_cameras")?.value;
    const local = Array.isArray(storedCameras) ? storedCameras as IpCamera[] : [];
    const cameras = shedCameraChoices(local, await getAdcCameraConfigs(), readGo2rtcLiveConfig().streams);
    const resolved = resolveWeightPhotoCamera(settings?.scales, cameras, scaleId);
    if (!resolved.camera) return { attached: false, reason: resolved.reason ?? "No load camera is selected for this scale." };
    const camera = resolved.camera;
    let frame;
    try {
      frame = await captureEvidenceCameraFrame(camera, event.req.signal, SHED_SNAPSHOT_TIMEOUT_MS);
    } catch (error) {
      const reason = cameraFailureReason(camera.name, error);
      console.warn("[scale-evidence] snapshot skipped", reason);
      return { attached: false, reason };
    }
    const id = randomUUID();
    await query(
      `INSERT INTO media_uploads (id, file_name, content_type, byte_size, content, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, `shed-${camera.id.replace(/[^\w-]/g, "").slice(0, 40)}.jpg`, frame.contentType, frame.bytes.length, frame.bytes, user.id],
    );
    return { attached: true, url: `/api/uploads/${id}`, capturedAt: frame.capturedAt };
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/\s+/g, " ").trim().slice(0, 300) : "";
    const reason = detail || "The scale camera could not be reached.";
    console.warn("[scale-evidence] snapshot skipped", reason);
    return { attached: false, reason };
  }
});
