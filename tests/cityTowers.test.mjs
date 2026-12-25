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
  const plan = checkPlan(JSON.parse(readFileSync(new URL("../public/data/cities/new-york.json", import.meta.url)))), { awning } = streetSet(plan, 900);
  let lobbies = 0;
  assert.ok(awning.length > THING * 50);
  plan.buildings.forEach(([top, base, kind, , , rings], index) => {
    if (base || kind === 5 || tintOf(kind, top * plan.unit, index) >= MASONRY || !lobbyOf(index, top * plan.unit)) return;
    const outer = unpackLine(rings[0], plan.unit);
    if (Math.hypot(outer[0], outer[1]) > 900) return;
    lobbies++;
    const way = Math.sign(signedArea(outer));
    for (let i = 0; i < outer.length; i += 2) {
      const j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], long = Math.hypot(dx, dy), nx = dy / long * way, ny = -dx / long * way;
      if (long < 5) continue;
      for (let k = 0; k < awning.length; k += THING) {
        const x = awning[k] - outer[i], y = awning[k + 1] - outer[i + 1], along = (x * dx + y * dy) / long;
        // Its own awnings would hang 3 cm before it, turned the same way.
        const own = Math.sin(awning[k + 2]) * nx + Math.cos(awning[k + 2]) * ny > 0.999 && Math.abs(x * nx + y * ny - 0.03) < 0.005;
        assert.ok(along < 1 || along > long - 1 || !own, `building ${index}`);
      }
    }
  });
  assert.ok(lobbies > 10, String(lobbies));
});

test("the facade shader keeps clear of reserved words and of comments that Cesium trips over", () => {
  assert.doesNotMatch(FACADE_GLSL, /\/\*/);
  const words = new Set(FACADE_GLSL.replace(/\/\/.*/g, "").match(/[A-Za-z_]\w*/g));
  for (const word of ["long", "cast", "half", "input", "output", "filter", "active", "common", "sample", "fixed", "short", "double", "partition", "this", "using", "static", "extern"]) assert.ok(!words.has(word), word);
});
