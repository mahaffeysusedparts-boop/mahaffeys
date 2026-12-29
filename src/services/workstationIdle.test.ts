import { afterEach, describe, expect, it, vi } from 'vitest';
import { isWorkstationIdle, noteScaleWeightChange, resetWorkstationIdleForTests } from './workstationIdle';

describe('workstation idle', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetWorkstationIdleForTests();
  });

  it('is idle only after both interaction and weight have been quiet', () => {
    vi.useFakeTimers();
    resetWorkstationIdleForTests();
    expect(isWorkstationIdle()).toBe(false);
    vi.advanceTimersByTime(19_000);
    expect(isWorkstationIdle()).toBe(false);
    vi.advanceTimersByTime(1_500);
    expect(isWorkstationIdle()).toBe(true);
    noteScaleWeightChange();
    expect(isWorkstationIdle()).toBe(false);
  });
});
