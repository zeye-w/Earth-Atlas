import assert from "node:assert/strict";
import { test } from "node:test";
import { buildNet } from "../src/fireworks/cityTraffic.ts";
import { CLEAR } from "../src/fireworks/cityWeather.ts";
import { PassersBy } from "../src/fireworks/passersBy.ts";
import { SETTLED } from "../src/fireworks/settled.ts";
import { busyAt, CHOSEN_HOURS, localHour } from "../src/fireworks/streetCrowd.ts";

const grid = () => { const roads = []; const steps = Array.from({ length: 6 }, () => 60); for (let k = -3; k <= 3; k++) roads.push([3, 2, [k * 60, -180, ...steps.flatMap((s) => [0, s])]], [3, 2, [-180, k * 60, ...steps.flatMap((s) => [s, 0])]]); return buildNet({ unit: 1, roads, ground: undefined }, 600); };
const about = (people) => Array.from({ length: people.count }, (_, i) => [people.places[i * 4], people.places[i * 4 + 1]]).filter(([x, y]) => Math.hypot(x, y) < 1_000);

test("the clocks of a city, summer time included", () => {
  assert.equal(localHour(Date.UTC(2026, 11, 26, 12, 30), "paris", 2.3), 13.5);
  assert.equal(localHour(Date.UTC(2026, 6, 1, 12, 30), "new-york", -74), 8.5);
  assert.ok(localHour(Date.UTC(2026, 11, 26, 16), "beijing", 116) < 0.01);
  assert.equal(localHour(Date.UTC(2026, 11, 26, 3), "elsewhere", -90), 21);
});

test("streets are busy by day, nearly empty in the small hours, and emptier in bad weather", () => {
  for (let hour = 0; hour <= 24; hour += 0.25) { const share = busyAt(hour, CLEAR); assert.ok(share > 0 && share <= 1, `${hour} ${share}`); assert.ok(busyAt(hour, { ...CLEAR, rain: 1 }) < share * 0.5 && busyAt(hour, { ...CLEAR, snowfall: 0.9, snow: 1 }) < share * 0.6); }
  assert.ok(busyAt(3, CLEAR) < 0.1 && busyAt(CHOSEN_HOURS.night, CLEAR) < 0.5 && busyAt(CHOSEN_HOURS.day, CLEAR) > 0.8 && busyAt(CHOSEN_HOURS.dusk, CLEAR) > 0.9);
});

test("people keep apart from one another", () => {
  const people = new PassersBy(grid(), 34, () => false, 0, 0);
  let seen = 0, near = 0, crowd = 0;
  for (let step = 0; step < 15 * 120; step++) {
    people.advance(1 / 15, 0, 0);
    if (step % 15) continue;
    const all = about(people);
    for (const [x, y] of all) { const others = all.filter(([a, b]) => Math.hypot(a - x, b - y) < 2.5).length - 1; seen++; if (others) near++; if (others > 1) crowd++; }
  }
  assert.ok(seen > 120 * 25, String(seen)); assert.ok(near < seen * 0.2 && crowd < seen * 0.04, `${near} ${crowd} of ${seen}`);
});

test("who is no longer wanted walks out of sight first; when wanted again they come back", () => {
  const people = new PassersBy(grid(), 30, () => false, 0, 0);
  const close = () => about(people).filter(([x, y]) => Math.hypot(x, y) < 65);
  const before = close().length;
  people.wanted = 5; people.advance(1 / 15, 0, 0);
  assert.equal(close().length, before, "nobody vanishes close by");
  for (let step = 0; step < 15 * 300; step++) people.advance(1 / 15, 0, 0);
  assert.ok(about(people).length < 12, String(about(people).length));
  people.wanted = 30; for (let step = 0; step < 15 * 20; step++) people.advance(1 / 15, 0, 0);
  assert.ok(about(people).length > 20);
});

test("in a small circle around the walker people come and go beyond its edge only", () => {
  const people = new PassersBy(grid(), 20, () => false, 0, 0, 20, 52, 85);
  let popped = 0, seen = 0;
  for (let step = 0; step < 15 * 120; step++) {
    const before = people.places.slice();
    people.advance(1 / 15, 0, 0);
    for (let i = 0; i < people.count; i++) {
      const was = Math.hypot(before[i * 4], before[i * 4 + 1]), is = Math.hypot(people.places[i * 4], people.places[i * 4 + 1]);
      if (is < 50) seen++;
      if (Math.min(was, is) < 50 && Math.hypot(people.places[i * 4] - before[i * 4], people.places[i * 4 + 1] - before[i * 4 + 1]) > 2) popped++;
    }
  }
  assert.ok(seen > 15 * 120 * 2, String(seen)); assert.equal(popped, 0);
  assert.ok(about(people).every(([x, y]) => Math.hypot(x, y) < 98));
});

test("somebody who stands on a street corner does not hold up everyone who comes by", () => {
  const people = new PassersBy(grid(), 30, () => false, 0, 0), settled = [];
  // On every corner of every crossing, wherever they walk.
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const out of [2.6, 3.1, 3.7, 4.3, 5]) settled.push(a * 60 + sx * out, b * 60 + sy * out, ...new Array(SETTLED - 2).fill(0));
  people.settled = settled;
  for (let step = 0; step < 15 * 60; step++) people.advance(1 / 15, 0, 0);
  const was = people.places.slice();
  let stuck = 0;
  const far = new Float32Array(30);
  for (let step = 0; step < 15 * 40; step++) { people.advance(1 / 15, 0, 0); for (let i = 0; i < 30; i++) far[i] = Math.max(far[i], Math.hypot(people.places[i * 4] - was[i * 4], people.places[i * 4 + 1] - was[i * 4 + 1])); }
  for (let i = 0; i < 30; i++) if (Math.hypot(was[i * 4], was[i * 4 + 1]) < 1_000 && far[i] < 5) stuck++;
  assert.ok(stuck <= 1, String(stuck));
});
