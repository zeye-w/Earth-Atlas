import assert from "node:assert/strict";
import { test } from "node:test";
import { conditionsFor, kindOf, parseHourly, seasonAt, weatherAt } from "../src/fireworks/cityWeather.ts";

const start = Date.UTC(2026, 11, 1) / 1000;
const reply = (codes, snow = 0) => ({ hourly: { time: codes.map((_, i) => start + i * 3600), weather_code: codes, temperature_2m: codes.map(() => -2.4), snow_depth: codes.map(() => snow), cloud_cover: codes.map(() => 100) } });
const at = (codes, hour, snow) => weatherAt(parseHourly(reply(codes, snow)), (start + hour * 3600) * 1000);

test("seasons follow the date, the other way round in the south", () => {
  const day = (month) => Date.UTC(2026, month - 1, 15);
  assert.deepEqual([1, 4, 7, 10, 12].map((month) => seasonAt(day(month), 40)), ["winter", "spring", "summer", "autumn", "winter"]);
  assert.deepEqual([1, 7].map((month) => seasonAt(day(month), -34)), ["summer", "winter"]);
});

test("the hour around a moment gives rain, snow, fog and what lies on the ground", () => {
  const rain = at([0, 61, 65, 0], 2).conditions;
  assert.ok(rain.rain === 1 && rain.wet === 1 && rain.snowfall === 0 && rain.overcast === 1);
  const after = at([61, 65, 3], 2).conditions;
  assert.ok(after.rain === 0 && after.wet > 0 && after.wet < 1, "still wet");
  const snow = at([3, 75], 1, 0.02);
  assert.ok(snow.conditions.snowfall === 1 && snow.conditions.wet === 0 && Math.abs(snow.conditions.snow - 0.4) < 1e-9 && snow.temperature === -2.4);
  assert.ok(at([0, 45], 1).conditions.fog > 0.5);
  assert.equal(at([0, 0], 5), null, "outside what is known");
  assert.throws(() => parseHourly({ hourly: { time: [start, start + 3600], weather_code: [0] } }));
  assert.throws(() => parseHourly(null));
  assert.deepEqual([0, 2, 3, 48, 80, 86, 95].map(kindOf), ["clear", "cloudy", "overcast", "fog", "rain", "snow", "storm"]);
});

test("live follows the data, a choice of one's own does not, and missing data means clear", () => {
  const now = at([75, 75], 1, 0.1);
  assert.equal(conditionsFor("live", "live", now).snowfall, 1);
  assert.deepEqual(conditionsFor("live", "live", null), { overcast: 0, rain: 0, snowfall: 0, fog: 0, wet: 0, snow: 0 });
  assert.equal(conditionsFor("clear", "live", now).snow, 1, "snow on the ground stays under a clear sky");
  assert.equal(conditionsFor("clear", "summer", now).snow, 0);
  assert.equal(conditionsFor("rain", "winter", now).snow, 0);
});
