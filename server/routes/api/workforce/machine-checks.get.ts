import { defineHandler } from "nitro";
import { getQuery } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { listMachineChecks } from "../../../utils/workforce";

export default defineHandler(async (event) => {
  await requireUser(event);
  const equipmentId = String(getQuery(event).equipmentId ?? "");
  return listMachineChecks(equipmentId);
});
