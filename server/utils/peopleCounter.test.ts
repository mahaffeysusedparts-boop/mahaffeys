import { describe, expect, it } from 'vitest';
import { mergePeopleCounterConfig, peopleCounterEnabled, peopleCounterUrl } from './peopleCounter';

describe('people counter app config', () => {
  it('stays off unless both the flag and a private worker URL are set', () => {
    expect(peopleCounterEnabled({})).toBe(false);
    expect(peopleCounterEnabled({ NITRO_PEOPLE_COUNTER_ENABLED: 'true' })).toBe(false);
    expect(peopleCounterUrl({ NITRO_PEOPLE_COUNTER_URL: 'http://people-counter:8090' })).toBe('http://people-counter:8090');
    expect(peopleCounterEnabled({
      NITRO_PEOPLE_COUNTER_ENABLED: 'true',
      NITRO_PEOPLE_COUNTER_URL: 'http://people-counter:8090',
    })).toBe(true);
  });

  it('keeps stream ids fixed when an admin edits a zone', () => {
    const merged = mergePeopleCounterConfig({
      counters: [{ id: 'scale', stream: 'other', minBoxHeight: 0.02 } as never],
    });
    const scale = merged.counters.find((counter) => counter.id === 'scale');
    expect(scale?.stream).toBe('h-shed');
    expect(scale?.minBoxHeight).toBe(0.02);
    expect(merged.counters.find((counter) => counter.id === 'lobby')?.stream).toBe('i-lobby');
  });
});
