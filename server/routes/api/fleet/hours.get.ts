import { defineHandler } from "nitro";
import { getQuery } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { listHourReadings } from "../../../utils/fleetHours";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const equipmentId = String(getQuery(event).equipmentId ?? "");
  return listHourReadings(user, equipmentId);
});
