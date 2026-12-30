import { randomBytes, randomUUID } from 'node:crypto';
import { createError } from 'nitro/h3';
import type { PublicUser } from './auth';
import { query, withTransaction } from './db';
import { auditFor, recordAudit } from './audit';
import {
  BIN_CODE_ALPHABET,
  BIN_CODE_LENGTH,
  isBinCode,
  nextBinWeight,
  parseBinWeight,
  roundBinLbs,
  wouldGoNegative,
  type MaterialBinAction,
  type MaterialBinEvent,
  type MaterialBinMaterial,
  type MaterialBinRecord,
  type MaterialBinWeightAction,
} from '../../src/utils/materialBins';

const fail = (message: string, code = 400): never => {
  throw createError({ statusCode: code, statusMessage: message });
};

interface BinRow {
  id: string;
  code: string;
  name: string;
  material_id: string;
  material_name: string;
  location: string | null;
  notes: string | null;
  current_lbs: string | number;
  archived_at: Date | string | null;
  created_at: Date | string;
  created_by: string;
  updated_at: Date | string;
  updated_by: string | null;
  updated_by_name: string | null;
}

interface EventRow {
  id: string;
  bin_id: string;
  action: MaterialBinAction;
  amount_lbs: string | number | null;
  before_lbs: string | number;
  after_lbs: string | number;
  note: string | null;
  actor_id: string;
  actor_name: string;
  source_ticket_id: string | null;
  source_line_id: string | null;
  corrects_event_id: string | null;
  created_at: Date | string;
}

const asIso = (value: Date | string) => (value instanceof Date ? value.toISOString() : value);
const asLbs = (value: string | number | null | undefined) => roundBinLbs(Number(value ?? 0));

function toBin(row: BinRow): MaterialBinRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    materialId: row.material_id,
    materialName: row.material_name,
    location: row.location,
    notes: row.notes,
    currentLbs: asLbs(row.current_lbs),
    archivedAt: row.archived_at ? asIso(row.archived_at) : null,
    createdAt: asIso(row.created_at),
    createdBy: row.created_by,
    updatedAt: asIso(row.updated_at),
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
  };
}

function toEvent(row: EventRow): MaterialBinEvent {
  return {
    id: row.id,
    binId: row.bin_id,
    action: row.action,
    amountLbs: row.amount_lbs == null ? null : asLbs(row.amount_lbs),
    beforeLbs: asLbs(row.before_lbs),
    afterLbs: asLbs(row.after_lbs),
    note: row.note,
    actorId: row.actor_id,
    actorName: row.actor_name,
    sourceTicketId: row.source_ticket_id,
    sourceLineId: row.source_line_id,
    correctsEventId: row.corrects_event_id,
    createdAt: asIso(row.created_at),
  };
}

function cleanText(value: unknown, label: string, max: number, required = false): string | null {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!text) {
    if (required) fail(`${label} is required`);
    return null;
  }
  if (text.length > max) fail(`${label} is too long`);
  return text;
}

function newBinCode(): string {
  const bytes = randomBytes(BIN_CODE_LENGTH);
  return Array.from(bytes, (byte) => BIN_CODE_ALPHABET[byte % BIN_CODE_ALPHABET.length]).join('');
}

export function canManageMaterialBins(role: string): boolean {
  return role === 'admin';
}

export async function listBinMaterials(): Promise<MaterialBinMaterial[]> {
  const result = await query<{ value: unknown }>("SELECT value FROM app_state WHERE key = 'mahaffeys_metals'");
  const rows = Array.isArray(result.rows[0]?.value) ? result.rows[0].value : [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== 'object') return [];
    const metal = row as { id?: unknown; name?: unknown; category?: unknown; code?: unknown };
    const id = String(metal.id ?? '').trim();
    const name = String(metal.name ?? '').trim();
    if (!id || !name) return [];
    return [{
      id,
      name,
      category: String(metal.category ?? '').trim(),
      code: String(metal.code ?? '').trim(),
    }];
  });
}

async function materialById(materialId: string): Promise<MaterialBinMaterial> {
  const material = (await listBinMaterials()).find((row) => row.id === materialId);
  if (!material) fail('Pick a material from the scrap price list');
  return material;
}

