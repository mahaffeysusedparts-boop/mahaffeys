import { defineHandler } from "nitro";
import { publicCustomerProfile, requireCustomer } from "../../../utils/customerAuth";

export default defineHandler(async (event) => {
  const session = await requireCustomer(event);
  return { profile: publicCustomerProfile(session) };
});
