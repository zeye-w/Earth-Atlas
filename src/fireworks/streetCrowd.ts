import type { Conditions } from "./cityWeather.ts";

/** Clock time counts for people: what is late depends on the time zone, not on the Sun alone. */
const ZONES: Readonly<Record<string, string>> = {
  beijing: "Asia/Shanghai", shanghai: "Asia/Shanghai", tokyo: "Asia/Tokyo", london: "Europe/London", paris: "Europe/Paris", zermatt: "Europe/Zurich", "new-york": "America/New_York", washington: "America/New_York",
  "hong-kong": "Asia/Hong_Kong", dubai: "Asia/Dubai", sydney: "Australia/Sydney", reykjavik: "Atlantic/Reykjavik", manchester: "Europe/London", "cape-town": "Africa/Johannesburg", papeete: "Pacific/Tahiti",
};
const clocks = new Map<string, Intl.DateTimeFormat>();

/** Hours since midnight on the clocks of a city; by its longitude where the zone is not known. */
export function localHour(time: number, city: string, longitude: number): number {
  const zone = ZONES[city];
  if (!zone) return (((time / 3_600_000 + longitude / 15) % 24) + 24) % 24;
  let clock = clocks.get(city);
  if (!clock) clocks.set(city, clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "numeric", minute: "numeric", hourCycle: "h23" }));
  let hour = 0, minute = 0;
  for (const { type, value } of clock.formatToParts(time)) if (type === "hour") hour = Number(value); else if (type === "minute") minute = Number(value);
  return hour + minute / 60;
}

/** Illustrative, not counted anywhere: the share of the most people about, by the hour. */
const DAY: ReadonlyArray<readonly [hour: number, share: number]> = [
  [0, 0.16], [2, 0.06], [4.5, 0.05], [6, 0.18], [8.5, 0.85], [10, 0.7], [12.5, 1], [15, 0.75], [18, 1], [20, 0.8], [22, 0.42], [24, 0.16],
];
/** Of the people there is room for, at the busiest hour: quiet streets, and less to draw. */
export const PEOPLE_SHARE = 0.5;
/** What the lights chosen by hand stand for. */
export const CHOSEN_HOURS = { day: 14, dusk: 18.5, night: 22 } as const;

/** How busy the streets are, 0 to 1: by the hour, and fewer people in rain, snow and fog. */
export function busyAt(hour: number, { rain, snowfall, fog, snow }: Pick<Conditions, "rain" | "snowfall" | "fog" | "snow">): number {
  const next = Math.max(1, DAY.findIndex(([at]) => at >= hour)), [from, low] = DAY[next - 1], [to, high] = DAY[next];
  return (low + (high - low) * (hour - from) / (to - from)) * (1 - 0.55 * rain) * (1 - 0.45 * snowfall) * (1 - 0.2 * fog) * (1 - 0.12 * snow);
}
