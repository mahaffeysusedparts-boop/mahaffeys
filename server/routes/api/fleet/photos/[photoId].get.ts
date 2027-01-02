import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { servicePhoto } from "../../../../utils/fleetHours";
import { fileResponse } from "../../../../utils/workforceFiles";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const photoId = getRouterParam(event, "photoId");
  if (!photoId) throw createError({ statusCode: 400, statusMessage: "Photo is required." });
  const file = await servicePhoto(user, photoId);
  return fileResponse(file.file_name, file.content_type, file.content);
});
