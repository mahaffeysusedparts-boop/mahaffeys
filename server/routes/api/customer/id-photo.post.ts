import { defineHandler } from "nitro";
import { assertBodySize, readBody } from "nitro/h3";
import { publicCustomerProfile, requireCustomer } from "../../../utils/customerAuth";
import { storeCustomerPhoto } from "../../../utils/customerMedia";
import { toCustomer, type CustomerRow } from "../../../utils/customers";
import { query } from "../../../utils/db";

export default defineHandler(async (event) => {
  const session = await requireCustomer(event);
  await assertBodySize(event, 3 * 1024 * 1024);
  const body = await readBody<{ idPhotoDataUrl?: unknown }>(event);
  const photoUrl = await storeCustomerPhoto(body.idPhotoDataUrl, `customer-id-${session.customerId}.jpg`);
  await query("UPDATE customers SET id_photo_url = $2, updated_at = NOW() WHERE id = $1", [session.customerId, photoUrl]);
  const saved = await query<CustomerRow>("SELECT * FROM customers WHERE id = $1", [session.customerId]);
  return {
    profile: publicCustomerProfile({
      ...session,
      customer: toCustomer(saved.rows[0]),
    }),
  };
});
