import type { YardMapItem } from '@/types/scrap';

/** Pounds already posted from one confirmed weigh-in line. Absent rows were never posted. */
export interface YardBinPosting {
  lineId: string;
  ticketId: string;
  binId: string | null;
  binLabel: string | null;
  materialGradeId: string;
  billableLbs: number;
}

export interface YardBinLine {
  id: string;
  metalGradeId: string;
  billableWeight: number;
}

export interface YardBinPlan {
  postings: YardBinPosting[];
  notes: string[];
  layout: YardMapItem[];
  postingsChanged: boolean;
  layoutChanged: boolean;
}

export function roundBinLbs(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

export function formatBinLbs(lbs: number): string {
  return roundBinLbs(lbs).toLocaleString('en-US', { maximumFractionDigits: 1 });
}

function binPhrase(label: string | null): string {
  const trimmed = label?.trim() || 'scrap';
  return /bin$/i.test(trimmed) ? trimmed : `${trimmed} bin`;
}

/** The live scrap bin tied to a material. When several match, the oldest one is used. */
export function yardBinForMaterial(layout: readonly YardMapItem[], materialGradeId: string): YardMapItem | null {
  const matches = layout.filter((item) => item.type === 'SCRAP_BIN' && !item.deletedAt && item.materialGradeId === materialGradeId);
  matches.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id));
  return matches[0] ?? null;
}

function postingKey(posting: YardBinPosting): string {
  return [posting.lineId, posting.binId ?? '', posting.binLabel ?? '', posting.materialGradeId, posting.billableLbs].join('|');
}

function noteFor(prior: YardBinPosting | undefined, next: YardBinPosting | undefined): string | null {
  if (!prior && next) {
    return next.binId
      ? `Added ${formatBinLbs(next.billableLbs)} lb to ${binPhrase(next.binLabel)}.`
      : 'No bin set for this material.';
  }
  if (prior && !next) {
    return prior.binId ? `Removed ${formatBinLbs(prior.billableLbs)} lb from ${binPhrase(prior.binLabel)}.` : null;
  }
  if (!prior || !next || (prior.binId === next.binId && prior.billableLbs === next.billableLbs)) return null;
  if (prior.binId && next.binId && prior.binId !== next.binId && prior.billableLbs === next.billableLbs) {
    return `Moved ${formatBinLbs(next.billableLbs)} lb from ${binPhrase(prior.binLabel)} to ${binPhrase(next.binLabel)}.`;
  }
  if (!prior.binId && next.binId) return `Added ${formatBinLbs(next.billableLbs)} lb to ${binPhrase(next.binLabel)}.`;
  if (prior.binId && !next.binId) return `Removed ${formatBinLbs(prior.billableLbs)} lb from ${binPhrase(prior.binLabel)}. No bin set for this material.`;
  const delta = roundBinLbs(next.billableLbs - prior.billableLbs);
  if (!next.binId) return 'No bin set for this material.';
  if (delta > 0) return `Added ${formatBinLbs(delta)} lb to ${binPhrase(next.binLabel)}.`;
  if (delta < 0) return `Removed ${formatBinLbs(Math.abs(delta))} lb from ${binPhrase(next.binLabel)}.`;
  return null;
}

/**
 * Decide the bin postings for one ticket save.
 * Lines that already existed and were never posted stay untouched, so older weigh-ins are not backfilled.
 */
