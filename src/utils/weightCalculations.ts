import type { MetalGrade, ScrapTicketLine } from '@/types/scrap';
import type { BinDeductionEntry } from '@/types/binDeductions';
import { validatedBreakdown, validatedItemBreakdown } from './weighingContract';

/**
 * Shared weight math used by both the vehicle IN/OUT workflow and the
 * small-load single-weight capture path. All persisted weights are in pounds.
 */

export interface WeightBreakdown {
  grossWeight: number;
  tareWeight: number;
  netWeight: number;
  deductionPercent: number;
  deductionLbs: number;
  billableWeight: number;
  ratePerLb: number;
  lineTotal: number;
}

/** Invalid negative or non-finite net inputs are rejected. */
export function computeNetWeight(grossWeight: number, tareWeight: number): number {
  return validatedBreakdown(grossWeight, tareWeight, 0, 0).netWeight;
}

/** Deduction pounds, rounded to 1 decimal place. */
export function computeDeductionLbs(netWeight: number, deductionPercent: number): number {
  return Math.round(netWeight * (deductionPercent / 100) * 10) / 10;
}

/** Billable weight after deduction, floored at 0 and rounded to 1 decimal. */
export function computeBillableWeight(netWeight: number, deductionLbs: number): number {
  return Math.max(0, Math.round((netWeight - deductionLbs) * 10) / 10);
}

/** Line total = billable * rate, rounded to cents. */
export function computeLineTotal(billableWeight: number, ratePerLb: number): number {
  return Math.round(billableWeight * ratePerLb * 100) / 100;
}

/** Full breakdown for a load given gross, tare, deduction, and grade. */
export function computeWeightBreakdown(
  grossWeight: number,
  tareWeight: number,
  deductionPercent: number,
  metal: MetalGrade,
): WeightBreakdown {
  return validatedBreakdown(grossWeight, tareWeight, deductionPercent, metal.ratePerLb);
}

export function computeItemWeightBreakdown(grossWeight: number, tareWeight: number, items: readonly BinDeductionEntry[], metal: MetalGrade): WeightBreakdown {
  return validatedItemBreakdown(grossWeight, tareWeight, items, metal.ratePerLb);
}

/**
 * Reprice a load that is already on an open ticket.
 * Gross, tare, net, and deductions stay on the recorded weight. The rate,
 * buy category, and line total come from the new grade.
 */
export function repriceScrapLine(line: ScrapTicketLine, metal: MetalGrade): ScrapTicketLine {
  const breakdown = line.weighingMode === 'VEHICLE_IN_OUT'
    ? computeItemWeightBreakdown(line.grossWeight, line.tareWeight, line.binReview?.items ?? [], metal)
    : computeWeightBreakdown(line.grossWeight, line.tareWeight, line.deductionPercent, metal);
  return {
    ...line,
    metalGradeId: metal.id,
    metalName: metal.name,
    metalCategory: metal.category,
    ...breakdown,
  };
}

/** Finalized, paid, and voided tickets keep the grade that was recorded. */
export function openTicketAllowsGradeEdit(ticket: { status?: string; buying?: { stage?: string } | null }): boolean {
  return ticket.status === 'PENDING' && (!ticket.buying || ticket.buying.stage === 'DRAFT');
}

/** Build a ScrapTicketLine from a weight breakdown. */
export function buildScrapTicketLine(
  breakdown: WeightBreakdown,
  metal: MetalGrade,
  loadNumber: number,
  weighingMode?: ScrapTicketLine['weighingMode'],
): ScrapTicketLine {
  return {
    id: `line-${crypto.randomUUID()}`,
    loadNumber,
    capturedAt: new Date().toISOString(),
    metalGradeId: metal.id,
    metalName: metal.name,
    metalCategory: metal.category,
    grossWeight: breakdown.grossWeight,
    tareWeight: breakdown.tareWeight,
    netWeight: breakdown.netWeight,
    deductionPercent: breakdown.deductionPercent,
    deductionLbs: breakdown.deductionLbs,
    billableWeight: breakdown.billableWeight,
    ratePerLb: breakdown.ratePerLb,
    lineTotal: breakdown.lineTotal,
    weighingMode,
  };
}