async function insertEvent(
  client: { query: typeof query },
  binId: string,
  user: PublicUser,
  action: MaterialBinAction,
  beforeLbs: number,
  afterLbs: number,
  extras: {
    amountLbs?: number | null;
    note?: string | null;
    sourceTicketId?: string | null;
    sourceLineId?: string | null;
    correctsEventId?: string | null;
  } = {},
): Promise<MaterialBinEvent> {
  const id = `bin-event-${randomUUID()}`;
  const result = await client.query<EventRow>(
    `INSERT INTO material_bin_events (
      id, bin_id, action, amount_lbs, before_lbs, after_lbs, note,
      actor_id, actor_name, source_ticket_id, source_line_id, corrects_event_id
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    RETURNING *`,
    [
      id,
      binId,
      action,
      extras.amountLbs ?? null,
      beforeLbs,
      afterLbs,
      extras.note ?? null,
      user.id,
      user.fullName,
      extras.sourceTicketId ?? null,
      extras.sourceLineId ?? null,
      extras.correctsEventId ?? null,
    ],
  );
  return toEvent(result.rows[0]);
}

export async function listMaterialBins(includeArchived = false): Promise<MaterialBinRecord[]> {
  const result = await query<BinRow>(
    `SELECT * FROM material_bins
     WHERE $1::boolean OR archived_at IS NULL
     ORDER BY material_name, name, code`,
    [includeArchived],
  );
  return result.rows.map(toBin);
}

export async function getMaterialBinByCode(code: string): Promise<MaterialBinRecord> {
  if (!isBinCode(code)) fail('That bin code is not valid', 404);
  const result = await query<BinRow>('SELECT * FROM material_bins WHERE code = $1', [code]);
  if (!result.rows[0]) fail('That bin was not found', 404);
  return toBin(result.rows[0]);
}

