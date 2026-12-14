import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { updateEmployee } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const employeeId = getRouterParam(event, "id");
  if (!employeeId) throw createError({ statusCode: 400, statusMessage: "Employee is required." });
  const body = await readBody<Record<string, unknown>>(event);
  return updateEmployee(user, employeeId, body ?? {});
});
