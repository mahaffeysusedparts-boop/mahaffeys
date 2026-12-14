import { defineHandler } from "nitro";
import { requireUser } from "../../../utils/auth";
import { linkableUsers } from "../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  return linkableUsers(user);
});
