import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { auditFor, recordAudit } from "../../../utils/audit";
import { readLearnWrite } from "../../../utils/learnForm";
import { canManageLearn } from "../../../utils/learnModel";
import { createLearnResource } from "../../../utils/learnResources";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  if (!canManageLearn(user.role)) {
    throw createError({ statusCode: 403, statusMessage: "A yard manager or administrator can add Learn resources." });
  }
  const parsed = await readLearnWrite(event, false);
  if (!parsed.ok) throw createError({ statusCode: 400, statusMessage: parsed.error });
  const resource = await createLearnResource(parsed.value, user.id);
  await recordAudit(auditFor(user, {
    action: "learn.create",
    entity: "learn_resource",
    entityId: resource.id,
    detail: { title: resource.title, kind: resource.kind, category: resource.category },
  }));
  return resource;
});
