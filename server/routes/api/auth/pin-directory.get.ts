import { defineHandler } from "nitro";
import { assertPinNetwork, listPinDirectory } from "../../../utils/pinLogin";

export default defineHandler(async (event) => {
  assertPinNetwork(event);
  return { users: await listPinDirectory() };
});
