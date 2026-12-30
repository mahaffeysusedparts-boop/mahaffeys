import { defineHandler } from "nitro";
import { requireAdmin } from "../../../../utils/auth";
import { readGaStatus } from "../../../../utils/gaAnalytics";

export default defineHandler(async (event) => {
  await requireAdmin(event);
  return readGaStatus();
});
