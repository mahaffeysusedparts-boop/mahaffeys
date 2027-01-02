import { defineHandler } from "nitro";
import { createError, getRequestHeaders, readBody } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { logService } from "../../../utils/fleetHours";
import { acceptWorkforceFile, readWorkforceForm, uploadError } from "../../../utils/workforceFiles";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const contentType = String(getRequestHeaders(event)["content-type"] || "");
  if (contentType.includes("multipart/form-data")) {
    const { fields, files } = await readWorkforceForm(event);
    const accepted = files[0] ? acceptWorkforceFile(files[0]) : null;
    const invalid = uploadError(accepted);
    if (invalid) throw createError({ statusCode: 400, statusMessage: invalid });
    return logService(user, fields, accepted?.ok ? accepted.file : undefined);
  }
  const body = await readBody<Record<string, unknown>>(event);
  return logService(user, body ?? {});
});
