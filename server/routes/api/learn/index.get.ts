import { defineHandler } from "nitro";
import { requireUser } from "../../../utils/auth";
import { listLearnResources } from "../../../utils/learnResources";

export default defineHandler(async (event) => {
  await requireUser(event);
  return { resources: await listLearnResources() };
});
