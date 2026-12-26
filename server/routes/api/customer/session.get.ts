import { defineHandler } from "nitro";
import { getCustomerSession, publicCustomerProfile } from "../../../utils/customerAuth";

export default defineHandler(async (event) => {
  const session = await getCustomerSession(event);
  return { profile: session ? publicCustomerProfile(session) : null };
});
