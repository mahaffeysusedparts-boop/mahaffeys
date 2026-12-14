import { randomUUID } from 'node:crypto';
import { createError, type H3Event } from 'nitro/h3';
import { z } from 'zod';
import { requireUser, type PublicUser } from './auth';
import { query } from './db';
import { recordAudit } from './audit';
import { applyWeightTicketEdit, assertWeightOnly, buildWeightWeigh, weightTicketFields, type WeightTicketDocument, type WeightTicketEdit } from '../../src/utils/weightTicket';
import type { SplitWeightRecord } from '../../src/utils/splitWeigh';

const fail = (message: string, code = 409): never => { throw createError({ statusCode: code, statusMessage: message }); };

export async function weightTicketUser(event: H3Event): Promise<PublicUser> {
  const user = await requireUser(event);
  if (user.status !== 'approved' || !['scale_operator', 'yard_manager', 'admin'].includes(user.role)) {
    fail('Only scale staff can use weight tickets', 403);
  }
  return user;
}

const stageSchema = z.object({
  label: z.string().trim().min(1).max(40),
  weightLbs: z.number().finite().positive().max(1000000000),
  photoUrl: z.string().regex(/^\/api\/uploads\/[0-9a-fA-F-]{36}$/).optional(),
}).strict();
const stagesSchema = z.object({
  grossStages: z.array(stageSchema).max(12).optional(),
  tareStages: z.array(stageSchema).max(12).optional(),
}).strict();

export const createWeightTicketSchema = z.object({
  driverName: z.string().max(120).optional(),
  companyName: z.string().max(160).optional(),
  truckNumber: z.string().max(40).optional(),
  trailerNumber: z.string().max(40).optional(),
  material: z.string().max(160).optional(),
  grossLbs: z.number().finite().nonnegative().max(1000000000),
  tareLbs: z.number().finite().nonnegative().max(1000000000),
  weighedAt: z.string().datetime(),
  stages: stagesSchema.optional(),
  source: z.enum(['PURCHASE', 'WEIGHT_ONLY']),
  sourceTicketId: z.string().trim().min(1).max(120).optional(),
  sourceLineId: z.string().trim().min(1).max(120).optional(),
  weighKey: z.string().trim().min(1).max(200).optional(),
}).strict();

export const editWeightTicketSchema = z.object({
  driverName: z.string().max(120).optional(),
  companyName: z.string().max(160).optional(),
  truckNumber: z.string().max(40).optional(),
  trailerNumber: z.string().max(40).optional(),
  material: z.string().max(160).optional(),
}).strict();

function photosOf(stages: SplitWeightRecord): string[] {
  return [...(stages.grossStages ?? []), ...(stages.tareStages ?? [])].flatMap((stage) => stage.photoUrl ? [stage.photoUrl] : []);
}

function toDocument(row: { document: WeightTicketDocument }): WeightTicketDocument {
  return row.document;
}

async function insertEvent(ticketId: string, user: PublicUser, action: 'CREATED' | 'PRINTED' | 'REPRINTED' | 'EDITED', before: WeightTicketDocument | null, after: WeightTicketDocument) {
  await query(
    'INSERT INTO weight_ticket_events(id,ticket_id,actor_id,actor_name,action,before_document,after_document) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',
    [randomUUID(), ticketId, user.id, user.fullName, action, before ? JSON.stringify(before) : null, JSON.stringify(after)],
  );
}

