import type { MetalGrade, ScrapTicketLine, Ticket, TicketAdminEdit, TicketFieldChange, TicketPayoutSettlement, ComplianceCaptures, CarIntakeRecord } from '@/types/scrap';
import { validatedBreakdown, validatedItemBreakdown } from '@/utils/weighingContract';

export const PHOTO_KEYS = ['personPhotoUrl', 'idPhotoUrl', 'scrapPermitPhotoUrl', 'vehiclePhotoUrl', 'doorJambVinPhotoUrl', 'licensePlatePhotoUrl', 'loadPhotoUrl', 'signatureUrl'] as const;

export interface TicketAmendLineInput {
  id: string;
  metalGradeId: string;
  grossWeight: number;
  tareWeight: number;
  deductionPercent?: number;
  deductionReason?: string;
  ratePerLb: number;
}

export interface TicketAmendInput {
  reason: string;
  revision: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerIdNumber?: string;
  vehicleLicensePlate?: string;
  notes?: string;
  payoutMethod?: Ticket['payoutMethod'];
  checkNumber?: string;
  scrapLines?: TicketAmendLineInput[];
  carRecord?: Partial<CarIntakeRecord> & { purchasePrice?: number };
  addedCaptures?: Partial<ComplianceCaptures>;
  /** When true, record that the cash difference was actually paid or recovered now. */
  settleCashDifference?: boolean;
}

export function isVoidedSellerTicket(ticket: Pick<Ticket, 'status' | 'buying'>): boolean {
  return ticket.status === 'VOIDED' || ticket.buying?.stage === 'VOIDED';
}

/** Finalized/paid seller tickets that an administrator may correct. Drafts stay on the intake desk. */
export function isAdminEditableSellerTicket(ticket: Ticket): boolean {
  if (isVoidedSellerTicket(ticket)) return false;
  if (ticket.ticketType === 'CAR_SALVAGE') return ticket.status === 'PENDING' || ticket.status === 'COMPLETED';
  if (ticket.buying) return ticket.buying.stage === 'FINALIZED' || ticket.buying.stage === 'PAID';
  return ticket.ticketType === 'SCRAP_METAL' && ticket.status === 'COMPLETED';
}

export function ticketAmendRevision(ticket: Ticket): number {
  return ticket.buying?.revision ?? ticket.adminEditHistory?.length ?? 0;
}

export function originalPaidAmount(ticket: Ticket): number | null {
  if (ticket.buying?.payment) return ticket.buying.payment.amount;
  if (ticket.payoutSettlement) return ticket.payoutSettlement.originalPaid;
  if (ticket.ticketType === 'CAR_SALVAGE' && ticket.status !== 'VOIDED') return ticket.finalPayout;
  if (!ticket.buying && ticket.status === 'COMPLETED') return ticket.finalPayout;
  return null;
}

export function payoutSettlementFor(ticket: Ticket, correctedPayout: number, settled?: { at: string; by: string; amount: number }): TicketPayoutSettlement | undefined {
  const originalPaid = originalPaidAmount(ticket);
  if (originalPaid == null) return undefined;
  const difference = Math.round((correctedPayout - originalPaid) * 100) / 100;
  if (settled && Math.abs(difference) >= 0.005) {
    return { originalPaid, correctedPayout, difference, status: 'SETTLED', settledAt: settled.at, settledBy: settled.by, settledAmount: settled.amount };
  }
  if (Math.abs(difference) < 0.005) return { originalPaid, correctedPayout, difference: 0, status: 'BALANCED' };
  return { originalPaid, correctedPayout, difference, status: difference > 0 ? 'OWED_TO_SELLER' : 'OVERPAID_BY_YARD' };
}

export function payoutDifferenceLabel(settlement?: TicketPayoutSettlement | null): string | null {
  if (!settlement || settlement.status === 'BALANCED') return null;
  const amount = Math.abs(settlement.difference).toFixed(2);
  if (settlement.status === 'SETTLED') return `Payout difference of $${amount} was settled`;
  if (settlement.status === 'OWED_TO_SELLER') return `Yard still owes seller $${amount}`;
  return `Yard overpaid seller by $${amount}`;
}

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function collectTicketChanges(before: Ticket, after: Ticket): TicketFieldChange[] {
  const fields = [
    'customerId', 'customerName', 'customerPhone', 'customerAddress', 'customerIdNumber', 'vehicleLicensePlate',
    'notes', 'payoutMethod', 'checkNumber', 'grossTotal', 'totalDeductions', 'finalPayout', 'scrapLines', 'carRecord',
    'complianceCaptures', 'payoutSettlement',
  ] as const;
  const changes: TicketFieldChange[] = [];
  for (const field of fields) {
    if (!same(before[field], after[field])) changes.push({ field, before: before[field] ?? null, after: after[field] ?? null });
  }
  if (before.buying?.payment?.method !== after.buying?.payment?.method) {
    changes.push({ field: 'buying.payment.method', before: before.buying?.payment?.method ?? null, after: after.buying?.payment?.method ?? null });
  }
  if (before.buying?.payment?.checkReference !== after.buying?.payment?.checkReference) {
    changes.push({ field: 'buying.payment.checkReference', before: before.buying?.payment?.checkReference ?? null, after: after.buying?.payment?.checkReference ?? null });
  }
  return changes;
}

