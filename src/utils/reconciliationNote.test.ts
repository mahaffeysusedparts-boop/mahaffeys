import { describe, expect, it } from 'vitest';
import { reconciliationReason } from './reconciliationNote';

describe('payout adjustment reason', () => {
  it('keeps the reason the operator typed', () => {
    expect(reconciliationReason('  Short count on the drawer  ')).toBe('Short count on the drawer');
  });

  it('does not pretend a blank box was a reason', () => {
    expect(reconciliationReason('   ')).toBeNull();
  });
});
