import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { deleteCertification } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const certId = getRouterParam(event, "id");
  if (!certId) throw createError({ statusCode: 400, statusMessage: "Certification is required." });
  return deleteCertification(user, certId);
});
