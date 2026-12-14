import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { getEmployee } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const employeeId = getRouterParam(event, "id");
  if (!employeeId) throw createError({ statusCode: 400, statusMessage: "Employee is required." });
  return getEmployee(user, employeeId);
});
