import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { REGIONS } from "../src/cityViews.ts";
import { checkPlan } from "../src/fireworks/cityPlan.ts";
import { blockedLookup, freePlace, openHeading, roomFor, stepWalker, strideOf, WALK_SHARE } from "../src/fireworks/cityWalk.ts";
import { walkGrid } from "../src/fireworks/walkGrid.ts";

const start = { east: 0, north: 0, heading: 0, pitch: 0 };

test("walls stop a walker, who slides along them and never gets inside", () => {
  const wall = roomFor((x, y) => y > 10 && y < 14 || Math.abs(x) > 60);
  const ahead = stepWalker(start, 0, 40, wall);
  assert.ok(ahead.north > 8 && ahead.north < 9);
  const aside = stepWalker(start, 30, 30, wall);
  assert.ok(aside.north < 9 && aside.east > 15 && !wall(aside.east, aside.north));
  // Even one long frame does not jump across.
  assert.ok(stepWalker(start, 0, 400, wall).north < 9);
  const free = stepWalker(start, 3, 4, () => false);
  assert.ok(Math.hypot(free.east - 3, free.north - 4) < 1e-9);
});

test("one starts on open ground and looks down the street", () => {
  const street = (x, y) => Math.abs(x - 40) > 8, at = freePlace(0, 0, roomFor(street));
  assert.ok(Math.abs(at[0] - 40) <= 3);
  assert.equal(freePlace(0, 0, () => true, 30), null);
  // Not into a walled yard.
  const yard = (x, y) => Math.max(Math.abs(x), Math.abs(y)) > 20 && Math.max(Math.abs(x), Math.abs(y)) < 24, out = freePlace(0, 0, roomFor(yard));
  assert.ok(Math.max(...out.map(Math.abs)) > 24);
  const way = openHeading(40, 0, 0.5, street);
  assert.ok(Math.abs(Math.sin(way)) < 0.1, String(way));
});

test("keys make a stride, no faster aslant, a run with Shift", () => {
  assert.deepEqual(strideOf(new Set()), { ahead: 0, right: 0, turn: 0 });
  assert.equal(strideOf(new Set(["KeyW"])).ahead, WALK_SHARE);
  const slant = strideOf(new Set(["KeyW", "KeyD", "ShiftLeft"]));
  assert.ok(Math.abs(Math.hypot(slant.ahead, slant.right) - 1) < 1e-9);
  assert.equal(strideOf(new Set(["KeyW", "ArrowUp", "KeyS"])).ahead, WALK_SHARE);
  assert.equal(strideOf(new Set(["KeyA", "KeyD", "ArrowLeft"])).turn, -1);
});

test("bridges cross the water, houses and landmarks are solid", () => {
  const square = (x, y, r) => [Math.round((x - r) * 10), Math.round((y - r) * 10), r * 20, 0, 0, r * 20, -r * 20, 0];
  const plan = { source: "", half: 200, unit: 0.1, water: [[[-2000, -200, 4000, 0, 0, 400, -4000, 0]]], wooded: [], grass: [], rails: [], roads: [[2, 2, [0, -1500, 0, 3000]]], buildings: [[200, 0, 1, 0, 0, [square(80, 80, 10)]], [200, 60, 1, 0, 0, [square(-80, 80, 10)]]] };
  const { bits, half, cell } = walkGrid(plan), blocked = blockedLookup(bits, half, cell);
  assert.ok(blocked(60, 0) && !blocked(0, 0) && !blocked(60, 60));
  assert.ok(blocked(80, 80) && blocked(70, 80));
  assert.ok(!blocked(-80, 80), "one walks under what stands on pillars");
  assert.ok(blocked(500, 0), "the edge of the plan");
});

for (const { model: { id } } of REGIONS) test(`one can go for a walk in ${id}`, () => {
  const plan = checkPlan(JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url)))), { bits, half, cell } = walkGrid(plan);
  const blocked = blockedLookup(bits, half, cell), tight = roomFor(blocked), at = freePlace(0, 0, tight);
  assert.ok(at && Math.hypot(...at) < 150);
  // Flood the streets from there, four metres at a time: they hang together.
  const seen = new Set(["0,0"]), queue = [[0, 0]];
  while (queue.length && seen.size < 6_000) { const [i, j] = queue.pop(); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const key = `${i + u},${j + v}`; if (!seen.has(key) && !tight(at[0] + (i + u) * 4, at[1] + (j + v) * 4)) { seen.add(key); queue.push([i + u, j + v]); } } }
  assert.ok(seen.size >= 6_000, String(seen.size));
});
