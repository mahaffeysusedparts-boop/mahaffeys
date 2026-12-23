import { defineHandler } from "nitro";
import { clearCustomerSession } from "../../../utils/customerAuth";

export default defineHandler(async (event) => {
  await clearCustomerSession(event);
  return { ok: true };
});
