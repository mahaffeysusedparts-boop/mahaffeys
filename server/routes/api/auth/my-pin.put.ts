import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { requireUser, verifyPassword, type UserRow } from "../../../utils/auth";
import { auditFor, recordAudit } from "../../../utils/audit";
import { query } from "../../../utils/db";
import { isPin } from "../../../utils/pinFormat";
import { setUserPin } from "../../../utils/pinLogin";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const body = await readBody<{ password?: string; pin?: string | null }>(event);
  const clearing = body.pin === null || body.pin === "";
  if (!body.password || (!clearing && !isPin(body.pin))) {
    throw createError({ statusCode: 400, statusMessage: "Enter your password and a 4 to 6 digit PIN." });
  }
  const row = await query<Pick<UserRow, "password_hash">>("SELECT password_hash FROM users WHERE id = $1", [user.id]);
  if (!row.rows[0] || !verifyPassword(body.password, row.rows[0].password_hash)) {
    throw createError({ statusCode: 401, statusMessage: "Password does not match. A PIN change needs your password." });
  }
  await setUserPin(user.id, clearing ? null : body.pin!, user.id);
  await recordAudit(auditFor(user, {
    action: clearing ? "user.pin_clear" : "user.pin_set",
    entity: "users",
    entityId: user.id,
    detail: { username: user.username, self: true },
  }));
  return { hasPin: !clearing };
});
