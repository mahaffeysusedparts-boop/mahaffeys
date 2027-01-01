import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadOfficeTvWeather, resetOfficeTvWeatherCache } from './officeTvWeather';

afterEach(() => {
  resetOfficeTvWeatherCache();
  vi.unstubAllGlobals();
});

describe('office TV weather cache', () => {
  it('returns the last cached reading when a later fetch fails', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('open-meteo.com')) {
        return Response.json({
          current: { temperature_2m: 55, weather_code: 1, wind_speed_10m: 4 },
          hourly: { time: ['2099-01-01T12:00'], temperature_2m: [55], precipitation_probability: [10], weather_code: [1] },
          daily: { time: ['2099-01-01'], temperature_2m_max: [60], temperature_2m_min: [40], precipitation_probability_max: [10], weather_code: [1] },
        });
      }
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = await loadOfficeTvWeather(1_000);
    expect(first).toMatchObject({ available: true, temperatureF: 55, stale: false });

    fetchMock.mockImplementation(async () => { throw new Error('offline'); });
    const later = await loadOfficeTvWeather(1_000 + 13 * 60 * 1000);
    expect(later).toMatchObject({ available: true, temperatureF: 55, stale: true });
  });
});
