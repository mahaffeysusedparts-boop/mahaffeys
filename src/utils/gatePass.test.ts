import { describe, expect, it } from 'vitest';
import { gatePassFee, gatePassIdNumber, gatePassLabel } from './gatePass';

describe('gate pass price and ID', () => {
  it('reads the admission price from settings, including free', () => {
    expect(gatePassFee(2)).toBe(2);
    expect(gatePassFee(0)).toBe(0);
    expect(gatePassFee(undefined)).toBe(0);
    expect(gatePassLabel(0)).toBe('Issue free gate pass');
    expect(gatePassLabel(2)).toBe('Issue $2.00 gate pass');
  });

  it('rejects a blank or placeholder ID', () => {
    expect(gatePassIdNumber('')).toBeNull();
    expect(gatePassIdNumber('   ')).toBeNull();
    expect(gatePassIdNumber('DL-VERIFIED')).toBeNull();
    expect(gatePassIdNumber('S1234567')).toBe('S1234567');
  });
});
