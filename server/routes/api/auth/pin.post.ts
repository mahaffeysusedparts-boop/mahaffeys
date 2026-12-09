import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { createSession, toPublicUser } from "../../../utils/auth";
import { recordAudit } from "../../../utils/audit";
import { isPin } from "../../../utils/pinFormat";
import { assertPinNetwork, verifyPinLogin } from "../../../utils/pinLogin";

export default defineHandler(async (event) => {
  const clientIp = assertPinNetwork(event);
  const body = await readBody<{ username?: string; pin?: string }>(event);
  const username = body.username?.trim() ?? "";
  if (!username || !isPin(body.pin)) {
    throw createError({ statusCode: 400, statusMessage: "Choose your name and enter a 4 to 6 digit PIN" });
  }
  try {
    const row = await verifyPinLogin(username, body.pin, clientIp);
    await createSession(event, row.id);
    await recordAudit({
      userId: row.id,
      userName: row.full_name,
      action: "auth.login",
      entity: "auth",
      entityId: row.id,
      detail: { username: row.username, method: "pin" },
    });
    return { user: toPublicUser(row) };
  } catch (error) {
    const status = error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) : 0;
    if (status === 401 || status === 403) {
      await recordAudit({
        userId: null,
        userName: username,
        action: "auth.login_failed",
        entity: "auth",
        detail: { method: "pin", status },
      });
    }
    throw error;
  }
});
