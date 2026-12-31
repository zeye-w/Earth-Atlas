import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { aroundMesh, readAround, reliefAt } from "../src/fireworks/around.ts";
import { unpackLine } from "../src/fireworks/cityPlan.ts";
import { palm } from "../src/fireworks/cityStreets.ts";

const land = (id) => { const file = gunzipSync(readFileSync(`public/data/cities/${id}-around.bin`)); return readAround(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)); };

for (const [id, peak, x, y] of [["cape-town", 900, -1_000, -4_900], ["papeete", 1_500, 9_000, -9_000]]) test(`${id}: mountains stand behind the town, houses and streets on level ground`, () => {
  const around = land(id), plan = JSON.parse(readFileSync(`public/data/cities/${id}.json`, "utf8"));
  assert.equal(around.close, true);
  assert.ok(around.heights.reduce((a, b) => Math.max(a, b), 0) / 10 > peak);
  assert.ok(reliefAt(around, x, y) > peak * 0.6, String(reliefAt(around, x, y)));
  let buried = 0;
  for (const building of plan.buildings) { const [a, b] = unpackLine(building[5][0], plan.unit); if (reliefAt(around, a, b) > 3) buried++; }
  assert.ok(buried < plan.buildings.length * 0.03, `${buried} of ${plan.buildings.length} houses in the hillside`);
  const { indices, positions } = aroundMesh(around);
  assert.ok(indices.length / 3 < 90_000, String(indices.length / 3));
  for (const index of indices) assert.ok(index < positions.length / 3);
});

test("the relief is where the mesh is", () => {
  const around = land("cape-town"), { positions } = aroundMesh(around);
  for (let i = 0; i < positions.length; i += 3 * 97) if (positions[i + 2] > 1 && Math.abs(positions[i]) < 12_000 && Math.abs(positions[i + 1]) < 12_000) assert.ok(Math.abs(reliefAt(around, positions[i], positions[i + 1]) - positions[i + 2]) < 1.5);
});

test("a palm has a stem and fronds within its size", () => {
  const { vertices, indices } = palm();
  for (let i = 0; i < vertices.length; i += 9) { assert.ok(Math.abs(vertices[i]) < 0.75 && Math.abs(vertices[i + 1]) < 0.75); assert.ok(vertices[i + 2] >= 0 && vertices[i + 2] <= 1.02); }
  assert.ok(indices.length / 3 < 200);
});
