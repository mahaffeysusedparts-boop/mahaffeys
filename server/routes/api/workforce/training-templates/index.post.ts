import { defineHandler } from "nitro";
import { readBody } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { saveTemplate } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const body = await readBody<Record<string, unknown>>(event);
  return saveTemplate(user, null, body ?? {});
});
