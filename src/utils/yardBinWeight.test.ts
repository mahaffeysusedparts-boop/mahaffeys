import { describe, expect, it } from 'vitest';
import type { YardMapItem } from '@/types/scrap';
import { overlaySyncedYardBin, planYardBinUpdate, reconcileSavedYardLayout, type YardBinPosting } from './yardBinWeight';

function bin(partial: Partial<YardMapItem> & Pick<YardMapItem, 'id' | 'label'>): YardMapItem {
  return {
    type: 'SCRAP_BIN', x: 0, y: 0, width: 100, height: 80, rotation: 0, color: '#10b981',
    currentLbs: 0, capacityLbs: 60000, createdAt: '2026-01-01T00:00:00.000Z', ...partial,
  };
}

const mixed = bin({ id: 'bin-mixed', label: 'Mixed Metal', materialGradeId: 'mixed', currentLbs: 55000, capacityLbs: 60000, createdAt: '2026-01-01T00:00:00.000Z' });
const batteries = bin({ id: 'bin-bat', label: 'Batterys', materialGradeId: 'bat', currentLbs: 1000, createdAt: '2026-02-01T00:00:00.000Z' });
const motors = bin({ id: 'bin-mot', label: 'Alternators/Electric Motors', materialGradeId: 'mot', currentLbs: 400, createdAt: '2026-03-01T00:00:00.000Z' });

