import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { auditFor, recordAudit } from "../../../../utils/audit";
import { query } from "../../../../utils/db";
import { canResetPin, isPin } from "../../../../utils/pinFormat";
import { setUserPin } from "../../../../utils/pinLogin";

export default defineHandler(async (event) => {
  const actor = await requireUser(event);
  if (!canResetPin(actor.role)) {
    throw createError({ statusCode: 403, statusMessage: "A yard manager or administrator can set someone else's PIN." });
  }
  const id = getRouterParam(event, "id");
  const body = await readBody<{ pin?: string | null }>(event);
  if (!id) throw createError({ statusCode: 400, statusMessage: "Invalid user" });
  const clearing = body.pin === null || body.pin === "";
  if (!clearing && !isPin(body.pin)) throw createError({ statusCode: 400, statusMessage: "PIN must be 4 to 6 digits." });
  const user = await query<{ id: string; username: string }>("SELECT id, username FROM users WHERE id = $1", [id]);
  if (!user.rows[0]) throw createError({ statusCode: 404, statusMessage: "User not found" });
  await setUserPin(id, clearing ? null : body.pin!, actor.id);
  await recordAudit(auditFor(actor, {
    action: clearing ? "user.pin_clear" : "user.pin_set",
    entity: "users",
    entityId: id,
    detail: { username: user.rows[0].username },
  }));
  return { hasPin: !clearing };
});
