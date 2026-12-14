import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../../utils/auth";
import { fileResponse } from "../../../../../utils/workforceFiles";
import { certificationFile } from "../../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const certId = getRouterParam(event, "id");
  if (!certId) throw createError({ statusCode: 400, statusMessage: "Certification is required." });
  const file = await certificationFile(user, certId);
  return fileResponse(file.file_name || "card", file.content_type || "application/octet-stream", file.content || "");
});