export async function listMaterialBinEvents(binId: string, limit = 40): Promise<MaterialBinEvent[]> {
  const result = await query<EventRow>(
    `SELECT * FROM material_bin_events WHERE bin_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
    [binId, Math.min(Math.max(limit, 1), 200)],
  );
  return result.rows.map(toEvent);
}

export async function createMaterialBin(
  input: { name?: unknown; materialId?: unknown; location?: unknown; notes?: unknown },
  user: PublicUser,
): Promise<MaterialBinRecord> {
  if (!canManageMaterialBins(user.role)) fail('Only an administrator can create bins', 403);
  const name = cleanText(input.name, 'Bin name', 80, true)!;
  const materialId = cleanText(input.materialId, 'Material', 80, true)!;
  const material = await materialById(materialId);
  const location = cleanText(input.location, 'Location', 80);
  const notes = cleanText(input.notes, 'Notes', 400);

  return withTransaction(async (client) => {
    let code = newBinCode();
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const taken = await client.query('SELECT 1 FROM material_bins WHERE code = $1', [code]);
      if (!taken.rows[0]) break;
      code = newBinCode();
    }
    const id = `bin-${randomUUID()}`;
    const inserted = await client.query<BinRow>(
      `INSERT INTO material_bins (
        id, code, name, material_id, material_name, location, notes, current_lbs, created_by, updated_by, updated_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$8,$9)
      RETURNING *`,
      [id, code, name, material.id, material.name, location, notes, user.id, user.fullName],
    );
    await insertEvent(client, id, user, 'CREATED', 0, 0, { note: notes });
    return toBin(inserted.rows[0]);
  }).then(async (bin) => {
    await recordAudit(auditFor(user, {
      action: 'material_bin.create',
      entity: 'material_bin',
      entityId: bin.id,
      detail: { code: bin.code, name: bin.name, materialId: bin.materialId },
    }));
    return bin;
  });
}

export async function updateMaterialBin(
  code: string,
  input: { name?: unknown; materialId?: unknown; location?: unknown; notes?: unknown },
  user: PublicUser,
): Promise<MaterialBinRecord> {
  if (!canManageMaterialBins(user.role)) fail('Only an administrator can edit bins', 403);
  const current = await getMaterialBinByCode(code);
  if (current.archivedAt) fail('Archived bins cannot be edited', 409);
  const name = input.name === undefined ? current.name : cleanText(input.name, 'Bin name', 80, true)!;
  const material = input.materialId === undefined ? { id: current.materialId, name: current.materialName } : await materialById(cleanText(input.materialId, 'Material', 80, true)!);
  const location = input.location === undefined ? current.location : cleanText(input.location, 'Location', 80);
  const notes = input.notes === undefined ? current.notes : cleanText(input.notes, 'Notes', 400);

  return withTransaction(async (client) => {
    const locked = await client.query<BinRow>('SELECT * FROM material_bins WHERE code = $1 FOR UPDATE', [code]);
    if (!locked.rows[0]) fail('That bin was not found', 404);
    const before = toBin(locked.rows[0]);
    const updated = await client.query<BinRow>(
      `UPDATE material_bins
       SET name = $2, material_id = $3, material_name = $4, location = $5, notes = $6,
           updated_at = NOW(), updated_by = $7, updated_by_name = $8
       WHERE code = $1
       RETURNING *`,
      [code, name, material.id, material.name, location, notes, user.id, user.fullName],
    );
    await insertEvent(client, before.id, user, 'UPDATED', before.currentLbs, before.currentLbs, {
      note: `Renamed or updated ${before.name}`,
    });
    return toBin(updated.rows[0]);
  }).then(async (bin) => {
    await recordAudit(auditFor(user, {
      action: 'material_bin.update',
      entity: 'material_bin',
      entityId: bin.id,
      detail: { code: bin.code, name: bin.name, materialId: bin.materialId },
    }));
    return bin;
  });
}

export async function setMaterialBinArchived(code: string, archived: boolean, user: PublicUser): Promise<MaterialBinRecord> {
  if (!canManageMaterialBins(user.role)) fail('Only an administrator can archive bins', 403);
  return withTransaction(async (client) => {
    const locked = await client.query<BinRow>('SELECT * FROM material_bins WHERE code = $1 FOR UPDATE', [code]);
    if (!locked.rows[0]) fail('That bin was not found', 404);
    const before = toBin(locked.rows[0]);
    if (archived && before.archivedAt) return before;
    if (!archived && !before.archivedAt) return before;
    const updated = await client.query<BinRow>(
      `UPDATE material_bins
       SET archived_at = $2, updated_at = NOW(), updated_by = $3, updated_by_name = $4
       WHERE code = $1
       RETURNING *`,
      [code, archived ? new Date() : null, user.id, user.fullName],
    );
    await insertEvent(client, before.id, user, archived ? 'ARCHIVED' : 'RESTORED', before.currentLbs, before.currentLbs);
    return toBin(updated.rows[0]);
  }).then(async (bin) => {
    await recordAudit(auditFor(user, {
      action: archived ? 'material_bin.archive' : 'material_bin.restore',
      entity: 'material_bin',
      entityId: bin.id,
      detail: { code: bin.code, name: bin.name },
    }));
    return bin;
  });
}

export async function applyMaterialBinWeight(
  code: string,
  input: {
    action?: unknown;
    amountLbs?: unknown;
    note?: unknown;
    confirmNegative?: unknown;
    sourceTicketId?: unknown;
    sourceLineId?: unknown;
  },
  user: PublicUser,
): Promise<{ bin: MaterialBinRecord; event: MaterialBinEvent }> {
  const action = String(input.action ?? '') as MaterialBinWeightAction;
  if (action !== 'ADD' && action !== 'REMOVE' && action !== 'SET') fail('Choose add, remove, or set balance');
  const amount = parseBinWeight(input.amountLbs);
  if (amount == null) fail('Enter a weight in pounds');
  if (action !== 'SET' && amount <= 0) fail('Enter a weight greater than zero');
  if (action === 'SET' && amount < 0 && user.role !== 'admin') fail('Only an administrator can set a negative balance');
  const note = cleanText(input.note, 'Note', 240);
  const sourceTicketId = cleanText(input.sourceTicketId, 'Ticket', 80);
  const sourceLineId = cleanText(input.sourceLineId, 'Ticket line', 80);
  const confirmNegative = input.confirmNegative === true;

  return withTransaction(async (client) => {
    const locked = await client.query<BinRow>('SELECT * FROM material_bins WHERE code = $1 FOR UPDATE', [code]);
    if (!locked.rows[0]) fail('That bin was not found', 404);
    const before = toBin(locked.rows[0]);
    if (before.archivedAt) fail('This bin is archived and can only be viewed', 409);
    const after = nextBinWeight(action, before.currentLbs, amount);
    if (wouldGoNegative(after)) {
      if (user.role !== 'admin' || !confirmNegative) {
        fail(
          user.role === 'admin'
            ? `This would take the bin to ${after} lb. Confirm to go below zero.`
            : `This bin only has ${before.currentLbs} lb. Removing ${amount} lb would go below zero.`,
          409,
        );
      }
    }
    const updated = await client.query<BinRow>(
      `UPDATE material_bins
       SET current_lbs = $2, updated_at = NOW(), updated_by = $3, updated_by_name = $4
       WHERE id = $1
       RETURNING *`,
      [before.id, after, user.id, user.fullName],
    );
    const event = await insertEvent(client, before.id, user, action, before.currentLbs, after, {
      amountLbs: amount,
      note,
      sourceTicketId,
      sourceLineId,
    });
    return { bin: toBin(updated.rows[0]), event };
  }).then(async (result) => {
    await recordAudit(auditFor(user, {
      action: `material_bin.${action.toLowerCase()}`,
      entity: 'material_bin',
      entityId: result.bin.id,
      detail: {
        code: result.bin.code,
        amountLbs: amount,
        beforeLbs: result.event.beforeLbs,
        afterLbs: result.event.afterLbs,
        note,
        sourceTicketId,
      },
    }));
    return result;
  });
}

export async function correctMaterialBin(
  code: string,
  input: { eventId?: unknown; balanceLbs?: unknown; note?: unknown; confirmNegative?: unknown },
  user: PublicUser,
): Promise<{ bin: MaterialBinRecord; event: MaterialBinEvent }> {
  if (!canManageMaterialBins(user.role)) fail('Only an administrator can correct bin history', 403);
  const note = cleanText(input.note, 'Correction note', 240, true)!;
  const eventId = cleanText(input.eventId, 'History entry', 80);
  const requestedBalance = input.balanceLbs === undefined ? null : parseBinWeight(input.balanceLbs);
  if (input.balanceLbs !== undefined && requestedBalance == null) fail('Enter the corrected balance in pounds');
  const confirmNegative = input.confirmNegative === true;

  return withTransaction(async (client) => {
    const locked = await client.query<BinRow>('SELECT * FROM material_bins WHERE code = $1 FOR UPDATE', [code]);
    if (!locked.rows[0]) fail('That bin was not found', 404);
    const before = toBin(locked.rows[0]);
    let after = requestedBalance;
    if (eventId) {
      const original = await client.query<EventRow>('SELECT * FROM material_bin_events WHERE id = $1 AND bin_id = $2', [eventId, before.id]);
      if (!original.rows[0]) fail('That history entry was not found', 404);
      const entry = toEvent(original.rows[0]);
      if (!['ADD', 'REMOVE', 'SET', 'CORRECT'].includes(entry.action)) fail('That history entry cannot be reversed');
      if (after == null) after = roundBinLbs(before.currentLbs - (entry.afterLbs - entry.beforeLbs));
    }
    if (after == null) fail('Enter the corrected balance or pick a history entry to reverse');
    after = roundBinLbs(after);
    if (wouldGoNegative(after) && !confirmNegative) {
      fail(`This correction would take the bin to ${after} lb. Confirm to go below zero.`, 409);
    }
    const updated = await client.query<BinRow>(
      `UPDATE material_bins
       SET current_lbs = $2, updated_at = NOW(), updated_by = $3, updated_by_name = $4
       WHERE id = $1
       RETURNING *`,
      [before.id, after, user.id, user.fullName],
    );
    const event = await insertEvent(client, before.id, user, 'CORRECT', before.currentLbs, after, {
      amountLbs: roundBinLbs(after - before.currentLbs),
      note,
      correctsEventId: eventId,
    });
    return { bin: toBin(updated.rows[0]), event };
  }).then(async (result) => {
    await recordAudit(auditFor(user, {
      action: 'material_bin.correct',
      entity: 'material_bin',
      entityId: result.bin.id,
      detail: {
        code: result.bin.code,
        beforeLbs: result.event.beforeLbs,
        afterLbs: result.event.afterLbs,
        note,
        correctsEventId: eventId,
      },
    }));
    return result;
  });
}

export async function lookupWeightTicketsForBin(search: string): Promise<Array<{
  id: string;
  ticketNumber: string;
  material: string;
  netLbs: number;
  weighedAt: string;
}>> {
  const needle = search.trim().slice(0, 80);
  const result = await query<{
    id: string;
    ticket_number: string;
    material: string;
    net_lbs: string | number;
    weighed_at: Date | string;
  }>(
    `SELECT id::text, ticket_number, material, net_lbs, weighed_at
     FROM weight_tickets
     WHERE $1 = '' OR ticket_number ILIKE '%' || $1 || '%' OR material ILIKE '%' || $1 || '%'
     ORDER BY weighed_at DESC
     LIMIT 20`,
    [needle],
  );
  return result.rows.map((row) => ({
    id: row.id,
    ticketNumber: row.ticket_number,
    material: row.material,
    netLbs: asLbs(row.net_lbs),
    weighedAt: asIso(row.weighed_at),
  }));
}
