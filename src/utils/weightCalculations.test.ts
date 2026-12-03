import { describe, expect, it } from 'vitest';
import { buildScrapTicketLine, computeNetWeight, computeWeightBreakdown, openTicketAllowsGradeEdit, repriceScrapLine } from './weightCalculations';
import type { MetalGrade } from '../types/scrap';

const grade: MetalGrade = { id: 'steel', category: 'Ferrous', name: 'Steel', code: 'ST', description: '', ratePerLb: 0.125 };

describe('reviewed material lines', () => {
  it('keeps repeated same-grade batches as separate snapshots', () => {
    const breakdown = computeWeightBreakdown(100, 10, 5, grade);
    const first = buildScrapTicketLine(breakdown, grade, 1, 'SINGLE_WEIGHT');
    const second = buildScrapTicketLine(breakdown, grade, 2, 'SINGLE_WEIGHT');
    expect(first.id).not.toBe(second.id);
    expect(first.lineTotal + second.lineTotal).toBe(21.38);
    grade.ratePerLb = 0.2;
    expect(first.ratePerLb).toBe(0.125);
    grade.ratePerLb = 0.125;
  });
  it('keeps separately paired truck loads on the same ticket', () => {
    const first = buildScrapTicketLine(computeWeightBreakdown(13000, 7000, 0, grade), grade, 1, 'VEHICLE_IN_OUT');
    const second = buildScrapTicketLine(computeWeightBreakdown(12000, 7000, 0, grade), grade, 2, 'VEHICLE_IN_OUT');
    expect(first.netWeight).toBe(6000);
    expect(second.netWeight).toBe(5000);
    expect(first.lineTotal + second.lineTotal).toBe(1375);
  });
  it('does not infer an unsupported legacy weighing mode', () => {
    expect(buildScrapTicketLine(computeWeightBreakdown(100, 0, 0, grade), grade, 1).weighingMode).toBeUndefined();
  });
  it('rejects negative net inputs in the existing public helper', () => {
    expect(() => computeNetWeight(100, 101)).toThrow('Tare');
  });
  it('reprices a pending load when the grade changes and keeps the recorded weight', () => {
    const copper: MetalGrade = { id: 'copper', category: 'Non-Ferrous', name: '#1 Copper', code: 'CU1', description: '', ratePerLb: 3.2 };
    const braid: MetalGrade = { id: 'braid', category: 'Non-Ferrous', name: 'Copper braid', code: 'CUB', description: '', ratePerLb: 1.8 };
    const first = buildScrapTicketLine(computeWeightBreakdown(100, 10, 0, copper), copper, 1, 'SINGLE_WEIGHT');
    const corrected = buildScrapTicketLine(computeWeightBreakdown(100, 10, 0, braid), braid, 1, 'SINGLE_WEIGHT');
    expect(corrected.grossWeight).toBe(first.grossWeight);
    expect(corrected.tareWeight).toBe(first.tareWeight);
    expect(corrected.netWeight).toBe(first.netWeight);
    expect(corrected.billableWeight).toBe(first.billableWeight);
    expect(corrected.metalCategory).toBe('Non-Ferrous');
    expect(corrected.ratePerLb).toBe(1.8);
    expect(corrected.lineTotal).toBe(162);
    expect(first.lineTotal).toBe(288);
  });
  it('reprices a line already on an open ticket without touching its weight', () => {
    const copper: MetalGrade = { id: 'copper', category: 'Non-Ferrous', name: '#1 Copper', code: 'CU1', description: '', ratePerLb: 3.2 };
    const steel: MetalGrade = { id: 'steel-2', category: 'Ferrous', name: 'Steel', code: 'ST', description: '', ratePerLb: 0.08 };
    const line = buildScrapTicketLine(computeWeightBreakdown(100, 0, 0, copper), copper, 2, 'SINGLE_WEIGHT');
    line.sourceCaptureIds = ['capture-1'];
    const corrected = repriceScrapLine(line, steel);
    expect(corrected.grossWeight).toBe(100);
    expect(corrected.netWeight).toBe(100);
    expect(corrected.billableWeight).toBe(100);
    expect(corrected.sourceCaptureIds).toEqual(['capture-1']);
    expect(corrected.metalCategory).toBe('Ferrous');
    expect(corrected.ratePerLb).toBe(0.08);
    expect(corrected.lineTotal).toBe(8);
    expect(line.lineTotal).toBe(320);
    expect(line.metalCategory).toBe('Non-Ferrous');
    expect(openTicketAllowsGradeEdit({ status: 'PENDING', buying: { stage: 'DRAFT' } })).toBe(true);
    expect(openTicketAllowsGradeEdit({ status: 'COMPLETED', buying: { stage: 'FINALIZED' } })).toBe(false);
    expect(openTicketAllowsGradeEdit({ status: 'COMPLETED', buying: { stage: 'PAID' } })).toBe(false);
    expect(openTicketAllowsGradeEdit({ status: 'VOIDED', buying: { stage: 'VOIDED' } })).toBe(false);
  });
});
