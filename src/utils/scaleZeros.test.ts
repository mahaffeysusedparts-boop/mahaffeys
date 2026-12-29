import { describe, expect, it } from 'vitest';
import { normalizeScaleZeros } from './scaleZeros';

describe('normalizeScaleZeros', () => {
  it('keeps a saved zero with operator and time, and drops incomplete rows', () => {
    expect(normalizeScaleZeros({
      'scale-1': { offsetLbs: 12.5, setBy: 'Ada', setById: 'u1', setAt: '2026-12-29T15:00:00.000Z' },
      bad: { offsetLbs: 'nope' },
    })).toEqual({
      'scale-1': { scaleId: 'scale-1', offsetLbs: 12.5, setBy: 'Ada', setById: 'u1', setAt: '2026-12-29T15:00:00.000Z' },
    });
  });
});
