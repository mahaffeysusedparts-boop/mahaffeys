import { defineHandler } from "nitro";
import { requireCustomer } from "../../../utils/customerAuth";
import { listCustomerTickets } from "../../../utils/customerTickets";

export default defineHandler(async (event) => {
  const session = await requireCustomer(event);
  return { tickets: await listCustomerTickets(session.customerId) };
});