export function planYardBinUpdate(args: {
  ticketId: string;
  previousLineIds: ReadonlySet<string>;
  lines: readonly YardBinLine[];
  voided: boolean;
  postings: readonly YardBinPosting[];
  layout: readonly YardMapItem[];
}): YardBinPlan {
  const priorByLine = new Map(args.postings.map((posting) => [posting.lineId, posting]));
  const nextPostings: YardBinPosting[] = [];
  if (!args.voided) {
    for (const line of args.lines) {
      const prior = priorByLine.get(line.id);
      if (!prior && args.previousLineIds.has(line.id)) continue;
      const bin = yardBinForMaterial(args.layout, line.metalGradeId);
      nextPostings.push({
        lineId: line.id,
        ticketId: args.ticketId,
        binId: bin?.id ?? null,
        binLabel: bin?.label ?? null,
        materialGradeId: line.metalGradeId,
        billableLbs: Math.max(0, roundBinLbs(line.billableWeight)),
      });
    }
  }
  const notes: string[] = [];
  const seen = new Set<string>();
  for (const posting of [...args.postings, ...nextPostings]) {
    if (seen.has(posting.lineId)) continue;
    seen.add(posting.lineId);
    const note = noteFor(priorByLine.get(posting.lineId), nextPostings.find((row) => row.lineId === posting.lineId));
    if (note) notes.push(note);
  }
  const before = new Map<string, number>();
  const after = new Map<string, number>();
  for (const posting of args.postings) if (posting.binId) before.set(posting.binId, roundBinLbs((before.get(posting.binId) ?? 0) + posting.billableLbs));
  for (const posting of nextPostings) if (posting.binId) after.set(posting.binId, roundBinLbs((after.get(posting.binId) ?? 0) + posting.billableLbs));
  let layout = args.layout as YardMapItem[];
  let layoutChanged = false;
  for (const binId of new Set([...before.keys(), ...after.keys()])) {
    const delta = roundBinLbs((after.get(binId) ?? 0) - (before.get(binId) ?? 0));
    if (delta === 0) continue;
    const index = layout.findIndex((item) => item.id === binId);
    if (index < 0) continue;
    const item = layout[index];
    const nextItem: YardMapItem = {
      ...item,
      currentLbs: Math.max(0, roundBinLbs((item.currentLbs ?? 0) + delta)),
      postedNetLbs: roundBinLbs((item.postedNetLbs ?? 0) + delta),
    };
    if (!layoutChanged) layout = layout.slice();
    layout[index] = nextItem;
    layoutChanged = true;
  }
  const priorSorted = [...args.postings].sort((a, b) => a.lineId.localeCompare(b.lineId));
  const nextSorted = [...nextPostings].sort((a, b) => a.lineId.localeCompare(b.lineId));
  const postingsChanged = priorSorted.length !== nextSorted.length || priorSorted.some((row, index) => postingKey(row) !== postingKey(nextSorted[index]));
  return { postings: nextPostings, notes, layout, postingsChanged, layoutChanged };
}

/** Keep scale-posted pounds when a workstation saves a layout it loaded before the post. */
export function mergeYardBinWeight(server: YardMapItem, incoming: YardMapItem): { currentLbs: number; postedNetLbs: number } {
  const posted = roundBinLbs(server.postedNetLbs ?? 0);
  const serverManual = roundBinLbs((server.currentLbs ?? 0) - posted);
  const incomingManual = roundBinLbs((incoming.currentLbs ?? 0) - roundBinLbs(incoming.postedNetLbs ?? 0));
  if (incomingManual !== serverManual) {
    return { currentLbs: Math.max(0, roundBinLbs(incoming.currentLbs ?? 0)), postedNetLbs: posted };
  }
  return { currentLbs: Math.max(0, roundBinLbs(server.currentLbs ?? 0)), postedNetLbs: posted };
}

export function reconcileSavedYardLayout(previous: readonly YardMapItem[], incoming: readonly YardMapItem[]): YardMapItem[] {
  const previousById = new Map(previous.map((item) => [item.id, item]));
  return incoming.map((item) => {
    if (item.type !== 'SCRAP_BIN') return item;
    const prior = previousById.get(item.id);
    if (!prior || prior.type !== 'SCRAP_BIN') return { ...item, postedNetLbs: 0 };
    const weight = mergeYardBinWeight(prior, item);
    return { ...item, currentLbs: weight.currentLbs, postedNetLbs: weight.postedNetLbs };
  });
}

/** After a generic newest-edit merge, put the scale weight back on scrap bins. */
export function overlaySyncedYardBin<T extends Record<string, unknown>>(local: T, server: T, merged: T): T {
  if (merged.type !== 'SCRAP_BIN' && local.type !== 'SCRAP_BIN' && server.type !== 'SCRAP_BIN') return merged;
  const weight = mergeYardBinWeight(server as unknown as YardMapItem, local as unknown as YardMapItem);
  return { ...merged, currentLbs: weight.currentLbs, postedNetLbs: weight.postedNetLbs };
}
