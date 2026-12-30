import { randomUUID } from 'node:crypto';
import { createError } from 'nitro/h3';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import type { PublicUser } from './auth';
import { query, withTransaction } from './db';
import { auditFor, recordAudit } from './audit';
import { lockFinancialState, putState, stateValue } from './financialState';
import { projectOneTicket } from './ticketSync';
import { applyTicketYardBinWeight } from './yardBinWeight';
import { mergeInventory } from './inventory';
import { applyTicketAmendment, isAdminEditableSellerTicket, isVoidedSellerTicket, ticketAmendRevision, type TicketAmendInput } from '../../src/utils/ticketAmend';
import type { CashDrawerLog, MetalGrade, PullYardVehicle, Ticket } from '../../src/types/scrap';

const fail = (message: string, code = 409): never => { throw createError({ statusCode: code, statusMessage: message }); };

const lineSchema = z.object({
  id: z.string().trim().min(1).max(120),
  metalGradeId: z.string().trim().min(1).max(120),
  grossWeight: z.number().finite().nonnegative(),
  tareWeight: z.number().finite().nonnegative(),
  deductionPercent: z.number().finite().min(0).max(100).optional(),
  deductionReason: z.string().max(500).optional(),
  ratePerLb: z.number().finite().nonnegative(),
}).strict();

export const ticketAmendSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  revision: z.number().int().nonnegative(),
  customerId: z.string().max(120).optional(),
  customerName: z.string().trim().min(1).max(200).optional(),
  customerPhone: z.string().max(80).optional(),
  customerAddress: z.string().max(1000).optional(),
  customerIdNumber: z.string().max(120).optional(),
  vehicleLicensePlate: z.string().max(80).optional(),
  notes: z.string().max(4000).optional(),
  payoutMethod: z.enum(['Cash', 'Check', 'ACH Direct Transfer', 'Yard Credit']).optional(),
  checkNumber: z.string().max(120).optional(),
  scrapLines: z.array(lineSchema).max(200).optional(),
  carRecord: z.record(z.unknown()).optional(),
  addedCaptures: z.record(z.string().max(1000000).optional()).optional(),
  settleCashDifference: z.boolean().optional(),
}).strict();

export function requireTicketAmendAdmin(user: PublicUser) {
  if (user.role !== 'admin') fail('Only an administrator can edit a finalized seller ticket', 403);
}

async function loadTicket(client: PoolClient, id: string): Promise<{ ticket: Ticket; canonical: boolean }> {
  const canonical = (await client.query('SELECT document FROM scrap_buying_tickets WHERE ticket_id=$1 FOR UPDATE', [id])).rows[0]?.document as Ticket | undefined;
  if (canonical) return { ticket: canonical, canonical: true };
  const tickets = await stateValue<Ticket[]>(client, 'mahaffeys_tickets', []);
  const ticket = tickets.find((row) => row.id === id);
  if (!ticket) fail('Ticket not found', 404);
  return { ticket, canonical: false };
}

