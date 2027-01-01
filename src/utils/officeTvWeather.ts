/** Yard weather shown on the office TV. Fetched on the server, never from the browser. */

export const YARD_WEATHER_LOCATION = {
  label: 'Lancaster yard',
  address: '1475 N Rocky River Rd, Lancaster, SC 29720',
  latitude: 34.75,
  longitude: -80.77,
} as const;

export const OFFICE_TV_WEATHER_CACHE_MS = 12 * 60 * 1000;

export interface OfficeTvWeatherHour {
  timeLabel: string;
  temperatureF: number;
  rainChance: number | null;
  condition: string;
}

export interface OfficeTvWeatherDay {
  label: string;
  highF: number;
  lowF: number;
  rainChance: number | null;
  condition: string;
}

export interface OfficeTvWeather {
  available: boolean;
  stale: boolean;
  source: 'open-meteo' | 'weather.gov' | null;
  location: string;
  fetchedAt: string | null;
  temperatureF: number | null;
  condition: string | null;
  windMph: number | null;
  rainChance: number | null;
  highF: number | null;
  lowF: number | null;
  hours: OfficeTvWeatherHour[];
  days: OfficeTvWeatherDay[];
  flags: Array<'rain' | 'freezing' | 'storm'>;
}

const WEATHER_CODES: Record<number, string> = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Icy fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Heavy showers', 95: 'Thunderstorms', 96: 'Thunderstorms', 99: 'Thunderstorms',
};

export function weatherConditionFromCode(code: number | null | undefined): string {
  if (code == null || !Number.isFinite(code)) return 'Current conditions';
  return WEATHER_CODES[code] ?? 'Current conditions';
}

export function weatherFlags(input: {
  temperatureF?: number | null;
  rainChance?: number | null;
  condition?: string | null;
  weatherCode?: number | null;
}): Array<'rain' | 'freezing' | 'storm'> {
  const flags: Array<'rain' | 'freezing' | 'storm'> = [];
  const condition = (input.condition ?? '').toLowerCase();
  const code = input.weatherCode ?? null;
  const rain = (input.rainChance ?? 0) >= 50
    || (code != null && ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)))
    || /rain|drizzle|shower/.test(condition);
  const storm = (code != null && code >= 95) || /thunder|storm/.test(condition);
  const freezing = (input.temperatureF != null && input.temperatureF <= 32)
    || (code != null && (code === 48 || code === 66 || code === 67 || (code >= 71 && code <= 77)))
    || /freez|snow|icy|ice/.test(condition);
  if (rain) flags.push('rain');
  if (freezing) flags.push('freezing');
  if (storm) flags.push('storm');
  return flags;
}

export function emptyOfficeTvWeather(): OfficeTvWeather {
  return {
    available: false,
    stale: false,
    source: null,
    location: YARD_WEATHER_LOCATION.label,
    fetchedAt: null,
    temperatureF: null,
    condition: null,
    windMph: null,
    rainChance: null,
    highF: null,
    lowF: null,
    hours: [],
    days: [],
    flags: [],
  };
}

function round(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : null;
}

function hourLabel(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric' }).format(date);
}

function dayLabel(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(date);
}

