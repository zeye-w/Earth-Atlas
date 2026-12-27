import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FACADE_GLSL } from "../src/fireworks/cityFacade.ts";
import { MASONRY, signedArea, tintOf } from "../src/fireworks/cityMesh.ts";
import { checkPlan, unpackLine } from "../src/fireworks/cityPlan.ts";
import { lobbyOf, shopAt, shopsIn, streetSet, THING } from "../src/fireworks/streetPlaces.ts";

test("about two thirds of the tall glass buildings have a lobby, always the same ones", () => {
  const all = Array.from({ length: 6_000 }, (_, i) => lobbyOf(i, 80)), share = all.filter(Boolean).length / all.length;
  assert.ok(share > 0.6 && share < 0.72, String(share));
  assert.deepEqual(all, Array.from({ length: 6_000 }, (_, i) => lobbyOf(i, 80)));
  assert.ok(all.every((_, i) => !lobbyOf(i, 20)));
  // The shader decides alike.
  assert.match(FACADE_GLSL, /bool cityHasLobby\(float number, float top\) \{ return top > 24\.0 && cityHash\(vec2\(number, 71\.0\)\) < 0\.66; \}/);
});

test("no awnings hang before a lobby", () => {
  const plan = checkPlan(JSON.parse(readFileSync(new URL("../public/data/cities/new-york.json", import.meta.url)))), { unit } = plan;
  const lobby = plan.buildings.map(([top, base, kind], index) => !base && kind !== 5 && tintOf(kind, top * unit, index) < MASONRY && lobbyOf(index, top * unit));
  // Kind 5 is passed over: only those with a lobby are left, then all the others.
  const only = (kept) => ({ ...plan, buildings: plan.buildings.map((building, i) => lobby[i] === kept ? building : [building[0], building[1], 5, ...building.slice(3)]) });
  assert.ok(lobby.filter(Boolean).length > 10);
  assert.equal(streetSet(only(true), 900).awning.length, 0);
  assert.ok(streetSet(only(false), 900).awning.length > THING * 50);
});

test("some houses have shops, most do not, and awnings hang only over shops", () => {
  const all = Array.from({ length: 6_000 }, (_, i) => i), share = all.filter(shopsIn).length / all.length, bays = all.filter((i) => shopAt(i, i % 7)).length / all.length;
  assert.ok(share > 0.46 && share < 0.54, String(share)); assert.ok(bays > 0.30 && bays < 0.40, String(bays));
  // The shader decides alike.
  assert.ok(FACADE_GLSL.includes("bool cityHasShop(float number, float pair) { return cityHash(vec2(number, 89.0)) < 0.5 && cityHash(vec2(number, 97.0 + pair)) < 0.70; }"));
  const plan = checkPlan(JSON.parse(readFileSync(new URL("../public/data/cities/paris.json", import.meta.url))));
  const kept = (shops) => ({ ...plan, buildings: plan.buildings.map((building, i) => shopsIn(i) === shops ? building : [building[0], building[1], 5, ...building.slice(3)]) });
  for (const thing of ["awning", "cafe"]) { assert.equal(streetSet(kept(false), 900)[thing].length, 0); assert.ok(streetSet(kept(true), 900)[thing].length > THING * 30, thing); }
});

test("no awning hangs where a house without shops has its wall in the same place", () => {
  // Two houses on one spot along a street, over and over.
  const twice = (second) => { const buildings = []; for (let k = 0; k < 40; k++) for (const wanted of [true, second]) { let n = buildings.length; while (shopsIn(n) !== wanted) { buildings.push([30, 0, 5, 0, 0, [[9_000, 0, 1, 0, 0, 1]]]); n++; } buildings.push([30, 0, 1, 0, 0, [[8, k * 30, 20, 0, 0, 24, -20, 0]]]); } return { unit: 1, longitude: 2, roads: [[3, 2, [0, -20, 0, 1_300]]], water: [], grass: [], wooded: [], buildings }; };
  assert.ok(streetSet(twice(true), 1_400).awning.length > THING * 20);
  assert.equal(streetSet(twice(false), 1_400).awning.length, 0);
});

test("the facade shader keeps clear of reserved words and of comments that Cesium trips over", () => {
  assert.doesNotMatch(FACADE_GLSL, /\/\*/);
  const words = new Set(FACADE_GLSL.replace(/\/\/.*/g, "").match(/[A-Za-z_]\w*/g));
  for (const word of ["long", "cast", "half", "input", "output", "filter", "active", "common", "sample", "fixed", "short", "double", "partition", "this", "using", "static", "extern"]) assert.ok(!words.has(word), word);
});
