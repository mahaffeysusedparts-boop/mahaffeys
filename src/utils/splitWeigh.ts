import type { WeightCapture } from '../types/scrapBuying';

/** Names a yard worker can tap. A typed name is also allowed. */
export const SPLIT_PART_LABELS = ['Steer axle', 'Drive axles', 'Trailer axles', 'Front half', 'Back half'] as const;

export type SplitSide = 'GROSS' | 'TARE';

export interface SplitStage {
  id: string;
  sequence: number;
  label: string;
  weightLbs: number;
  capturedAt: string;
  capture: WeightCapture;
  /** Present when the scale evidence camera returned a picture for this part. */
  photoUrl?: string;
  /** Removed from the total before the operator finished. Kept on the draft until then. */
  excluded?: boolean;
}

export interface SplitPass {
  side: SplitSide;
  stages: SplitStage[];
  finished: boolean;
  totalLbs?: number;
  finishedAt?: string;
}

export interface PendingSplitWeigh {
  gross?: SplitPass;
  tare?: SplitPass;
}

export interface SplitStageLine {
  label: string;
  weightLbs: number;
  photoUrl?: string;
}

/** What prints under a load that was weighed in parts. */
export interface SplitWeightRecord {
  grossStages?: SplitStageLine[];
  tareStages?: SplitStageLine[];
}

export type SplitEdit =
  | { kind: 'unchanged' }
  | { kind: 'start'; side: SplitSide }
  | { kind: 'add'; side: SplitSide; stage: SplitStage }
  | { kind: 'exclude'; side: SplitSide; stageId: string }
  | { kind: 'redo'; side: SplitSide; stageId: string; stage: SplitStage }
  | { kind: 'abandon'; side: SplitSide }
  | { kind: 'finish'; side: SplitSide; totalLbs: number; stages: SplitStage[] }
  | { kind: 'clear' }
  | { kind: 'invalid'; reason: string };

const PHOTO_URL = /^\/api\/uploads\/[0-9a-fA-F-]{36}$/;

function toFixedPounds(weight: number): bigint {
  if (!Number.isFinite(weight) || weight < 0 || weight > 1000000000) {
    throw new Error('Part weight must be a real weight in pounds');
  }
  const [whole, fraction = ''] = weight.toFixed(6).split('.');
  return BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
}

export function sumPounds(weights: readonly number[]): number {
  return Number(weights.reduce((total, weight) => total + toFixedPounds(weight), 0n)) / 1_000_000;
}

export function subtractPounds(gross: number, tare: number): number {
  const net = toFixedPounds(gross) - toFixedPounds(tare);
  if (net < 0n) throw new Error('Tare cannot be heavier than gross');
  return Number(net) / 1_000_000;
}

export function activeStages(pass?: SplitPass | null): SplitStage[] {
  return (pass?.stages ?? []).filter((stage) => !stage.excluded);
}

export function splitTotalLbs(pass?: SplitPass | null): number {
  return sumPounds(activeStages(pass).map((stage) => stage.weightLbs));
}

export function hasOpenSplit(pending?: PendingSplitWeigh | null): boolean {
  return Boolean((pending?.gross && !pending.gross.finished) || (pending?.tare && !pending.tare.finished));
}

export function openSplitSide(pending?: PendingSplitWeigh | null): SplitSide | null {
  if (pending?.gross && !pending.gross.finished) return 'GROSS';
  if (pending?.tare && !pending.tare.finished) return 'TARE';
  return null;
}

export function canFinishSplit(pass?: SplitPass | null): boolean {
  return activeStages(pass).length >= 2;
}

export function stageLines(stages: readonly SplitStage[]): SplitStageLine[] {
  return stages.map((stage) => ({
    label: stage.label,
    weightLbs: stage.weightLbs,
    ...(stage.photoUrl ? { photoUrl: stage.photoUrl } : {}),
  }));
}

