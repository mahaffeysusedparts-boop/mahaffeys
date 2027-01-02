import { describe, expect, it } from 'vitest';
import { officeTvStoplightLabel, officeTvStoplightShortState } from './officeTvStoplight';

describe('office TV scale light labels', () => {
  it('matches the desk wording and hides controls when the relay is not set up', () => {
    expect(officeTvStoplightShortState({ configured: false, state: 'unknown' })).toBe('Not set up');
    expect(officeTvStoplightLabel({ configured: true, state: 'red' })).toBe('HOLD — STAY ON SCALE');
    expect(officeTvStoplightLabel({ configured: true, state: 'green' })).toBe('PROCEED OFF SCALE');
    expect(officeTvStoplightLabel({ configured: true, state: 'off' })).toBe('LIGHTS OFF');
    expect(officeTvStoplightShortState({ configured: true, state: 'unknown' })).toBe('UNKNOWN');
    expect(officeTvStoplightShortState({ configured: true, state: 'conflict' })).toBe('CONFLICT');
  });
});
