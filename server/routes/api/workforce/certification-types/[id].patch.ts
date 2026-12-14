import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { updateCertificationType } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const typeId = getRouterParam(event, "id");
  if (!typeId) throw createError({ statusCode: 400, statusMessage: "Certification type is required." });
  const body = await readBody<Record<string, unknown>>(event);
  return updateCertificationType(user, typeId, body ?? {});
});
