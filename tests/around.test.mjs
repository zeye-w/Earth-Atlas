import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { aroundMesh, auroraAt, readAround } from "../src/fireworks/around.ts";
import { buildMesh, gabledRoof } from "../src/fireworks/cityMesh.ts";
import { styleOf } from "../src/fireworks/cityStyle.ts";

const packed = gunzipSync(readFileSync("public/data/cities/reykjavik-around.bin"));
const land = readAround(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength));

test("Esja stands north-east across the bay, and the sea is known", () => {
  const { nodes, step, heights } = land, half = step * (nodes - 1) / 2;
  let top = 0, at = [0, 0];
  heights.forEach((height, i) => { if (height > top) { top = height; at = [i % nodes * step - half, Math.floor(i / nodes) * step - half]; } });
  assert.ok(top / 10 > 850 && top / 10 < 920);
  assert.ok(at[0] > 0 && at[1] > 6_000 && at[1] < 16_000);
  const height = (x, y) => heights[Math.round((y + half) / step) * nodes + Math.round((x + half) / step)];
  assert.equal(height(0, 2_600), -1);
  assert.ok(height(1_500, -1_500) >= 0);
});

test("the mesh leaves the city's own level ground alone", () => {
  for (const stride of [1, 2]) {
    const { positions, normals, st, indices } = aroundMesh(land, stride);
    assert.equal(positions.length, normals.length); assert.equal(positions.length / 3, st.length / 2);
    assert.ok(indices.length / 3 < (stride === 1 ? 130_000 : 35_000), String(indices.length / 3));
    let high = 0;
    for (let i = 0; i < positions.length; i += 3) {
      assert.ok(Number.isFinite(positions[i + 2]));
      high = Math.max(high, positions[i + 2]);
      if (Math.hypot(positions[i], positions[i + 1]) < 3_300) assert.ok(positions[i + 2] < 0);
    }
    assert.ok(high > 800);
    for (const index of indices) assert.ok(index < positions.length / 3);
  }
});

test("northern lights: on clear dark nights only", () => {
  assert.equal(auroraAt(1, -0.5, 1, 0, 0), 1);
  assert.equal(auroraAt(1, -0.04, 1, 0, 0), 0);
  assert.equal(auroraAt(1, -0.5, 1, 1, 0), 0);
  assert.equal(auroraAt(1, 0.5, 0, 0, 0), 0);
  assert.equal(auroraAt(0, -0.5, 1, 0, 0), 0);
});

test("small houses in Reykjavík have pitched roofs, those of other cities as before", () => {
  const iceland = styleOf({ latitude: 64.146, longitude: -21.933 }), paris = styleOf({ latitude: 48.86, longitude: 2.3 }), house = [0, 0, 12, 0, 12, 8, 0, 8], homes = Array.from({ length: 400 }, (_, i) => i);
  const roofs = homes.map((i) => gabledRoof(iceland, house, 7, 1, i)).filter(Boolean);
  assert.ok(roofs.length > 300 && roofs.length < 390);
  for (const { eaves, faces } of roofs) { assert.ok(eaves >= 2.6 && eaves < 7); assert.ok(Math.max(...faces.flat().map(([, , z]) => z)) < 8); }
  assert.ok(homes.every((i) => gabledRoof(paris, house, 7, 1, i) === null));
  assert.ok(homes.every((i) => gabledRoof(iceland, [0, 0, 60, 0, 60, 40, 0, 40], 7, 1, i) === null));
  const plan = JSON.parse(readFileSync("public/data/cities/reykjavik.json", "utf8")), triangles = buildMesh(plan, 3_300).reduce((sum, chunk) => sum + chunk.indices.length / 3, 0);
  assert.ok(triangles < 900_000, String(triangles)); console.log("triangles", triangles);
});