export function splitRecord(pending?: PendingSplitWeigh | null): SplitWeightRecord | null {
  const gross = pending?.gross?.finished ? stageLines(activeStages(pending.gross)) : undefined;
  const tare = pending?.tare?.finished ? stageLines(activeStages(pending.tare)) : undefined;
  if (!gross?.length && !tare?.length) return null;
  return { ...(gross?.length ? { grossStages: gross } : {}), ...(tare?.length ? { tareStages: tare } : {}) };
}

export function splitWeightText(record?: SplitWeightRecord | null): string[] {
  if (!record || (!record.grossStages?.length && !record.tareStages?.length)) return [];
  const lines = ['SPLIT WEIGHT'];
  const section = (title: string, stages?: SplitStageLine[]) => {
    if (!stages?.length) return;
    lines.push(title);
    stages.forEach((stage, index) => {
      lines.push(`${index + 1}. ${stage.label} — ${stage.weightLbs.toLocaleString()} lb`);
    });
    lines.push(`${title.replace(' parts', '')} total: ${sumPounds(stages.map((stage) => stage.weightLbs)).toLocaleString()} lb`);
  };
  section('Gross parts', record.grossStages);
  section('Tare parts', record.tareStages);
  lines.push('split weight');
  return lines;
}

export function emptySplitPass(side: SplitSide): SplitPass {
  return { side, stages: [], finished: false };
}

export function withStage(pass: SplitPass, stage: SplitStage): SplitPass {
  return { ...pass, finished: false, stages: [...pass.stages, { ...stage, sequence: pass.stages.length + 1, excluded: false }] };
}

export function withoutStage(pass: SplitPass, stageId: string): SplitPass {
  return { ...pass, stages: pass.stages.map((stage) => stage.id === stageId ? { ...stage, excluded: true } : stage) };
}

export function redoStage(pass: SplitPass, stageId: string, stage: SplitStage): SplitPass {
  return withStage(withoutStage(pass, stageId), stage);
}

export function finishPass(pass: SplitPass, finishedAt: string): SplitPass {
  const stages = activeStages(pass);
  return { side: pass.side, stages, finished: true, totalLbs: sumPounds(stages.map((stage) => stage.weightLbs)), finishedAt };
}

function stageProblem(stage: SplitStage): string | null {
  if (!stage.id?.trim() || !stage.label?.trim() || stage.label.trim().length > 40 || /[\r\n]/.test(stage.label)) return 'Each part needs a short name';
  if (stage.photoUrl && !PHOTO_URL.test(stage.photoUrl)) return 'Part photo must be a saved scale picture';
  if (stage.weightLbs !== stage.capture?.normalizedLbs) return 'Part weight does not match the scale reading';
  try {
    if (stage.weightLbs <= 0) return 'Part weight must be greater than zero';
    sumPounds([stage.weightLbs]);
  } catch {
    return 'Part weight must be a real weight in pounds';
  }
  return null;
}

