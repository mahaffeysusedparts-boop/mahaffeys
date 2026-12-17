import { describe, expect, it } from 'vitest';
import { formatUsd } from './money';
import { displayPersonName } from './displayName';
import { plural } from './plural';
import { isYardClosedDay, previousOpenDay, yardDate } from './yardDates';
import { sameState } from './stableJson';
import { sameOriginMediaUrl } from './mediaUrl';

describe('display fixes', () => {
  it('puts the minus sign before the dollar sign', () => {
    expect(formatUsd(-832.86)).toBe('-$832.86');
    expect(formatUsd(12)).toBe('$12.00');
  });

  it('capitalizes displayed names without touching mixed-case words', () => {
    expect(displayPersonName('Don pelfrey')).toBe('Don Pelfrey');
    expect(displayPersonName('DON PELFREY')).toBe('Don Pelfrey');
    expect(displayPersonName("Mary McDonald")).toBe("Mary McDonald");
  });

  it('pluralizes a single load', () => {
    expect(plural(1, 'active load')).toBe('1 active load');
    expect(plural(0, 'active load')).toBe('0 active loads');
    expect(plural(2, 'active load')).toBe('2 active loads');
  });

  it('treats Sunday in Lancaster as closed and compares with Saturday', () => {
    const sunday = new Date('2026-11-29T18:00:00.000Z');
    expect(yardDate(sunday)).toBe('2026-11-29');
    expect(isYardClosedDay(sunday)).toBe(true);
    expect(yardDate(previousOpenDay(sunday))).toBe('2026-11-28');
    expect(isYardClosedDay(previousOpenDay(sunday))).toBe(false);
  });

  it('keeps an evening punch on the Lancaster day, not the next UTC day', () => {
    const afterSevenEastern = new Date('2026-12-09T00:30:00.000Z');
    expect(yardDate(afterSevenEastern)).toBe('2026-12-08');
  });

  it('treats reordered keys as the same stored record', () => {
    expect(sameState({ b: 1, a: { d: 2, c: 3 } }, { a: { c: 3, d: 2 }, b: 1 })).toBe(true);
    expect(sameState([{ id: 'a' }], [{ id: 'b' }])).toBe(false);
  });

  it('rewrites cross-site upload links onto this site', () => {
    expect(sameOriginMediaUrl('https://other.example/api/uploads/abc')).toBe('/api/uploads/abc');
    expect(sameOriginMediaUrl('/api/uploads/abc')).toBe('/api/uploads/abc');
    expect(sameOriginMediaUrl('https://other.example/api/cat-images/cat.webp')).toBe('/api/cat-images/cat.webp');
    expect(sameOriginMediaUrl('https://cdn.example/photo.jpg')).toBe('https://cdn.example/photo.jpg');
  });
});
