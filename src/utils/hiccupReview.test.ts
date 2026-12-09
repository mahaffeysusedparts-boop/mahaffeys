import { describe, expect, it } from 'vitest';
import { hiccupStatusAfterNote } from './hiccupReview';

describe('operations review actions', () => {
  it('keeps Escalate on an open issue', () => {
    expect(hiccupStatusAfterNote('OPEN', 'ESCALATED')).toBe('ESCALATED');
  });

  it('keeps Resolve on an acknowledged issue', () => {
    expect(hiccupStatusAfterNote('ACKNOWLEDGED', 'RESOLVED')).toBe('RESOLVED');
  });
});
