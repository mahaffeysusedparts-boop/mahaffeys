import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { acceptWorkforceFile, readWorkforceForm, uploadError } from "../../../../utils/workforceFiles";
import { addCertification } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const { fields, files } = await readWorkforceForm(event);
  const upload = files[0] ? acceptWorkforceFile(files[0]) : null;
  const error = uploadError(upload);
  if (error) throw createError({ statusCode: 400, statusMessage: error });
  return addCertification(user, fields, upload && upload.ok ? upload.file : null);
});
