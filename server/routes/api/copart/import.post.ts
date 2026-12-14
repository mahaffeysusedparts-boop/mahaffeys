import { defineHandler } from 'nitro';
import { assertBodySize, createError, getRequestHeaders, readBody, readRawBody } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { auditFor, recordAudit } from '../../../utils/audit';
import { importCopartLots } from '../../../utils/yardCloseoutStore';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  await assertBodySize(event, 8 * 1024 * 1024);
  const contentType = getRequestHeaders(event)['content-type'] ?? '';
  const body = contentType.includes('csv') || contentType.includes('text/plain')
    ? await readRawBody(event)
    : await readBody(event);
  if (body == null || body === '') throw createError({ statusCode: 400, statusMessage: 'Send a CSV file or a JSON list of lots' });
  const result = await importCopartLots(body, user);
  await recordAudit(auditFor(user, {
    action: 'copart.import',
    entity: 'copart_lot',
    entityId: 'import',
    detail: { inserted: result.inserted, updated: result.updated, skipped: result.skipped.length },
  }));
  return result;
});