async function persistCanonical(client: PoolClient, previous: Ticket, next: Ticket, user: PublicUser) {
  await client.query('UPDATE scrap_buying_tickets SET revision=$2,stage=$3,document=$4::jsonb,updated_at=NOW() WHERE ticket_id=$1', [next.id, next.buying!.revision, next.buying!.stage, JSON.stringify(next)]);
  const previousIds = new Set((previous.scrapLines ?? []).map((line) => line.id));
  for (const line of next.scrapLines ?? []) {
    if (previousIds.has(line.id)) {
      await client.query('UPDATE scrap_buying_lines SET document=$3::jsonb, active=TRUE WHERE id=$1 AND ticket_id=$2', [line.id, next.id, JSON.stringify(line)]);
    } else {
      await client.query('INSERT INTO scrap_buying_lines(id,ticket_id,document,source_cycle_id) VALUES($1,$2,$3::jsonb,NULL)', [line.id, next.id, JSON.stringify(line)]);
    }
  }
  for (const line of previous.scrapLines ?? []) {
    if (!(next.scrapLines ?? []).some((row) => row.id === line.id)) {
      await client.query('UPDATE scrap_buying_lines SET active=FALSE WHERE id=$1 AND ticket_id=$2', [line.id, next.id]);
    }
  }
  if (next.buying?.payment) {
    const payment = next.buying.payment;
    if (payment.checkReference) {
      const duplicate = await client.query('SELECT ticket_id FROM scrap_buying_payments WHERE UPPER(BTRIM(check_reference))=UPPER($1) AND ticket_id<>$2', [payment.checkReference, next.id]);
      if (duplicate.rows.length) fail('This actual check number has already been used');
    }
    await client.query(
      `UPDATE scrap_buying_payments SET method=$2, check_reference=$3, document=document || $4::jsonb WHERE ticket_id=$1`,
      [next.id, payment.method, payment.checkReference ?? null, JSON.stringify({ method: payment.method, checkReference: payment.checkReference ?? null, correctedAt: new Date().toISOString(), correctedBy: user.fullName })],
    );
  }
  await client.query(
    'INSERT INTO scrap_buying_events(id,ticket_id,revision,actor_id,idempotency_key,request_hash,action,result) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)',
    [randomUUID(), next.id, next.buying!.revision, user.id, randomUUID(), 'admin-amend', 'ADMIN_AMEND', JSON.stringify(next)],
  );
}

async function syncLinkedVehicle(client: PoolClient, ticket: Ticket, userId: string) {
  if (ticket.ticketType !== 'CAR_SALVAGE' || !ticket.carRecord) return;
  const stored = await stateValue<PullYardVehicle[]>(client, 'mahaffeys_pull_yard_vehicles', []);
  const tickets = await stateValue<Ticket[]>(client, 'mahaffeys_tickets', []);
  const removed = await stateValue<string[]>(client, 'mahaffeys_removed_inventory_vehicles', []);
  const merged = mergeInventory(stored, tickets.map((row) => row.id === ticket.id ? ticket : row), removed);
  const next = merged.map((vehicle) => {
    if (vehicle.sourceTicketId !== ticket.id && vehicle.id !== `veh-ticket-${ticket.id}`) return vehicle;
    return {
      ...vehicle,
      year: ticket.carRecord!.year,
      make: ticket.carRecord!.make,
      model: ticket.carRecord!.model,
      trim: ticket.carRecord!.trim,
      color: ticket.carRecord!.color,
      vin: ticket.carRecord!.vin,
      photoUrl: ticket.carRecord!.photoUrl || ticket.complianceCaptures?.vehiclePhotoUrl || vehicle.photoUrl,
      purchasePrice: ticket.carRecord!.purchasePrice ?? ticket.finalPayout,
      notes: ticket.carRecord!.notes || ticket.notes,
    };
  });
  if (JSON.stringify(next) !== JSON.stringify(stored) || !stored.length) {
    const recoveredOnly = next.filter((vehicle) => stored.some((row) => row.id === vehicle.id) || vehicle.sourceTicketId === ticket.id);
    if (stored.length) await putState(client, 'mahaffeys_pull_yard_vehicles', next.filter((vehicle) => stored.some((row) => row.id === vehicle.id)), userId);
    void recoveredOnly;
  }
}

