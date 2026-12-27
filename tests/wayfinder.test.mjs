import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkPlan } from "../src/fireworks/cityPlan.ts";
import { buildNet } from "../src/fireworks/cityTraffic.ts";
import { blockedLookup, freePlace, roomFor } from "../src/fireworks/cityWalk.ts";
import { ahead, headingUp, Wayfinder } from "../src/fireworks/wayfinder.ts";
import { walkPlaces } from "../src/fireworks/walkPlaces.ts";
import { walkGrid, WALK_REACH_M } from "../src/fireworks/walkGrid.ts";

const long = (route) => { let sum = 0; for (let i = 0; i + 3 < route.length; i += 2) sum += Math.hypot(route[i + 2] - route[i], route[i + 3] - route[i + 1]); return sum; };

test("round a wall, over the bridge, and rather along the street; not where no bridge leads", () => {
  // A river from west to east, ten metres wide, with a bridge at x = 60; a house in the way.
  const river = (x, y) => y > 40 && y < 50 && Math.abs(x - 60) > 6, house = (x, y) => x > -30 && x < 30 && y > 10 && y < 25;
  const way = new Wayfinder((x, y) => river(x, y) || house(x, y), null, 200, 0, 0), route = way.route(0, 0, 0, 90);
  assert.ok(long(route) > 125 && long(route) < 185, String(long(route)));
  for (let i = 0; i + 3 < route.length; i += 2) for (let t = 0; t <= 1; t += 0.05) { const x = route[i] + (route[i + 2] - route[i]) * t, y = route[i + 1] + (route[i + 3] - route[i + 1]) * t; assert.ok(!river(x, y) && !house(x, y), `${x} ${y}`); }
  // Ground there within reach, but on this side of the water.
  const cut = new Wayfinder((x, y) => y > 40 && y < 50, null, 400, 0, 0);
  assert.equal(cut.route(0, 0, 0, 260), null);
  const net = buildNet({ unit: 1, roads: [[3, 2, [0, 0, 0, 100, 100, 0]]], ground: undefined }, 900), street = new Wayfinder(() => false, net, 200, 0, 0).route(0, 0, 100, 100);
  assert.ok(long(street) > 185, "along the street, not over the field: " + long(street));
});

test("what is still ahead on a route", () => {
  const { off, rest, metres } = ahead([0, 0, 0, 100, 100, 100], 4, 60);
  assert.equal(off, 4); assert.deepEqual(rest, [4, 60, 0, 60, 0, 100, 100, 100]); assert.equal(metres, 144);
});

for (const id of ["paris", "shanghai", "tokyo", "london", "new-york", "washington", "beijing", "zermatt"]) test(`the way to the landmarks of ${id} can be walked`, () => {
  const plan = checkPlan(JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url)))), { bits, half, cell } = walkGrid(plan), blocked = blockedLookup(bits, half, cell), tight = roomFor(blocked);
  const at = freePlace(60, -40, tight), finder = new Wayfinder(blocked, buildNet(plan, 1_700), WALK_REACH_M, ...at), places = walkPlaces(id, WALK_REACH_M, true, plan.landmark);
  assert.ok(places.every(({ label }) => /\p{Script=Han}/u.test(label)), JSON.stringify(places.map(({ label }) => label)));
  let there = 0, inside = 0, all = 0;
  const told = [];
  for (const { name, x, y } of places) {
    const since = performance.now(), route = finder.route(...at, x, y), took = performance.now() - since;
    told.push(`${name} ${route ? Math.round(long(route)) : "no way"} (${Math.round(Math.hypot(x - at[0], y - at[1]))}) ${Math.round(took)} ms`);
    if (!route) continue;
    there++; assert.ok(took < 3_000, name);
    for (let i = 2; i + 3 < route.length; i += 2) { const n = Math.ceil(Math.hypot(route[i + 2] - route[i], route[i + 3] - route[i + 1])); for (let m = 0; m < n; m++) { all++; if (blocked(route[i] + (route[i + 2] - route[i]) * m / n, route[i + 1] + (route[i + 3] - route[i + 1]) * m / n)) inside++; } }
  }
  console.log("#", told.join("; "));
  assert.ok(there >= 1 && inside <= all * 0.01, `${there} ${inside} of ${all}`);
});

test("on the small map ahead is up and the right hand is to the right, whichever way one looks", () => {
  for (const heading of [0, 0.7, Math.PI / 2, 2.4, -1.9]) {
    const [a, b, c, d, e, f] = headingUp(300, -120, heading, 2, 100), on = (x, y) => [a * x + c * y + e, b * x + d * y + f].map((v) => Math.round(v * 1e6) / 1e6 + 0);
    assert.deepEqual(on(300, -120), [100, 100]);
    assert.deepEqual(on(300 + 10 * Math.sin(heading), -120 + 10 * Math.cos(heading)), [100, 80], "ahead");
    assert.deepEqual(on(300 + 10 * Math.cos(heading), -120 - 10 * Math.sin(heading)), [120, 100], "to the right");
  }
});
