import { defineHandler } from "nitro";
import { requireUser } from "../../../utils/auth";
import { listDueServiceRows } from "../../../utils/fleetHours";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  return listDueServiceRows(user);
});
