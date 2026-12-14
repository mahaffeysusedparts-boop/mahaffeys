import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../../utils/auth";
import { completeTraining } from "../../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const assignmentId = getRouterParam(event, "id");
  if (!assignmentId) throw createError({ statusCode: 400, statusMessage: "Assignment is required." });
  return completeTraining(user, assignmentId);
});
