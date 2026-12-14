import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { requireUser } from "../../../../../utils/auth";
import { applyTemplate } from "../../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const templateId = getRouterParam(event, "id");
  if (!templateId) throw createError({ statusCode: 400, statusMessage: "Checklist is required." });
  const body = await readBody<Record<string, unknown>>(event);
  return applyTemplate(user, templateId, body ?? {});
});