async function settleCashDrawer(client: PoolClient, previous: Ticket, next: Ticket, user: PublicUser) {
  if (!next.payoutSettlement || next.payoutSettlement.status !== 'SETTLED') return;
  if (previous.payoutSettlement?.status === 'SETTLED') return;
  const method = next.buying?.payment?.method ?? next.payoutMethod;
  if (method !== 'Cash') return;
  const difference = next.payoutSettlement.difference;
  if (Math.abs(difference) < 0.005) return;
  const drawer = await stateValue<CashDrawerLog[]>(client, 'mahaffeys_cash_drawer', []);
  const balance = [...drawer].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0]?.balanceAfter ?? 0;
  const amount = Math.round(-difference * 100) / 100;
  const entry: CashDrawerLog = {
    id: `amend-${next.id}-${next.payoutSettlement.settledAt}`,
    ticketId: next.id,
    timestamp: next.payoutSettlement.settledAt ?? new Date().toISOString(),
    type: 'PAYOUT_DISBURSEMENT',
    amount,
    operatorName: user.fullName,
    balanceAfter: Math.round((balance + amount) * 100) / 100,
    notes: `Admin payout correction for ticket ${next.id}: original paid $${next.payoutSettlement.originalPaid.toFixed(2)}, corrected $${next.payoutSettlement.correctedPayout.toFixed(2)}`,
  };
  await putState(client, 'mahaffeys_cash_drawer', [...drawer, entry], user.id);
}

export async function executeTicketAmend(id: string, input: TicketAmendInput, user: PublicUser) {
  requireTicketAmendAdmin(user);
  const committed = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const { ticket: previous, canonical } = await loadTicket(client, id);
    if (isVoidedSellerTicket(previous)) fail('Voided tickets cannot be edited');
    if (!isAdminEditableSellerTicket(previous)) fail('Only finalized or paid seller tickets can be corrected here');
    if (input.revision !== ticketAmendRevision(previous)) fail('Ticket changed on another workstation. Refresh before continuing.');
    if (input.customerId) {
      const seller = (await client.query('SELECT id FROM customers WHERE id=$1', [input.customerId])).rows[0];
      if (!seller) fail('The linked seller profile no longer exists', 404);
    }
    const metals = await stateValue<MetalGrade[]>(client, 'mahaffeys_metals', []);
    let applied: ReturnType<typeof applyTicketAmendment>;
    try {
      applied = applyTicketAmendment(previous, input, metals, { id: user.id, name: user.fullName });
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Ticket edit rejected', 400);
    }
    const next = applied!.ticket;
    if (canonical) await persistCanonical(client, previous, next, user);
    else await projectOneTicket(client, next, user.id);
    if (canonical) await projectOneTicket(client, next, user.id);
    if (canonical && previous.scrapLines) {
      await applyTicketYardBinWeight(client, next, new Set((previous.scrapLines ?? []).map((line) => line.id)), user.id);
    }
    await settleCashDrawer(client, previous, next, user);
    await syncLinkedVehicle(client, next, user.id);
    return { previous, next, edit: applied!.edit };
  });

  await recordAudit(auditFor(user, {
    action: 'purchase.amended',
    entity: 'purchase',
    entityId: committed.next.id,
    detail: { reason: committed.edit.reason, revision: committed.edit.revision, changes: committed.edit.changes, payoutSettlement: committed.next.payoutSettlement ?? null },
  }));

  // HOOK: Google Analytics Measurement Protocol correction for completed tickets.
  // If de-duplicated completion events land on main, emit a correction here keyed by
  // ticket id plus this amendment revision so the original completion is not counted twice.

  return committed.next;
}

export async function readTicketAmendments(id: string, user: PublicUser) {
  requireTicketAmendAdmin(user);
  const canonical = (await query('SELECT document FROM scrap_buying_tickets WHERE ticket_id=$1', [id])).rows[0]?.document as Ticket | undefined;
  const ticket = canonical ?? (await query('SELECT value FROM app_state WHERE key=$1', ['mahaffeys_tickets'])).rows[0]?.value?.find?.((row: Ticket) => row.id === id);
  if (!ticket) fail('Ticket not found', 404);
  return { ticketId: id, adminEdited: !!ticket.adminEdited, history: ticket.adminEditHistory ?? [], payoutSettlement: ticket.payoutSettlement ?? null };
}