function recalcScrapLine(previous: ScrapTicketLine | undefined, input: TicketAmendLineInput, metals: MetalGrade[]): ScrapTicketLine {
  const metal = metals.find((grade) => grade.id === input.metalGradeId);
  if (!metal) throw new Error('Unknown scrap grade');
  if (!Number.isFinite(input.ratePerLb) || input.ratePerLb < 0) throw new Error('Price per unit must be zero or more');
  const deductionPercent = previous?.weighingMode === 'VEHICLE_IN_OUT' ? 0 : (input.deductionPercent ?? previous?.deductionPercent ?? 0);
  const breakdown = previous?.weighingMode === 'VEHICLE_IN_OUT'
    ? validatedItemBreakdown(input.grossWeight, input.tareWeight, previous.binReview?.items ?? [], input.ratePerLb)
    : validatedBreakdown(input.grossWeight, input.tareWeight, deductionPercent, input.ratePerLb);
  if (deductionPercent > 0 && !(input.deductionReason ?? previous?.deductionReason)?.trim()) throw new Error('Deduction reason required');
  return {
    ...(previous ?? { id: input.id, metalGradeId: metal.id, metalName: metal.name, metalCategory: metal.category, deductionPercent: 0, deductionLbs: 0, billableWeight: 0, lineTotal: 0, grossWeight: 0, tareWeight: 0, netWeight: 0, ratePerLb: 0 }),
    id: input.id,
    metalGradeId: metal.id,
    metalName: metal.name,
    metalCategory: metal.category,
    deductionReason: deductionPercent > 0 ? (input.deductionReason ?? previous?.deductionReason) : previous?.weighingMode === 'VEHICLE_IN_OUT' ? previous.deductionReason : undefined,
    ...breakdown,
    ratePerLb: input.ratePerLb,
  };
}

function mergeCaptures(previous: ComplianceCaptures | undefined, added: Partial<ComplianceCaptures> | undefined): ComplianceCaptures | undefined {
  if (!added) return previous;
  const next: ComplianceCaptures = { ...(previous ?? {}) };
  for (const key of PHOTO_KEYS) {
    const incoming = added[key];
    if (incoming == null || incoming === '') continue;
    if (previous?.[key] && previous[key] !== incoming) throw new Error('Original ID and scale photos cannot be replaced or deleted');
    next[key] = incoming;
  }
  return next;
}

function applyCarRecord(previous: CarIntakeRecord, patch: TicketAmendInput['carRecord']): CarIntakeRecord {
  if (!patch) return previous;
  const next = { ...previous, ...patch };
  if (patch.purchasePrice != null) {
    if (!Number.isFinite(patch.purchasePrice) || patch.purchasePrice < 0) throw new Error('Purchase price must be zero or more');
    next.purchasePrice = money(patch.purchasePrice);
    next.flatRate = next.purchasePrice;
    next.totalPayout = next.purchasePrice;
  }
  if (typeof next.vin === 'string') next.vin = next.vin.trim().toUpperCase();
  return next;
}

