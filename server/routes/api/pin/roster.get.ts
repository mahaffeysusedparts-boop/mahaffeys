import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { canResetPin } from "../../../utils/pinFormat";
import { listPinRoster } from "../../../utils/pinLogin";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  if (!canResetPin(user.role)) {
    throw createError({ statusCode: 403, statusMessage: "A yard manager or administrator can set someone else's PIN." });
  }
  return { users: await listPinRoster() };
});
