import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { auditFor, recordAudit } from "../../../utils/audit";
import { canManageLearn } from "../../../utils/learnModel";
import { deleteLearnResource } from "../../../utils/learnResources";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  if (!canManageLearn(user.role)) {
    throw createError({ statusCode: 403, statusMessage: "A yard manager or administrator can delete Learn resources." });
  }
  const id = getRouterParam(event, "id");
  if (!id || !UUID_PATTERN.test(id)) throw createError({ statusCode: 400, statusMessage: "Invalid resource." });
  const deleted = await deleteLearnResource(id);
  if (!deleted) throw createError({ statusCode: 404, statusMessage: "That resource is no longer on Learn." });
  await recordAudit(auditFor(user, {
    action: "learn.delete",
    entity: "learn_resource",
    entityId: id,
    detail: {},
  }));
  return { deleted: true };
});
