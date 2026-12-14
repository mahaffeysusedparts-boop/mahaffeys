import { describe, expect, it } from 'vitest';
import { LANCASTER_SC, resolveWeatherQuery } from './weatherDefaults';

describe('yard map weather', () => {
  it('uses Lancaster when the tablet does not share a location', () => {
    expect(resolveWeatherQuery(undefined, undefined)).toEqual({
      latitude: LANCASTER_SC.latitude,
      longitude: LANCASTER_SC.longitude,
      placeLabel: 'Lancaster, SC',
    });
  });

  it('keeps a location the tablet actually shared', () => {
    expect(resolveWeatherQuery('34.72', '-80.77').placeLabel).toBeNull();
  });
});