export function weatherFromOpenMeteo(payload: unknown, fetchedAt: string): OfficeTvWeather | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as {
    current?: { temperature_2m?: number; weather_code?: number; wind_speed_10m?: number; time?: string };
    hourly?: { time?: string[]; temperature_2m?: number[]; precipitation_probability?: number[]; weather_code?: number[] };
    daily?: { time?: string[]; temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[]; weather_code?: number[] };
  };
  const temperatureF = round(data.current?.temperature_2m);
  if (temperatureF == null) return null;
  const condition = weatherConditionFromCode(data.current?.weather_code);
  const now = Date.now();
  const hours: OfficeTvWeatherHour[] = [];
  const hourTimes = data.hourly?.time ?? [];
  const upcoming = hourTimes
    .map((time, index) => ({ time, index }))
    .filter((item) => item.time && Date.parse(item.time) >= now - 30 * 60 * 1000);
  const chosen = (upcoming.length > 0 ? upcoming : hourTimes.map((time, index) => ({ time, index }))).slice(0, 4);
  for (const { time, index } of chosen) {
    if (!time) continue;
    hours.push({
      timeLabel: hourLabel(time),
      temperatureF: round(data.hourly?.temperature_2m?.[index]) ?? temperatureF,
      rainChance: round(data.hourly?.precipitation_probability?.[index]),
      condition: weatherConditionFromCode(data.hourly?.weather_code?.[index]),
    });
  }
  const days: OfficeTvWeatherDay[] = (data.daily?.time ?? []).slice(0, 3).map((date, index) => ({
    label: dayLabel(date),
    highF: round(data.daily?.temperature_2m_max?.[index]) ?? temperatureF,
    lowF: round(data.daily?.temperature_2m_min?.[index]) ?? temperatureF,
    rainChance: round(data.daily?.precipitation_probability_max?.[index]),
    condition: weatherConditionFromCode(data.daily?.weather_code?.[index]),
  }));
  const rainChance = hours[0]?.rainChance ?? days[0]?.rainChance ?? null;
  return {
    available: true,
    stale: false,
    source: 'open-meteo',
    location: YARD_WEATHER_LOCATION.label,
    fetchedAt,
    temperatureF,
    condition,
    windMph: round(data.current?.wind_speed_10m),
    rainChance,
    highF: days[0]?.highF ?? null,
    lowF: days[0]?.lowF ?? null,
    hours,
    days,
    flags: weatherFlags({ temperatureF, rainChance, condition, weatherCode: data.current?.weather_code }),
  };
}

function parseWindMph(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value !== 'string') return null;
  const match = value.match(/(\d+(?:\.\d+)?)/);
  return match ? Math.round(Number(match[1])) : null;
}

export function weatherFromWeatherGov(input: {
  hourly: unknown;
  daily: unknown;
  fetchedAt: string;
}): OfficeTvWeather | null {
  const hourlyPeriods = (input.hourly as { properties?: { periods?: Array<Record<string, unknown>> } })?.properties?.periods;
  const dailyPeriods = (input.daily as { properties?: { periods?: Array<Record<string, unknown>> } })?.properties?.periods;
  if (!Array.isArray(hourlyPeriods) || hourlyPeriods.length === 0) return null;
  const current = hourlyPeriods[0];
  const temperatureF = round(current.temperature);
  if (temperatureF == null) return null;
  const condition = String(current.shortForecast || 'Current conditions');
  const rainChance = round((current.probabilityOfPrecipitation as { value?: unknown } | undefined)?.value);
  const hours = hourlyPeriods.slice(0, 4).map((period) => ({
    timeLabel: hourLabel(String(period.startTime || '')),
    temperatureF: round(period.temperature) ?? temperatureF,
    rainChance: round((period.probabilityOfPrecipitation as { value?: unknown } | undefined)?.value),
    condition: String(period.shortForecast || condition),
  }));
  const days: OfficeTvWeatherDay[] = [];
  for (const period of dailyPeriods ?? []) {
    const start = String(period.startTime || '').slice(0, 10);
    const existing = days.find((day) => day.label === dayLabel(start));
    const temp = round(period.temperature);
    if (temp == null) continue;
    if (!existing) {
      days.push({
        label: dayLabel(start),
        highF: temp,
        lowF: temp,
        rainChance: round((period.probabilityOfPrecipitation as { value?: unknown } | undefined)?.value),
        condition: String(period.shortForecast || condition),
      });
    } else {
      existing.highF = Math.max(existing.highF, temp);
      existing.lowF = Math.min(existing.lowF, temp);
    }
    if (days.length >= 3 && period.isDaytime === false) break;
  }
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const todayTemps = hourlyPeriods
    .filter((period) => String(period.startTime || '').startsWith(todayKey))
    .map((period) => round(period.temperature))
    .filter((value): value is number => value != null);
  const todayHigh = todayTemps.length ? Math.max(...todayTemps) : (days[0]?.highF ?? null);
  const todayLow = todayTemps.length ? Math.min(...todayTemps) : (days[0]?.lowF ?? null);
  return {
    available: true,
    stale: false,
    source: 'weather.gov',
    location: YARD_WEATHER_LOCATION.label,
    fetchedAt: input.fetchedAt,
    temperatureF,
    condition,
    windMph: parseWindMph(current.windSpeed),
    rainChance,
    highF: todayHigh,
    lowF: todayLow,
    hours,
    days: days.slice(0, 3),
    flags: weatherFlags({ temperatureF, rainChance, condition }),
  };
}
