import { defineHandler } from "nitro";
import { createError, getRouterParam } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { deleteContact } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const contactId = getRouterParam(event, "id");
  if (!contactId) throw createError({ statusCode: 400, statusMessage: "Contact is required." });
  return deleteContact(user, contactId);
});
