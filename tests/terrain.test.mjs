import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { buildMesh, chaletRoof, VERTEX_BYTES } from "../src/fireworks/cityMesh.ts";
import { checkPlan } from "../src/fireworks/cityPlan.ts";
import { limitOrbit, orbitPose } from "../src/fireworks/cityCamera.ts";
import { MOUNTAINS, villageRoads } from "../src/fireworks/mountains.ts";
import { coverImage, footing, groundAt, readTerrain, reliefImage, shadeImage, terrainMesh } from "../src/fireworks/terrain.ts";

const file = (name) => readFileSync(new URL("../public/data/cities/" + name, import.meta.url));
const raw = gunzipSync(file("zermatt-terrain.bin"));
const { terrain, covers } = readTerrain(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));

test("the Matterhorn stands where it should, at its height", () => {
  const { heights, nodes, step, x, y } = terrain.levels[2];
  let top = 0;
  heights.forEach((h, i) => { if (h > heights[top]) top = i; });
  assert.ok(Math.abs(heights[top] + terrain.base - 4478) < 12, String(heights[top] + terrain.base));
  const half = step * (nodes - 1) / 2;
  // 45.9763 N, 7.6586 E from 46.0207 N, 7.7491 E.
  assert.ok(Math.hypot(x - half + top % nodes * step + 7008, y - half + Math.floor(top / nodes) * step + 4935) < 60);
  assert.ok(Math.abs(groundAt(terrain, 0, 0)) < 1, "the village is height 0");
});

test("the ground has no gaps or folds, meets the true heights, and stays small", () => {
  const chunks = terrainMesh(terrain);
  let area = 0, count = 0;
  for (const { vertices, indices } of chunks) for (let i = 0; i < indices.length; i += 3, count++) {
    const [a, b, c] = [0, 1, 2].map((k) => vertices.subarray(indices[i + k] * 3, indices[i + k] * 3 + 3));
    const twice = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    assert.ok(twice > 0);
    area += twice / 2;
    const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3;
    if (Math.hypot(x, y) < 600) assert.ok(Math.abs((a[2] + b[2] + c[2]) / 3 - groundAt(terrain, x, y)) < 1.5);
  }
  assert.equal(area, 32_768 ** 2);
  assert.ok(count > 200_000 && count < 800_000, String(count));
});

test("levels meet along their edges", () => {
  for (const level of terrain.levels.slice(1)) {
    const half = level.step * (level.nodes - 1) / 2;
    for (let k = 0; k <= 32; k++) {
      const along = -half + k * half / 16;
      for (const [x, y] of [[level.x + along, level.y - half], [level.x - half, level.y + along]]) {
        assert.ok(Math.abs(groundAt({ ...terrain, levels: [level] }, x, y) - groundAt({ ...terrain, levels: [terrain.levels[0]] }, x, y)) < 0.3);
      }
    }
  }
});

test("mountains shade the valley when the Sun is low, not when it is high", () => {
  const town = terrain.levels[1], mean = ({ pixels }) => { let sum = 0; for (let i = 0; i < pixels.length; i += 4) sum += pixels[i]; return sum / (pixels.length / 4) / 255; };
  assert.ok(mean(shadeImage(terrain, town, [0.1, 0, 0.995])) > 0.98);
  assert.ok(mean(shadeImage(terrain, town, [-0.8, 0.59, 0.1])) < 0.5);
  assert.equal(mean(shadeImage(terrain, town, [0.9, 0, -0.3])), 0);
  const { size, pixels } = reliefImage(town), cover = coverImage(covers[1], town.nodes);
  assert.equal(size, 1024); assert.equal(pixels.length, cover.pixels.length);
});

test("Zermatt's houses stand on the slope, under gabled roofs", () => {
  const plan = checkPlan(JSON.parse(file("zermatt.json").toString()));
  assert.ok(plan.buildings.length > 1500);
  const chunks = buildMesh(plan, 3000, true, terrain);
  for (const { ground, vertices } of chunks) assert.equal(ground?.length ?? vertices.byteLength / VERTEX_BYTES, vertices.byteLength / VERTEX_BYTES);
  const lifts = chunks.flatMap(({ ground }) => [...ground ?? []]);
  assert.ok(lifts.length > 40_000);
  const { low, mean } = footing(terrain, [900, 600, 920, 600, 920, 620, 900, 620]);
  assert.ok(low < mean && low > 50);
  const roof = chaletRoof([0, 0, 14, 0, 14, 9, 0, 9], 8);
  assert.ok(roof.eaves > 5 && roof.eaves < 7.5);
  assert.ok(roof.faces.flat().some(([x]) => x < -0.9), "wide eaves");
  assert.equal(chaletRoof([0, 0, 60, 0, 60, 40, 0, 40], 12), null);
  const kinds = new Set(villageRoads(plan).map(([kind]) => kind));
  assert.deepEqual([...kinds].sort(), [4, 5]);
});

test("among mountains the camera may look up, and stands on the ground there", () => {
  const { start } = MOUNTAINS.zermatt;
  assert.ok(limitOrbit(start, 2400).pitch > 0 && limitOrbit(start, 2400, -0.22).pitch === start.pitch);
  assert.equal(orbitPose(start, 100).position.z - orbitPose(start).position.z, 100);
});
