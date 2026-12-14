import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { acceptWorkforceFile, readWorkforceForm, uploadError } from "../../../../utils/workforceFiles";
import { createIncident } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const { fields, files } = await readWorkforceForm(event);
  const accepted = files.slice(0, 4).map((file) => acceptWorkforceFile(file));
  const invalid = accepted.map((file) => uploadError(file)).find((error) => error);
  if (invalid) throw createError({ statusCode: 400, statusMessage: invalid });
  return createIncident(user, fields, accepted.flatMap((file) => file.ok ? [file.file] : []));
});
