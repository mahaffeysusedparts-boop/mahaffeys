import {
  OFFICE_TV_WEATHER_CACHE_MS,
  YARD_WEATHER_LOCATION,
  emptyOfficeTvWeather,
  weatherFromOpenMeteo,
  weatherFromWeatherGov,
  type OfficeTvWeather,
} from '../../src/utils/officeTvWeather';

let cached: OfficeTvWeather | null = null;
let cachedAt = 0;
let inFlight: Promise<OfficeTvWeather> | null = null;

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: { Accept: 'application/json', 'User-Agent': 'MahaffeysYardTV (office dashboard)' },
  });
  if (!response.ok) throw new Error(`Weather request failed (${response.status})`);
  return response.json();
}

async function fetchFreshWeather(): Promise<OfficeTvWeather> {
  const fetchedAt = new Date().toISOString();
  const { latitude, longitude } = YARD_WEATHER_LOCATION;
  try {
    const payload = await fetchJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FNew_York&forecast_days=3`,
    );
    const parsed = weatherFromOpenMeteo(payload, fetchedAt);
    if (parsed) return parsed;
  } catch {
    // Open-Meteo is preferred. weather.gov is the no-key fallback.
  }

  const point = await fetchJson(`https://api.weather.gov/points/${latitude},${longitude}`) as {
    properties?: { forecast?: string; forecastHourly?: string };
  };
  const forecastUrl = point.properties?.forecast;
  const hourlyUrl = point.properties?.forecastHourly;
  if (!forecastUrl || !hourlyUrl) throw new Error('Weather forecast is unavailable');
  const [daily, hourly] = await Promise.all([fetchJson(forecastUrl), fetchJson(hourlyUrl)]);
  const parsed = weatherFromWeatherGov({ hourly, daily, fetchedAt });
  if (!parsed) throw new Error('Weather forecast is unavailable');
  return parsed;
}

/** Cached yard weather. A failed refresh keeps the last good reading. */
export async function loadOfficeTvWeather(now = Date.now()): Promise<OfficeTvWeather> {
  if (cached && now - cachedAt < OFFICE_TV_WEATHER_CACHE_MS) return cached;
  if (inFlight) return inFlight;
  inFlight = fetchFreshWeather()
    .then((fresh) => {
      cached = fresh;
      cachedAt = now;
      return fresh;
    })
    .catch(() => {
      if (cached) return { ...cached, stale: true };
      return emptyOfficeTvWeather();
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export function resetOfficeTvWeatherCache() {
  cached = null;
  cachedAt = 0;
  inFlight = null;
}
