import { defineHandler } from 'nitro';
import { createError, readBody } from 'nitro/h3';
import { requireUser } from '../../../utils/auth';
import { auditFor, recordAudit } from '../../../utils/audit';
import { saveScaleZero } from '../../../utils/scaleZeros';

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const body = await readBody<{ scaleId?: unknown; offsetLbs?: unknown }>(event);
  const scaleId = typeof body?.scaleId === 'string' ? body.scaleId.trim() : '';
  const offsetLbs = Number(body?.offsetLbs);
  if (!scaleId || scaleId.length > 120) throw createError({ statusCode: 400, statusMessage: 'Scale is required' });
  if (!Number.isFinite(offsetLbs) || Math.abs(offsetLbs) > 1_000_000) {
    throw createError({ statusCode: 400, statusMessage: 'Zero offset is not a valid weight' });
  }
  const record = await saveScaleZero({
    scaleId,
    offsetLbs,
    setBy: user.fullName,
    setById: user.id,
  });
  await recordAudit(auditFor(user, {
    action: 'scale.zero',
    entity: 'scale',
    entityId: scaleId,
    detail: { offsetLbs: record.offsetLbs, setAt: record.setAt },
  }));
  return record;
});