describe('yard bin weigh-in posting', () => {
  it('adds billable pounds, after deductions, to the bin tied to that material', () => {
    const plan = planYardBinUpdate({
      ticketId: '2026-40', previousLineIds: new Set(), voided: false, postings: [],
      lines: [{ id: 'line-1', metalGradeId: 'mixed', billableWeight: 1020 }],
      layout: [mixed, batteries],
    });
    expect(plan.notes).toEqual(['Added 1,020 lb to Mixed Metal bin.']);
    expect(plan.layout.find((item) => item.id === 'bin-mixed')).toMatchObject({ currentLbs: 56020, postedNetLbs: 1020 });
    expect(plan.layout.find((item) => item.id === 'bin-bat')?.currentLbs).toBe(1000);
    expect(plan.postings).toEqual([expect.objectContaining({ lineId: 'line-1', binId: 'bin-mixed', billableLbs: 1020 })]);
  });

  it('uses the payable weight rather than the gross weight', () => {
    const plan = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(), voided: false, postings: [],
      lines: [{ id: 'line-1', metalGradeId: 'bat', billableWeight: 700 }],
      layout: [batteries],
    });
    expect(plan.notes).toEqual(['Added 700 lb to Batterys bin.']);
    expect(plan.layout[0].currentLbs).toBe(1700);
  });

  it('leaves the layout alone and says so when the material has no bin', () => {
    const plan = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(), voided: false, postings: [],
      lines: [{ id: 'line-1', metalGradeId: 'copper', billableWeight: 80 }],
      layout: [mixed],
    });
    expect(plan.notes).toEqual(['No bin set for this material.']);
    expect(plan.layoutChanged).toBe(false);
    expect(plan.layout[0].currentLbs).toBe(55000);
    expect(plan.postings[0].binId).toBeNull();
  });

  it('does not post the same line again when the ticket is saved again', () => {
    const first = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(), voided: false, postings: [],
      lines: [{ id: 'line-1', metalGradeId: 'mot', billableWeight: 250.5 }],
      layout: [motors],
    });
    const second = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(['line-1']), voided: false, postings: first.postings,
      lines: [{ id: 'line-1', metalGradeId: 'mot', billableWeight: 250.5 }],
      layout: first.layout,
    });
    expect(second.notes).toEqual([]);
    expect(second.postingsChanged).toBe(false);
    expect(second.layoutChanged).toBe(false);
    expect(second.layout[0].currentLbs).toBe(650.5);
  });

  it('does not backfill a line that was already on the ticket before tracking started', () => {
    const plan = planYardBinUpdate({
      ticketId: 'old', previousLineIds: new Set(['old-line']), voided: false, postings: [],
      lines: [{ id: 'old-line', metalGradeId: 'mixed', billableWeight: 9000 }],
      layout: [mixed],
    });
    expect(plan.notes).toEqual([]);
    expect(plan.postings).toEqual([]);
    expect(plan.layout[0].currentLbs).toBe(55000);
  });

  it('moves pounds when a tracked line changes material and removes them when the line or ticket goes away', () => {
    const posted = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(), voided: false, postings: [],
      lines: [{ id: 'line-1', metalGradeId: 'mixed', billableWeight: 1020 }],
      layout: [mixed, batteries, motors],
    });
    const moved = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(['line-1']), voided: false, postings: posted.postings,
      lines: [{ id: 'line-1', metalGradeId: 'bat', billableWeight: 1020 }],
      layout: posted.layout,
    });
    expect(moved.notes).toEqual(['Moved 1,020 lb from Mixed Metal bin to Batterys bin.']);
    expect(moved.layout.find((item) => item.id === 'bin-mixed')?.currentLbs).toBe(55000);
    expect(moved.layout.find((item) => item.id === 'bin-bat')?.currentLbs).toBe(2020);

    const removed = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(['line-1']), voided: false, postings: moved.postings,
      lines: [], layout: moved.layout,
    });
    expect(removed.notes).toEqual(['Removed 1,020 lb from Batterys bin.']);
    expect(removed.layout.find((item) => item.id === 'bin-bat')?.currentLbs).toBe(1000);

    const again = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(), voided: false, postings: [],
      lines: [
        { id: 'line-1', metalGradeId: 'mixed', billableWeight: 100 },
        { id: 'line-2', metalGradeId: 'mot', billableWeight: 40 },
      ],
      layout: [mixed, motors],
    });
    const voided = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(['line-1', 'line-2']), voided: true, postings: again.postings,
      lines: again.postings.map((posting) => ({ id: posting.lineId, metalGradeId: posting.materialGradeId, billableWeight: posting.billableLbs })),
      layout: again.layout,
    });
    expect(voided.postings).toEqual([]);
    expect(voided.notes).toEqual(['Removed 100 lb from Mixed Metal bin.', 'Removed 40 lb from Alternators/Electric Motors bin.']);
    expect(voided.layout.find((item) => item.id === 'bin-mixed')?.currentLbs).toBe(55000);
    expect(voided.layout.find((item) => item.id === 'bin-mot')?.currentLbs).toBe(400);
  });

  it('voids only the pounds this feature posted and ignores an older line on the same ticket', () => {
    const postings: YardBinPosting[] = [{ lineId: 'new-line', ticketId: 't', binId: 'bin-mixed', binLabel: 'Mixed Metal', materialGradeId: 'mixed', billableLbs: 500 }];
    const plan = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(['old-line', 'new-line']), voided: true, postings,
      lines: [
        { id: 'old-line', metalGradeId: 'mixed', billableWeight: 8000 },
        { id: 'new-line', metalGradeId: 'mixed', billableWeight: 500 },
      ],
      layout: [{ ...mixed, currentLbs: 55500, postedNetLbs: 500 }],
    });
    expect(plan.notes).toEqual(['Removed 500 lb from Mixed Metal bin.']);
    expect(plan.layout[0].currentLbs).toBe(55000);
  });

  it('keeps a typed Current lb edit and ignores a stale layout save that missed a weigh-in', () => {
    const server = { ...mixed, currentLbs: 56020, postedNetLbs: 1020 };
    const stale = reconcileSavedYardLayout([server], [{ ...mixed, x: 40, currentLbs: 55000 }]);
    expect(stale[0]).toMatchObject({ x: 40, currentLbs: 56020, postedNetLbs: 1020 });

    const typed = reconcileSavedYardLayout([server], [{ ...server, currentLbs: 40000 }]);
    expect(typed[0]).toMatchObject({ currentLbs: 40000, postedNetLbs: 1020 });
  });

  it('keeps scale pounds when a newer local map edit is merged with the server bin', () => {
    const server = { ...mixed, currentLbs: 56020, postedNetLbs: 1020, updatedAt: '2026-09-01T00:00:00.000Z' };
    const local = { ...mixed, x: 80, currentLbs: 55000, updatedAt: '2026-09-02T00:00:00.000Z' };
    const merged = { ...local };
    expect(overlaySyncedYardBin(local, server, merged)).toMatchObject({ x: 80, currentLbs: 56020, postedNetLbs: 1020 });
  });

  it('does not use a deleted bin and picks the oldest live bin when two share a material', () => {
    const older = bin({ id: 'older', label: 'Mixed Metal', materialGradeId: 'mixed', currentLbs: 10, createdAt: '2026-01-01T00:00:00.000Z' });
    const newer = bin({ id: 'newer', label: 'Mixed Metal 2', materialGradeId: 'mixed', currentLbs: 20, createdAt: '2026-05-01T00:00:00.000Z' });
    const gone = bin({ id: 'gone', label: 'Old Mixed', materialGradeId: 'mixed', currentLbs: 5, createdAt: '2020-01-01T00:00:00.000Z', deletedAt: '2026-06-01T00:00:00.000Z' });
    const plan = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(), voided: false, postings: [],
      lines: [{ id: 'line-1', metalGradeId: 'mixed', billableWeight: 15 }],
      layout: [newer, gone, older],
    });
    expect(plan.postings[0].binId).toBe('older');
    expect(plan.layout.find((item) => item.id === 'older')?.currentLbs).toBe(25);
    expect(plan.layout.find((item) => item.id === 'gone')?.currentLbs).toBe(5);
    expect(plan.layout.find((item) => item.id === 'newer')?.currentLbs).toBe(20);
  });

  it('does not take current pounds below zero when a void is larger than the typed total', () => {
    const plan = planYardBinUpdate({
      ticketId: 't', previousLineIds: new Set(['line-1']), voided: true,
      postings: [{ lineId: 'line-1', ticketId: 't', binId: 'bin-bat', binLabel: 'Batterys', materialGradeId: 'bat', billableLbs: 800 }],
      lines: [{ id: 'line-1', metalGradeId: 'bat', billableWeight: 800 }],
      layout: [{ ...batteries, currentLbs: 100, postedNetLbs: 800 }],
    });
    expect(plan.layout[0].currentLbs).toBe(0);
    expect(plan.layout[0].postedNetLbs).toBe(0);
  });
});
