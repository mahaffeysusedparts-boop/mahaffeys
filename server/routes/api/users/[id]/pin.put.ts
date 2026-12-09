import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { requireAdmin } from "../../../../utils/auth";
import { auditFor, recordAudit } from "../../../../utils/audit";
import { query } from "../../../../utils/db";
import { ensurePinTables, isPin, setUserPin } from "../../../../utils/pinLogin";

export default defineHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, "id");
  const body = await readBody<{ pin?: string | null }>(event);
  if (!id) throw createError({ statusCode: 400, statusMessage: "Invalid user" });
  const clearing = body.pin === null || body.pin === "";
  if (!clearing && !isPin(body.pin)) {
    throw createError({ statusCode: 400, statusMessage: "PIN must be 4 to 6 digits." });
  }
  await ensurePinTables();
  const user = await query<{ id: string; username: string }>("SELECT id, username FROM users WHERE id = $1", [id]);
  if (!user.rows[0]) throw createError({ statusCode: 404, statusMessage: "User not found" });
  await setUserPin(id, clearing ? null : body.pin!, admin.id);
  await recordAudit(auditFor(admin, {
    action: clearing ? "user.pin_clear" : "user.pin_set",
    entity: "users",
    entityId: id,
    detail: { username: user.rows[0].username },
  }));
  return { hasPin: !clearing };
});
