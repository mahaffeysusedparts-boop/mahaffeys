import { describe, expect, it } from 'vitest';
import type { WeightCapture } from '../types/scrapBuying';
import {
  activeStages, canFinishSplit, describeSplitEdit, emptySplitPass, finishPass, redoStage, splitTotalLbs,
  splitWeightText, subtractPounds, ticketIsSplitWeighed, withStage, withoutStage,
} from './splitWeigh';

function capture(id: string, lbs: number): WeightCapture {
  return { id, originalWeight: lbs, originalUnit: 'LBS', normalizedLbs: lbs, scaleId: 'truck', actorId: 'op', capturedAt: '2026-12-09T15:00:00.000Z', stable: true, source: 'SCALE' };
}
function stage(id: string, label: string, lbs: number) {
  return { id, sequence: 1, label, weightLbs: lbs, capturedAt: '2026-12-09T15:00:00.000Z', capture: capture(id, lbs) };
}

describe('split weigh totals', () => {
  it('adds the parts and leaves a deleted part out of the total', () => {
    let pass = emptySplitPass('GROSS');
    pass = withStage(pass, stage('a', 'Steer axle', 18200));
    pass = withStage(pass, stage('b', 'Drive axles', 22400));
    pass = withStage(pass, stage('c', 'Trailer axles', 16100));
    expect(splitTotalLbs(pass)).toBe(56700);
    expect(canFinishSplit(pass)).toBe(true);
    pass = withoutStage(pass, 'b');
    expect(activeStages(pass).map((part) => part.label)).toEqual(['Steer axle', 'Trailer axles']);
    expect(splitTotalLbs(pass)).toBe(34300);
    expect(pass.stages).toHaveLength(3);
  });

  it('replaces a part before the total is used', () => {
    const original = withStage(withStage(emptySplitPass('TARE'), stage('a', 'Front half', 8000)), stage('b', 'Back half', 9000));
    const replaced = redoStage(original, 'a', stage('a2', 'Front half', 8100));
    expect(splitTotalLbs(replaced)).toBe(17100);
    expect(describeSplitEdit({ tare: original }, { tare: replaced }).kind).toBe('redo');
  });

  it('will not finish with one part, and the net is gross minus tare', () => {
    const one = withStage(emptySplitPass('GROSS'), stage('a', 'Steer axle', 1000));
    expect(canFinishSplit(one)).toBe(false);
    const refused = describeSplitEdit({ gross: one }, { gross: finishPass(one, '2026-12-09T16:00:00.000Z') });
    expect(refused.kind === 'invalid' && refused.reason).toMatch(/two parts/);
    const gross = finishPass(withStage(withStage(emptySplitPass('GROSS'), stage('a', 'Front half', 30000)), stage('b', 'Back half', 20000)), '2026-12-09T16:00:00.000Z');
    const tare = finishPass(withStage(withStage(emptySplitPass('TARE'), stage('c', 'Front half', 12000)), stage('d', 'Back half', 8000)), '2026-12-09T17:00:00.000Z');
    expect(gross.totalLbs).toBe(50000);
    expect(subtractPounds(gross.totalLbs!, tare.totalLbs!)).toBe(30000);
    const printed = splitWeightText({ grossStages: gross.stages, tareStages: tare.stages }).join('\n');
    expect(printed).toContain('split weight');
    expect(printed).toContain('Front half — 30,000 lb');
  });

  it('keeps a normal ticket from looking split-weighed', () => {
    expect(ticketIsSplitWeighed({ scrapLines: [{}] })).toBe(false);
    expect(ticketIsSplitWeighed({ scrapLines: [{ splitWeight: { grossStages: [{ label: 'Front half', weightLbs: 10 }, { label: 'Back half', weightLbs: 12 }] } }] })).toBe(true);
    expect(describeSplitEdit(undefined, undefined).kind).toBe('unchanged');
  });

  it('refuses to rewrite a part that was already saved', () => {
    const pass = withStage(withStage(emptySplitPass('GROSS'), stage('a', 'Steer axle', 1000)), stage('b', 'Drive axles', 2000));
    const tampered = { ...pass, stages: [{ ...pass.stages[0], weightLbs: 9999 }, pass.stages[1]] };
    expect(describeSplitEdit({ gross: pass }, { gross: tampered }).kind).toBe('invalid');
  });
});
