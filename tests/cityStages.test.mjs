import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { REGIONS } from "../src/cityViews.ts";
import { limitOrbit, orbitPose } from "../src/fireworks/cityCamera.ts";
import { CITY_STAGES, onStage, SHOW_CITIES } from "../src/fireworks/cityStages.ts";
import { unpackLine } from "../src/fireworks/cityPlan.ts";
import { createFireworkShow } from "../src/fireworks/physics.ts";

test("every modelled city has a stage and its data", () => {
  assert.deepEqual(SHOW_CITIES.map((city) => city.city).sort(), Object.keys(CITY_STAGES).sort());
  assert.equal(SHOW_CITIES.length, REGIONS.length);
  for (const { city } of SHOW_CITIES) assert.ok(existsSync(new URL(`../public/data/cities/${city}.json`, import.meta.url)));
});

for (const [id, stage] of Object.entries(CITY_STAGES)) {
  test(id + ": the camera may stand there, clear of roofs, with every burst in the picture", () => {
    const { view } = stage;
    assert.deepEqual(limitOrbit(view, 2_400), view);
    const { position: p, direction: d, up: u } = orbitPose(view);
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
