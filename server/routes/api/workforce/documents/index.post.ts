import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { requireUser } from "../../../../utils/auth";
import { acceptWorkforceFile, readWorkforceForm, uploadError } from "../../../../utils/workforceFiles";
import { addDocument } from "../../../../utils/workforce";

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const { fields, files } = await readWorkforceForm(event);
  const upload = files[0] ? acceptWorkforceFile(files[0]) : null;
  const error = upload ? uploadError(upload) : "Choose a W-4 or I-9 file.";
  if (error || !upload || !upload.ok) throw createError({ statusCode: 400, statusMessage: error || "Choose a W-4 or I-9 file." });
  return addDocument(user, fields, upload.file);
});
