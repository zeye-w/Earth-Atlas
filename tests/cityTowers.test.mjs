import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FACADE_GLSL } from "../src/fireworks/cityFacade.ts";
import { MASONRY, signedArea, tintOf } from "../src/fireworks/cityMesh.ts";
import { checkPlan, unpackLine } from "../src/fireworks/cityPlan.ts";
import { lobbyOf, streetSet, THING } from "../src/fireworks/streetPlaces.ts";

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

test("the facade shader keeps clear of reserved words and of comments that Cesium trips over", () => {
  assert.doesNotMatch(FACADE_GLSL, /\/\*/);
  const words = new Set(FACADE_GLSL.replace(/\/\/.*/g, "").match(/[A-Za-z_]\w*/g));
  for (const word of ["long", "cast", "half", "input", "output", "filter", "active", "common", "sample", "fixed", "short", "double", "partition", "this", "using", "static", "extern"]) assert.ok(!words.has(word), word);
});
