import { describe, expect, it } from 'vitest';
import { isDuplicateScaleEvent, mergeScaleEvents } from './scaleJournal';
import { applyScaleOffsets, fromPounds, toPounds } from './scaleOffsets';
import { previousReportWindow, reportWindow } from './reportWindow';
import { yardDate, yardDayStart } from './yardDates';
import type { ScaleWeightEvent } from '@/types/scrap';

const event = (id: string, at: string, extra: Partial<ScaleWeightEvent> = {}): ScaleWeightEvent => ({
  id, scaleId: 'truck', scaleName: 'Truck', direction: 'ADDED', deltaLbs: 8000, grossAfterLbs: 8000, detectedAt: at, ...extra,
});

describe('scale journal sync', () => {
  it('keeps a reading that exists on only one workstation and prefers the copy with a photo', () => {
    const merged = mergeScaleEvents(
      [event('a', '2026-12-08T15:00:00.000Z')],
      [event('a', '2026-12-08T15:00:00.000Z', { evidencePhotoUrl: '/api/uploads/shed' }), event('b', '2026-12-08T16:00:00.000Z')],
    );
    expect(merged.map((row) => row.id)).toEqual(['b', 'a']);
    expect(merged[1].evidencePhotoUrl).toBe('/api/uploads/shed');
  });

  it('drops rows at or before a clear and keeps a later truck', () => {
    const merged = mergeScaleEvents(
      [event('old', '2026-12-08T15:00:00.000Z'), event('new', '2026-12-08T18:00:00.000Z')],
      [],
      '2026-12-08T17:00:00.000Z',
    );
    expect(merged.map((row) => row.id)).toEqual(['new']);
  });

  it('treats the same settled reading within two seconds as one truck, and a later matching weight as another', () => {
    const first = event('a', '2026-12-08T15:00:00.000Z');
    expect(isDuplicateScaleEvent([first], event('b', '2026-12-08T15:00:01.000Z'))).toBe(true);
    expect(isDuplicateScaleEvent([first], event('c', '2026-12-08T15:00:10.000Z'))).toBe(false);
  });
});

describe('zero, tare, and units', () => {
  it('keeps zero and tare separate and shows a negative net', () => {
    const zeroed = applyScaleOffsets(1000, 1000, 0);
    expect(zeroed).toEqual({ grossPounds: 0, netPounds: 0 });
    const tared = applyScaleOffsets(2500, 0, 1000);
    expect(tared).toEqual({ grossPounds: 2500, netPounds: 1500 });
    expect(applyScaleOffsets(800, 0, 1000).netPounds).toBe(-200);
  });

  it('converts the display without changing the stored tare', () => {
    const tarePounds = 1000;
    expect(fromPounds(tarePounds, 'KG')).toBeCloseTo(453.59237, 4);
    expect(toPounds(fromPounds(tarePounds, 'KG'), 'KG')).toBeCloseTo(tarePounds, 4);
  });
});

describe('Lancaster report windows', () => {
  it('keeps a 7:30pm weigh on the Lancaster day', () => {
    const evening = new Date('2026-12-09T00:30:00.000Z');
    expect(yardDate(evening)).toBe('2026-12-08');
    expect(yardDayStart('2026-12-08')).toBe(Date.parse('2026-12-08T05:00:00.000Z'));
    expect(yardDayStart('2026-07-02')).toBe(Date.parse('2026-07-02T04:00:00.000Z'));
    const today = reportWindow('1', evening);
    expect(yardDate(new Date(today.start))).toBe('2026-12-08');
    expect(today.end).toBe(yardDayStart('2026-12-09'));
    expect(evening.getTime()).toBeGreaterThanOrEqual(today.start);
    expect(evening.getTime()).toBeLessThan(today.end);
  });

  it('treats the year preset as year to date, not a rolling 365 days', () => {
    const window = reportWindow('365', new Date('2026-03-02T16:00:00.000Z'));
    expect(window.label).toBe('year to date');
    expect(yardDate(new Date(window.start))).toBe('2026-01-01');
    const previous = previousReportWindow('365', new Date('2026-03-02T16:00:00.000Z'));
    expect(yardDate(new Date(previous.start))).toBe('2025-01-01');
    expect(yardDate(new Date(previous.end - 1))).toBe('2025-03-02');
  });
});
