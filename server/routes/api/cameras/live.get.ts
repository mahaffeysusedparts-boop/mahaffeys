import { defineHandler } from "nitro";
import { requireUser } from "../../../utils/auth";
import { readGo2rtcLiveConfig } from "../../../utils/go2rtcConfig";

/** Same-origin live-video switch. The private go2rtc address stays on the server. */
export default defineHandler(async (event) => {
  await requireUser(event);
  return readGo2rtcLiveConfig();
});