function sameStage(left: SplitStage, right: SplitStage): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function samePass(left?: SplitPass, right?: SplitPass): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function editOneSide(side: SplitSide, previous?: SplitPass, next?: SplitPass): SplitEdit {
  if (samePass(previous, next)) return { kind: 'unchanged' };
  if (!previous && next && !next.finished && next.stages.length === 0 && next.side === side) return { kind: 'start', side };
  if (previous && !previous.finished && !next && activeStages(previous).length === 0) return { kind: 'abandon', side };
  if (previous?.finished || (!previous && next?.finished)) return { kind: 'invalid', reason: 'A finished part weigh cannot be changed' };
  if (previous && !previous.finished && next?.finished) {
    const active = activeStages(previous);
    if (active.length < 2) return { kind: 'invalid', reason: 'Weigh at least two parts before using the total' };
    if (next.side !== side || next.stages.length !== active.length || next.stages.some((stage, index) => !sameStage(stage, active[index]))) {
      return { kind: 'invalid', reason: 'The finished total must use the parts already weighed' };
    }
    let total = 0;
    try { total = splitTotalLbs(previous); } catch { return { kind: 'invalid', reason: 'Part weight must be a real weight in pounds' }; }
    if (next.totalLbs !== total || !next.finishedAt) return { kind: 'invalid', reason: 'The part total does not match the saved readings' };
    return { kind: 'finish', side, totalLbs: total, stages: next.stages };
  }
  if (!previous || !next || next.side !== side || next.finished) return { kind: 'invalid', reason: 'Finish this part weigh before starting another' };
  const problem = next.stages.map(stageProblem).find(Boolean);
  if (problem) return { kind: 'invalid', reason: problem };
  if (next.stages.length === previous.stages.length + 1 && previous.stages.every((stage, index) => sameStage(stage, next.stages[index]))) {
    const stage = next.stages[next.stages.length - 1];
    if (stage.excluded) return { kind: 'invalid', reason: 'A new part cannot start out removed' };
    return { kind: 'add', side, stage };
  }
  if (next.stages.length === previous.stages.length) {
    const flipped = next.stages.filter((stage, index) => !previous.stages[index].excluded && stage.excluded);
    const otherwiseSame = next.stages.every((stage, index) => sameStage({ ...stage, excluded: previous.stages[index].excluded }, previous.stages[index]));
    if (flipped.length === 1 && otherwiseSame) return { kind: 'exclude', side, stageId: flipped[0].id };
  }
  if (next.stages.length === previous.stages.length + 1) {
    const added = next.stages[next.stages.length - 1];
    const flipped = previous.stages.filter((stage, index) => !stage.excluded && next.stages[index]?.excluded);
    const prefixOk = previous.stages.every((stage, index) => {
      const current = next.stages[index];
      if (!current) return false;
      if (stage.id === flipped[0]?.id) return current.excluded && sameStage({ ...current, excluded: stage.excluded }, stage);
      return sameStage(stage, current);
    });
    if (flipped.length === 1 && prefixOk && added && !added.excluded) return { kind: 'redo', side, stageId: flipped[0].id, stage: added };
  }
  return { kind: 'invalid', reason: 'Change one part at a time' };
}

export function describeSplitEdit(previous?: PendingSplitWeigh | null, next?: PendingSplitWeigh | null): SplitEdit {
  const before = previous ?? {};
  const after = next ?? {};
  const gross = editOneSide('GROSS', before.gross, after.gross);
  const tare = editOneSide('TARE', before.tare, after.tare);
  if (gross.kind === 'invalid') return gross;
  if (tare.kind === 'invalid') return tare;
  const changes = [gross, tare].filter((edit) => edit.kind !== 'unchanged');
  if (changes.length > 1) return { kind: 'invalid', reason: 'Finish one side before changing the other' };
  if (!before.gross && !before.tare && !after.gross && !after.tare) return { kind: 'unchanged' };
  if (changes.length === 1 && changes[0].kind === 'abandon') return changes[0];
  if ((before.gross || before.tare) && !after.gross && !after.tare) {
    if ((before.gross && !before.gross.finished) || (before.tare && !before.tare.finished)) {
      return { kind: 'invalid', reason: 'Delete the parts or use the total before leaving this weigh' };
    }
    return { kind: 'clear' };
  }
  return changes[0] ?? { kind: 'unchanged' };
}

export function ticketIsSplitWeighed(ticket: {
  scrapLines?: ReadonlyArray<{ splitWeight?: SplitWeightRecord | null }>;
  pendingSplitWeigh?: PendingSplitWeigh | null;
}): boolean {
  if (ticket.scrapLines?.some((line) => line.splitWeight && (line.splitWeight.grossStages?.length || line.splitWeight.tareStages?.length))) return true;
  return Boolean(ticket.pendingSplitWeigh?.gross?.finished || ticket.pendingSplitWeigh?.tare?.finished);
}
