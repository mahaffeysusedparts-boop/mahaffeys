import { describe, expect, it } from 'vitest';
import { weatherFlags, weatherFromOpenMeteo, weatherFromWeatherGov } from './officeTvWeather';

describe('office TV weather', () => {
  it('reads Open-Meteo current conditions, hourly rain chance, and a 3-day outlook', () => {
    const weather = weatherFromOpenMeteo({
      current: { temperature_2m: 41.2, weather_code: 61, wind_speed_10m: 8.4, time: '2027-01-01T16:00' },
      hourly: {
        time: ['2027-01-01T16:00', '2027-01-01T17:00', '2027-01-01T18:00', '2027-01-01T19:00'],
        temperature_2m: [41, 40, 39, 38],
        precipitation_probability: [70, 60, 40, 20],
        weather_code: [61, 61, 3, 2],
      },
      daily: {
        time: ['2027-01-01', '2027-01-02', '2027-01-03'],
        temperature_2m_max: [48, 51, 46],
        temperature_2m_min: [33, 35, 30],
        precipitation_probability_max: [70, 20, 10],
        weather_code: [61, 2, 1],
      },
    }, '2027-01-01T21:00:00.000Z');

    expect(weather).toMatchObject({
      available: true,
      temperatureF: 41,
      condition: 'Light rain',
      windMph: 8,
      rainChance: 70,
      highF: 48,
      lowF: 33,
      flags: ['rain'],
    });
    expect(weather?.hours).toHaveLength(4);
    expect(weather?.days.map((day) => day.highF)).toEqual([48, 51, 46]);
  });

  it('flags freezing and storms', () => {
    expect(weatherFlags({ temperatureF: 28, condition: 'Clear' })).toEqual(['freezing']);
    expect(weatherFlags({ temperatureF: 70, condition: 'Thunderstorms', weatherCode: 95 })).toEqual(['storm']);
  });

  it('reads a weather.gov hourly and daily forecast', () => {
    const weather = weatherFromWeatherGov({
      fetchedAt: '2027-01-01T21:00:00.000Z',
      hourly: {
        properties: {
          periods: [
            { startTime: '2027-01-01T16:00:00-05:00', temperature: 44, windSpeed: '7 mph', shortForecast: 'Cloudy', probabilityOfPrecipitation: { value: 15 } },
            { startTime: '2027-01-01T17:00:00-05:00', temperature: 43, windSpeed: '6 mph', shortForecast: 'Cloudy', probabilityOfPrecipitation: { value: 10 } },
            { startTime: '2027-01-01T18:00:00-05:00', temperature: 39, windSpeed: '5 mph', shortForecast: 'Clear', probabilityOfPrecipitation: { value: 5 } },
          ],
        },
      },
      daily: {
        properties: {
          periods: [
            { startTime: '2027-01-01T06:00:00-05:00', temperature: 50, isDaytime: true, shortForecast: 'Sunny', probabilityOfPrecipitation: { value: 10 } },
            { startTime: '2027-01-01T18:00:00-05:00', temperature: 32, isDaytime: false, shortForecast: 'Clear', probabilityOfPrecipitation: { value: 5 } },
          ],
        },
      },
    });
    expect(weather).toMatchObject({ source: 'weather.gov', temperatureF: 44, windMph: 7 });
    expect(weather?.highF).toBeGreaterThanOrEqual(44);
    expect(weather?.lowF).toBeLessThanOrEqual(39);
  });
});
