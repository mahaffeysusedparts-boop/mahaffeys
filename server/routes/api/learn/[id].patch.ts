import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { auditFor, recordAudit } from "../../../utils/audit";
import { readLearnWrite } from "../../../utils/learnForm";
import { canManageLearn } from "../../../utils/learnModel";
import { updateLearnResource } from "../../../utils/learnResources";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  if (!canManageLearn(user.role)) {
    throw createError({ statusCode: 403, statusMessage: "A yard manager or administrator can edit Learn resources." });
  }
  const id = getRouterParam(event, "id");
  if (!id || !UUID_PATTERN.test(id)) throw createError({ statusCode: 400, statusMessage: "Invalid resource." });
  const parsed = await readLearnWrite(event, true);
  if (!parsed.ok) throw createError({ statusCode: 400, statusMessage: parsed.error });
  const updated = await updateLearnResource(id, parsed.value, user.id);
  if (!updated) throw createError({ statusCode: 404, statusMessage: "That resource is no longer on Learn." });
  if ("error" in updated) throw createError({ statusCode: 400, statusMessage: updated.error });
  await recordAudit(auditFor(user, {
    action: "learn.update",
    entity: "learn_resource",
    entityId: updated.id,
    detail: { title: updated.title, kind: updated.kind, category: updated.category },
  }));
  return updated;
});
