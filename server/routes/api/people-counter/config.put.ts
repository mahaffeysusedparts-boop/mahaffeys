import { defineHandler } from 'nitro';
import { createError, readBody } from 'nitro/h3';
import { requireAdmin } from '../../../utils/auth';
import { saveStoredConfig } from '../../../utils/peopleCounter';
import { PEOPLE_COUNTER_DEFAULTS, type PeopleCounterConfig } from '../../../../src/utils/peopleCounter';
import { auditFor, recordAudit } from '../../../utils/audit';

export default defineHandler(async (event) => {
  const user = await requireAdmin(event);
  const body = await readBody<PeopleCounterConfig>(event);
  if (!body || !Array.isArray(body.counters)) throw createError({ statusCode: 400, statusMessage: 'Counting zones are required' });
  const allowed = new Set(PEOPLE_COUNTER_DEFAULTS.counters.map((counter) => counter.id));
  if (body.counters.some((counter) => !allowed.has(counter.id))) {
    throw createError({ statusCode: 400, statusMessage: 'Only the lobby and scale counters can be configured' });
  }
  const saved = await saveStoredConfig({ ...PEOPLE_COUNTER_DEFAULTS, ...body, counters: body.counters }, user);
  await recordAudit(auditFor(user, { action: 'people-counter.config', entity: 'people_counter', detail: { counters: saved.counters.map((counter) => counter.id) } }));
  return saved;
});
