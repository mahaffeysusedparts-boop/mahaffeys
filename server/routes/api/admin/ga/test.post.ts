import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireAdmin } from "../../../../utils/auth";
import { sendGaDebugEvent } from "../../../../utils/gaAnalytics";

export default defineHandler(async (event) => {
  await requireAdmin(event);
  try {
    return await sendGaDebugEvent();
  } catch (error) {
    throw createError({
      statusCode: 502,
      statusMessage: error instanceof Error ? error.message : "The Google Analytics test event failed",
    });
  }
});