export function applyTicketAmendment(ticket: Ticket, input: TicketAmendInput, metals: MetalGrade[], actor: { id: string; name: string }, at = new Date().toISOString()): { ticket: Ticket; edit: TicketAdminEdit } {
  if (isVoidedSellerTicket(ticket)) throw new Error('Voided tickets cannot be edited');
  if (!isAdminEditableSellerTicket(ticket)) throw new Error('Only finalized or paid seller tickets can be corrected here');
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('Enter a short reason for this edit');
  if (reason.length > 500) throw new Error('Edit reason is too long');
  if (input.revision !== ticketAmendRevision(ticket)) throw new Error('Ticket changed on another workstation. Refresh before continuing.');

  const next: Ticket = { ...ticket, scrapLines: ticket.scrapLines ? ticket.scrapLines.map((line) => ({ ...line })) : ticket.scrapLines, carRecord: ticket.carRecord ? { ...ticket.carRecord } : ticket.carRecord, complianceCaptures: ticket.complianceCaptures ? { ...ticket.complianceCaptures } : ticket.complianceCaptures, buying: ticket.buying ? { ...ticket.buying, payment: ticket.buying.payment ? { ...ticket.buying.payment } : ticket.buying.payment } : ticket.buying };

  if (input.customerName != null) {
    const name = input.customerName.trim();
    if (!name) throw new Error('Seller name is required');
    next.customerName = name;
  }
  if (input.customerId !== undefined) next.customerId = input.customerId || undefined;
  if (input.customerPhone !== undefined) next.customerPhone = input.customerPhone.trim() || undefined;
  if (input.customerAddress !== undefined) next.customerAddress = input.customerAddress.trim() || undefined;
  if (input.customerIdNumber !== undefined) next.customerIdNumber = input.customerIdNumber.trim() || undefined;
  if (input.vehicleLicensePlate !== undefined) next.vehicleLicensePlate = input.vehicleLicensePlate.trim().toUpperCase() || undefined;
  if (input.notes !== undefined) next.notes = input.notes;
  if (input.payoutMethod) next.payoutMethod = input.payoutMethod;
  if (input.checkNumber !== undefined) next.checkNumber = input.payoutMethod === 'Cash' || next.payoutMethod === 'Cash' ? undefined : (input.checkNumber.trim() || undefined);
  if (next.payoutMethod === 'Check' && ticket.buying?.stage === 'PAID' && !next.checkNumber?.trim()) throw new Error('Enter the actual issued check number');

  if (input.scrapLines) {
    if (ticket.ticketType !== 'SCRAP_METAL') throw new Error('Scrap lines can only be edited on scrap tickets');
    if (!input.scrapLines.length) throw new Error('A scrap ticket must keep at least one payable line');
    const previousById = new Map((ticket.scrapLines ?? []).map((line) => [line.id, line]));
    next.scrapLines = input.scrapLines.map((line) => recalcScrapLine(previousById.get(line.id), line, metals));
    const cents = next.scrapLines.reduce((sum, line) => sum + Math.round(line.lineTotal * 100), 0);
    next.grossTotal = cents / 100;
    next.totalDeductions = 0;
    next.finalPayout = cents / 100;
  }

  if (input.carRecord) {
    if (ticket.ticketType !== 'CAR_SALVAGE' || !ticket.carRecord) throw new Error('Vehicle details can only be edited on car tickets');
    next.carRecord = applyCarRecord(ticket.carRecord, input.carRecord);
    if (input.carRecord.purchasePrice != null) {
      next.grossTotal = next.carRecord.purchasePrice!;
      next.finalPayout = next.carRecord.purchasePrice!;
      next.totalDeductions = 0;
    }
    if (input.carRecord.notes !== undefined) next.carRecord.notes = input.carRecord.notes;
  }

  next.complianceCaptures = mergeCaptures(ticket.complianceCaptures, input.addedCaptures);

  if (next.buying?.payment) {
    if (next.payoutMethod === 'Cash' || next.payoutMethod === 'Check') next.buying.payment.method = next.payoutMethod;
    next.buying.payment.checkReference = next.payoutMethod === 'Check' ? next.checkNumber : undefined;
    next.checkNumber = next.buying.payment.checkReference;
    next.payoutMethod = next.buying.payment.method;
  }

  const paid = originalPaidAmount(ticket);
  if (paid != null) {
    const settle = input.settleCashDifference && Math.abs(next.finalPayout - paid) >= 0.005
      ? { at, by: actor.name, amount: money(next.finalPayout - paid) }
      : ticket.payoutSettlement?.status === 'SETTLED' && Math.abs((ticket.payoutSettlement.correctedPayout) - next.finalPayout) < 0.005
        ? { at: ticket.payoutSettlement.settledAt!, by: ticket.payoutSettlement.settledBy!, amount: ticket.payoutSettlement.settledAmount ?? 0 }
        : undefined;
    next.payoutSettlement = payoutSettlementFor({ ...ticket, payoutSettlement: ticket.payoutSettlement ?? (paid != null ? { originalPaid: paid, correctedPayout: paid, difference: 0, status: 'BALANCED' } : undefined) }, next.finalPayout, settle);
  }

  const revision = ticketAmendRevision(ticket) + 1;
  if (next.buying) next.buying = { ...next.buying, revision };
  const changes = collectTicketChanges(ticket, next);
  if (!changes.length) throw new Error('No ticket fields changed');
  const edit: TicketAdminEdit = { id: `edit-${revision}-${Date.parse(at) || Date.now()}`, at, by: actor.name, byId: actor.id, reason, revision, changes };
  next.adminEdited = true;
  next.adminEditHistory = [...(ticket.adminEditHistory ?? []), edit];
  return { ticket: next, edit };
}
