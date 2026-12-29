import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PEOPLE_COUNTER_DEFAULTS, displayCount, formatDowntime, isManagerRole } from './peopleCounter';

describe('people counter defaults', () => {
  it('keeps lobby and scale streams separate', () => {
    expect(PEOPLE_COUNTER_DEFAULTS.counters.map((counter) => counter.stream)).toEqual(['i-lobby', 'h-shed']);
    expect(PEOPLE_COUNTER_DEFAULTS.counters.find((counter) => counter.id === 'scale')?.minBoxHeight)
      .toBeLessThan(PEOPLE_COUNTER_DEFAULTS.counters.find((counter) => counter.id === 'lobby')!.minBoxHeight);
  });

  it('matches the worker defaults file', () => {
    const worker = JSON.parse(readFileSync(new URL('../../people-counter/defaults.json', import.meta.url), 'utf8'));
    expect(worker.counters).toEqual(PEOPLE_COUNTER_DEFAULTS.counters);
    expect(worker.hours).toEqual(PEOPLE_COUNTER_DEFAULTS.hours);
    expect(worker.fps).toEqual(PEOPLE_COUNTER_DEFAULTS.fps);
    expect(worker.scoreThreshold).toEqual(PEOPLE_COUNTER_DEFAULTS.scoreThreshold);
    expect(worker.timezone).toEqual(PEOPLE_COUNTER_DEFAULTS.timezone);
  });

  it('shows a correction without losing the raw camera count', () => {
    expect(displayCount(12, 10)).toBe(10);
    expect(displayCount(12, null)).toBe(12);
    expect(formatDowntime(75)).toBe('1m 15s');
    expect(isManagerRole('yard_manager')).toBe(true);
    expect(isManagerRole('scale_operator')).toBe(false);
  });

  it('does not start the counter from the usual app deploy, and does not make the app depend on it', () => {
    const compose = readFileSync(new URL('../../compose.yaml', import.meta.url), 'utf8');
    expect(compose).toContain('profiles: ["people-counter"]');
    expect(compose).toContain('NITRO_PEOPLE_COUNTER_ENABLED: ${NITRO_PEOPLE_COUNTER_ENABLED:-false}');
    const appService = compose.split('\n  mahaffeys:')[1]?.split('\n  nginx:')[0] ?? '';
    const dependsOn = appService.split('depends_on:')[1]?.split('environment:')[0] ?? '';
    expect(dependsOn).not.toContain('people-counter');
    expect(compose).toContain('# go2rtc:');
  });
});
