import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getSessionUser } from "../../../utils/auth";

/**
 * nginx auth_request target for the go2rtc player proxy.
 * 200 lets the stream through. 401 stops it. No account details are returned.
 */
export default defineHandler(async (event) => {
  const user = await getSessionUser(event);
  if (!user || user.status !== "approved") {
    throw createError({ statusCode: 401, statusMessage: "Authentication required" });
  }
  return { ok: true };
});