export async function createWeightTicket(input: z.infer<typeof createWeightTicketSchema>, user: PublicUser): Promise<WeightTicketDocument> {
  assertWeightOnly(input);
  if (input.source === 'PURCHASE' && !input.sourceTicketId) fail('A purchase weight ticket needs the scale ticket it came from', 400);
  if (input.sourceLineId && input.sourceTicketId) {
    const existing = await query<{ document: WeightTicketDocument }>('SELECT document FROM weight_tickets WHERE source_ticket_id=$1 AND source_line_id=$2', [input.sourceTicketId, input.sourceLineId]);
    if (existing.rows[0]) return toDocument(existing.rows[0]);
  }
  if (input.weighKey && input.sourceTicketId) {
    const existing = await query<{ document: WeightTicketDocument }>('SELECT document FROM weight_tickets WHERE source_ticket_id=$1 AND weigh_key=$2', [input.sourceTicketId, input.weighKey]);
    if (existing.rows[0]) return toDocument(existing.rows[0]);
  }
  const weigh = buildWeightWeigh({ grossLbs: input.grossLbs, tareLbs: input.tareLbs, weighedAt: input.weighedAt, stages: input.stages });
  const fields = weightTicketFields(input);
  const id = randomUUID();
  const number = await query<{ ticket_number: string }>("SELECT 'WT-' || lpad(nextval('weight_ticket_number_seq')::text, 6, '0') AS ticket_number");
  const ticketNumber = number.rows[0].ticket_number;
  const now = new Date().toISOString();
  const document: WeightTicketDocument = {
    ...fields, ...weigh, id, ticketNumber, operatorId: user.id, operatorName: user.fullName,
    source: input.source, sourceTicketId: input.sourceTicketId, sourceLineId: input.sourceLineId,
    createdAt: now, reprintCount: 0, printed: false,
  };
  await query(
    `INSERT INTO weight_tickets(id,ticket_number,weighed_at,operator_id,operator_name,driver_name,company_name,truck_number,trailer_number,material,gross_lbs,tare_lbs,net_lbs,unit,split_weight,stages,photos,source,source_ticket_id,source_line_id,weigh_key,reprint_count,document)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'LBS',$14,$15::jsonb,$16::jsonb,$17,$18,$19,$20,0,$21::jsonb)`,
    [id, ticketNumber, weigh.weighedAt, user.id, user.fullName, fields.driverName, fields.companyName, fields.truckNumber, fields.trailerNumber, fields.material, weigh.grossLbs, weigh.tareLbs, weigh.netLbs, weigh.splitWeight, JSON.stringify(weigh.stages), JSON.stringify(photosOf(weigh.stages)), input.source, input.sourceTicketId ?? null, input.sourceLineId ?? null, input.weighKey ?? null, JSON.stringify(document)],
  );
  await insertEvent(id, user, 'CREATED', null, document);
  await recordAudit({ userId: user.id, userName: user.fullName, action: 'weight_ticket.created', entity: 'weight_ticket', entityId: ticketNumber, detail: { source: input.source, grossLbs: weigh.grossLbs, tareLbs: weigh.tareLbs, netLbs: weigh.netLbs, splitWeight: weigh.splitWeight } });
  return document;
}

export async function listWeightTickets(search: string): Promise<WeightTicketDocument[]> {
  const result = await query<{ document: WeightTicketDocument }>(
    `SELECT document FROM weight_tickets
     WHERE $1 = '' OR ticket_number ILIKE '%' || $1 || '%' OR driver_name ILIKE '%' || $1 || '%'
       OR company_name ILIKE '%' || $1 || '%' OR truck_number ILIKE '%' || $1 || '%'
       OR to_char(weighed_at AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') ILIKE '%' || $1 || '%'
     ORDER BY weighed_at DESC LIMIT 100`,
    [search.trim()],
  );
  return result.rows.map((row) => toDocument(row));
}

export async function getWeightTicket(id: string): Promise<WeightTicketDocument> {
  const result = await query<{ document: WeightTicketDocument }>('SELECT document FROM weight_tickets WHERE id::text=$1 OR ticket_number=$1', [id]);
  if (!result.rows[0]) fail('Weight ticket not found', 404);
  return toDocument(result.rows[0]);
}

export async function markWeightTicketPrinted(id: string, user: PublicUser): Promise<WeightTicketDocument> {
  const current = await getWeightTicket(id);
  const printed = current.printed || current.reprintCount > 0 || Boolean(current.firstPrintedAt);
  const next: WeightTicketDocument = printed
    ? { ...current, reprintCount: current.reprintCount + 1 }
    : { ...current, printed: true, firstPrintedAt: new Date().toISOString(), firstPrintedBy: user.fullName, reprintCount: 0 };
  await query(
    `UPDATE weight_tickets SET document=$2::jsonb, first_printed_at=COALESCE(first_printed_at,$3), first_printed_by=COALESCE(first_printed_by,$4), reprint_count=$5, updated_at=NOW() WHERE id=$1`,
    [current.id, JSON.stringify(next), next.firstPrintedAt ?? null, next.firstPrintedBy ?? null, next.reprintCount],
  );
  await insertEvent(current.id, user, printed ? 'REPRINTED' : 'PRINTED', current, next);
  await recordAudit({ userId: user.id, userName: user.fullName, action: printed ? 'weight_ticket.reprinted' : 'weight_ticket.printed', entity: 'weight_ticket', entityId: current.ticketNumber });
  return next;
}

export async function editWeightTicket(id: string, edit: WeightTicketEdit, user: PublicUser): Promise<WeightTicketDocument> {
  const current = await getWeightTicket(id);
  const { next, changes } = applyWeightTicketEdit(current, edit);
  await query(
    `UPDATE weight_tickets SET document=$2::jsonb, driver_name=$3, company_name=$4, truck_number=$5, trailer_number=$6, material=$7, updated_at=NOW() WHERE id=$1`,
    [current.id, JSON.stringify(next), next.driverName, next.companyName, next.truckNumber, next.trailerNumber, next.material],
  );
  await insertEvent(current.id, user, 'EDITED', current, next);
  await recordAudit({ userId: user.id, userName: user.fullName, action: 'weight_ticket.edited', entity: 'weight_ticket', entityId: current.ticketNumber, detail: { changes, afterPrinting: Boolean(current.printed || current.firstPrintedAt) } });
  return next;
}
