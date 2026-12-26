import { defineHandler } from "nitro";
import { getQuery } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { query } from "../../../utils/db";
import { CUSTOMER_LOOKUP_SQL, lookupSearchParams, toLookupCustomer, type CustomerLookupRow } from "../../../utils/customerLookup";

export default defineHandler(async (event) => {
  await requireUser(event);
  const params = getQuery(event);
  const search = lookupSearchParams(String(params.q || params.search || ""));
  const requestedLimit = Number.parseInt(String(params.limit || "12"), 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(20, Math.max(1, requestedLimit)) : 12;
  const result = await query<CustomerLookupRow>(CUSTOMER_LOOKUP_SQL, [
    search.term,
    search.like,
    search.digitsLike,
    search.exact,
    search.digits,
    search.plate,
    limit,
  ]);
  return { customers: result.rows.map(toLookupCustomer) };
});
