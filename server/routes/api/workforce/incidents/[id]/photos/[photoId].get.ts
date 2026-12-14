import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../../../utils/auth";
import { fileResponse } from "../../../../../../utils/workforceFiles";
import { incidentPhoto } from "../../../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const incidentId = getRouterParam(event, "id");
  const photoId = getRouterParam(event, "photoId");
  if (!incidentId || !photoId) throw createError({ statusCode: 400, statusMessage: "Photo is required." });
  const file = await incidentPhoto(user, incidentId, photoId);
  return fileResponse(file.file_name, file.content_type, file.content);
});
