/**
 * The weather and season over a 3D city. "live" follows the scene's time: the
 * season from the date and latitude, the weather from Open-Meteo's hourly
 * values for that place; every other choice is illustrative.
 */
export type CityWeather = "live" | "clear" | "rain" | "snow" | "fog";
export const CITY_WEATHERS: readonly CityWeather[] = ["live", "clear", "rain", "snow", "fog"];
export type Season = "spring" | "summer" | "autumn" | "winter";
export type CitySeason = "live" | Season;
export const CITY_SEASONS: readonly CitySeason[] = ["live", "spring", "summer", "autumn", "winter"];

/** Each from 0 to 1: a grey sky, falling rain, falling snow, fog, wet ground, and snow lying. */
export interface Conditions { overcast: number; rain: number; snowfall: number; fog: number; wet: number; snow: number }
export const CLEAR: Conditions = { overcast: 0, rain: 0, snowfall: 0, fog: 0, wet: 0, snow: 0 };

/** Meteorological seasons; the other way round south of the equator. */
export function seasonAt(time: number, latitude: number): Season {
  const month = (new Date(time).getUTCMonth() + (latitude < 0 ? 6 : 0)) % 12;
  return month < 2 || month === 11 ? "winter" : month < 5 ? "spring" : month < 8 ? "summer" : "autumn";
}

const HOUR = 3_600_000;
export interface HourlyWeather { start: number; codes: (number | null)[]; temperatures: (number | null)[]; snow: (number | null)[]; clouds: (number | null)[] }

export function parseHourly(json: unknown): HourlyWeather {
  const hourly = (json as { hourly?: Record<string, unknown> } | null)?.hourly;
  const list = (name: string, length?: number): (number | null)[] => {
    const values = hourly?.[name];
    if (!Array.isArray(values) || (length !== undefined && values.length !== length)) throw new Error("Unexpected weather: " + name);
    return values.map((value) => typeof value === "number" && Number.isFinite(value) ? value : null);
  };
  const times = list("time");
  if (times.length < 2 || times[0] === null || times[1] !== times[0] + 3600) throw new Error("Unexpected weather hours");
  return { start: times[0] * 1000, codes: list("weather_code", times.length), temperatures: list("temperature_2m", times.length), snow: list("snow_depth", times.length), clouds: list("cloud_cover", times.length) };
}

export interface WeatherNow { conditions: Conditions; code: number; temperature: number | null }

/** The hour around `time`, or null outside what is known. WMO weather codes. */
export function weatherAt(data: HourlyWeather, time: number): WeatherNow | null {
  const i = Math.round((time - data.start) / HOUR), code = data.codes[i];
  if (code === undefined || code === null) return null;
  const heavy = [55, 57, 65, 67, 75, 82, 86, 97, 99].includes(code) ? 1 : [53, 56, 63, 66, 73, 81, 95, 96].includes(code) ? 0.75 : 0.5;
  const snowing = (code >= 71 && code <= 77) || code === 85 || code === 86, raining = !snowing && code >= 51;
  const clouds = (data.clouds[i] ?? 0) / 100;
  // The ground dries slowly.
  let wet = raining ? 1 : 0;
  for (let back = 1; back <= 2 && !wet; back++) { const before = data.codes[i - back] ?? 0; if (before >= 51 && (before < 71 || (before >= 80 && before !== 85 && before !== 86))) wet = 0.5 / back; }
  return {
    code, temperature: data.temperatures[i] ?? null,
    conditions: {
      overcast: raining || snowing ? 0.75 + 0.25 * heavy : code === 45 || code === 48 ? 0.3 : Math.max(0, clouds - 0.55) / 0.45 * 0.8,
      rain: raining ? heavy : 0, snowfall: snowing ? heavy : 0, fog: code === 45 || code === 48 ? 0.85 : snowing ? 0.16 * heavy : 0, wet,
      // A few centimetres cover the ground.
      snow: Math.min(1, Math.max(0, data.snow[i] ?? 0) / 0.05),
    },
  };
}

/** What a chosen weather and season look like; `now` is the live weather, null while unknown (then clear). */
export function conditionsFor(weather: CityWeather, season: CitySeason, now: WeatherNow | null): Conditions {
  const lying = season === "live" ? now?.conditions.snow ?? 0 : season === "winter" ? 0.65 : 0;
  switch (weather) {
    case "live": return now ? { ...now.conditions, snow: Math.max(lying, now.conditions.snowfall * 0.5) } : { ...CLEAR, snow: lying };
    case "rain": return { overcast: 1, rain: 1, snowfall: 0, fog: 0, wet: 1, snow: 0 };
    case "snow": return { overcast: 0.9, rain: 0, snowfall: 0.9, fog: 0.16, wet: 0, snow: 1 };
    case "fog": return { ...CLEAR, fog: 1, snow: lying };
    default: return { ...CLEAR, snow: lying };
  }
}

/** Kinds of live weather with a name of their own in the page. */
export type WeatherKind = "clear" | "cloudy" | "overcast" | "fog" | "rain" | "snow" | "storm";
export const kindOf = (code: number): WeatherKind => code >= 95 ? "storm" : (code >= 71 && code <= 77) || code === 85 || code === 86 ? "snow" : code >= 51 ? "rain" : code >= 45 ? "fog" : code === 3 ? "overcast" : code === 2 ? "cloudy" : "clear";

const REFRESH_MS = 30 * 60_000, RETRY_MS = 60_000;
interface Entry { at: number; data: HourlyWeather | null; busy: boolean }
const known = new Map<string, Entry>();

/** Hourly weather of the last month and the coming day, fetched when first asked for and again after half an hour; `arrived` is called when something new is there. */
export function hourlyWeather(id: string, place: { longitude: number; latitude: number }, arrived: () => void): HourlyWeather | null {
  let entry = known.get(id);
  if (!entry) known.set(id, entry = { at: Number.NEGATIVE_INFINITY, data: null, busy: false });
  const held = entry, now = performance.now();
  if (!held.busy && now - held.at > (held.data ? REFRESH_MS : RETRY_MS)) {
    held.busy = true;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude.toFixed(3)}&longitude=${place.longitude.toFixed(3)}&hourly=weather_code,temperature_2m,snow_depth,cloud_cover&past_days=31&forecast_days=2&timeformat=unixtime`;
    fetch(url, { signal: AbortSignal.timeout(15_000) })
      .then((response) => { if (!response.ok) throw new Error("Weather HTTP " + response.status); return response.json(); })
      .then((json) => { held.data = parseHourly(json); })
      .catch((error: unknown) => { console.warn("City weather unavailable.", error); })
      .finally(() => { held.busy = false; held.at = performance.now(); arrived(); });
  }
  return held.data;
}
