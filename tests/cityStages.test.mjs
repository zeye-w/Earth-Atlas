import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { REGIONS } from "../src/cityViews.ts";
import { limitOrbit, orbitPose } from "../src/fireworks/cityCamera.ts";
import { CITY_STAGES, onStage, SHOW_CITIES } from "../src/fireworks/cityStages.ts";
import { inWindow, unpackLine } from "../src/fireworks/cityPlan.ts";
import { detailWindow } from "../src/fireworks/cityScenery.ts";
import { gunzipSync } from "node:zlib";
import { MOUNTAINS } from "../src/fireworks/mountains.ts";
import { gentleGround, readTerrain } from "../src/fireworks/terrain.ts";
import { getSpaceState } from "../src/fireworks/spaceState.ts";
import { createFireworkShow } from "../src/fireworks/physics.ts";

test("every modelled city has a stage and its data", () => {
  assert.deepEqual(SHOW_CITIES.map((city) => city.city).sort(), Object.keys(CITY_STAGES).sort());
  assert.equal(SHOW_CITIES.length, REGIONS.length);
  for (const { city } of SHOW_CITIES) assert.ok(existsSync(new URL(`../public/data/cities/${city}.json`, import.meta.url)));
});

for (const [id, stage] of Object.entries(CITY_STAGES)) {
  test(id + ": the camera may stand there, clear of roofs, with every burst in the picture", () => {
    const { view } = stage, mountain = Boolean(MOUNTAINS[id]);
    assert.deepEqual(limitOrbit(view, 2_400, mountain ? -0.22 : undefined), view);
    const { position: p, direction: d, up: u } = orbitPose(view);
    if (mountain) {
      // As CityCamera does: over the slope it would otherwise stand in.
      const raw = gunzipSync(readFileSync(new URL(`../public/data/cities/${id}-terrain.bin`, import.meta.url)));
      const { terrain } = readTerrain(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
      assert.ok(Math.abs(gentleGround(terrain, stage.east, stage.north)) < 60, "shells rise from about the village's level");
      p.z = Math.max(p.z + gentleGround(terrain, view.east, view.north), gentleGround(terrain, p.x, p.y) + 35);
    }
    const plan = JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url), "utf8"));
    const roofs = plan.buildings.filter(([, , , , , [outer]]) => { const line = unpackLine(outer, plan.unit); return line.some((_, i) => i % 2 === 0 && Math.hypot(line[i] - p.x, line[i + 1] - p.y) < 60); });
    assert.ok(roofs.every(([top]) => top * plan.unit < p.z - 20));
    const right = [d.y * u.z - d.z * u.y, d.z * u.x - d.x * u.z, d.x * u.y - d.y * u.x];
    for (const burst of createFireworkShow("bloom", 1).bursts) {
      const at = onStage(stage, burst.east, burst.north, burst.height), v = [at[0] - p.x, at[1] - p.y, at[2] - p.z];
      const along = v[0] * d.x + v[1] * d.y + v[2] * d.z;
      // Cesium's 60 degrees across a wide window: about 18 degrees up and 30 to the side.
      assert.ok(along > 500);
      assert.ok(Math.abs(v[0] * right[0] + v[1] * right[1] + v[2] * right[2]) / along < 0.45);
      assert.ok((v[0] * u.x + v[1] * u.y + v[2] * u.z) / along < 0.30);
    }
  });
}

test("the space show's fireworks start from listed cities too", () => {
  for (const site of getSpaceState().sites.filter(({ kind }) => kind === "fireworks")) assert.ok(SHOW_CITIES.some(({ label, longitude, latitude }) => label === site.label && longitude === site.longitude && latitude === site.latitude));
});

test("finer ground follows the view in steps, and only what shows there is drawn", () => {
  assert.deepEqual([400, 1_000, 2_300].map((distance) => detailWindow(10, 20, distance).half), [350, 700, 1_400]);
  const window = { x: 100, y: 0, half: 50 };
  assert.equal(inWindow([60, 0, 300, 0], window, 0), true);
  assert.equal(inWindow([0, 0, 40, 10], window, 5), false);
  assert.equal(inWindow([0, 0, 40, 10], window, 15), true);
});
