import { describe, expect, it } from 'vitest';
import { blankBillCounts, blankCashAdd, countedBillTotal } from './cashCount';

describe('cash drawer starting values', () => {
  it('starts a bill count at zero', () => {
    expect(countedBillTotal(blankBillCounts())).toBe(0);
  });

  it('starts an add-cash form blank', () => {
    expect(blankCashAdd()).toEqual({ amount: '', notes: '' });
  });
});
