import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../../utils/auth";
import { fileResponse } from "../../../../../utils/workforceFiles";
import { documentFile } from "../../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const docId = getRouterParam(event, "id");
  if (!docId) throw createError({ statusCode: 400, statusMessage: "Document is required." });
  const file = await documentFile(user, docId);
  return fileResponse(file.file_name, file.content_type, file.content);
});
