import { defineHandler } from "nitro";
import { requireUser } from "../../../../utils/auth";
import { myTraining } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  return myTraining(user);
});
