import { defineHandler } from "nitro";
import { requireUser } from "../../../../utils/auth";
import { certificationTypes } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  await requireUser(event);
  return certificationTypes();
});
