import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildMesh, FITTINGS, VERTEX_BYTES } from "../src/fireworks/cityMesh.ts";
import { onRoof, roofFittings } from "../src/fireworks/cityRoofs.ts";

const ring = [-30, -20, 30, -20, 30, 20, -30, 20], yard = [-8, -6, -8, 6, 8, 6, 8, -6], L = [0, 0, 60, 0, 60, 18, 20, 18, 20, 50, 0, 50];
const roof = (rings, more = {}) => ({ rings, top: 40, base: 0, area: 2_000, glass: false, masonry: true, seed: 1, tanks: true, ...more });

test("fittings stay on the roof, out of courtyards, and are the same every time", () => {
  const kinds = new Set();
  for (const rings of [[ring], [ring, yard], [L]]) for (let seed = 0; seed < 60; seed++) {
    const faces = roofFittings(roof(rings, { seed }));
    assert.deepEqual(faces, roofFittings(roof(rings, { seed })));
    for (const { points, kind } of faces) {
      kinds.add(kind);
      for (const [x, y, z] of points) { assert.ok(onRoof(rings, x, y), `${x}, ${y}`); assert.ok(z >= 40); }
    }
  }
  assert.deepEqual([...kinds].sort(), ["metal", "wood"]);
  assert.ok(roofFittings(roof([ring], { glass: true, masonry: false, top: 200 })).some(({ kind }) => kind === "beacon"));
  assert.equal(roofFittings(roof([ring], { area: 30 })).length, 0);
});

const plan = (buildings) => ({ half: 3300, unit: 0.5, water: [], wooded: [], grass: [], roads: [], rails: [], buildings });
const BOX = [-40, -20, 80, 0, 0, 40, -80, 0];
const fitted = (buildings) => buildMesh(plan(buildings), 3000, true).filter(({ reach }) => reach);

test("a roof that carries another stage, and monuments, stay bare", () => {
  assert.equal(fitted([[60, 0, 0, 0, 0, [BOX]]]).length, 1);
  assert.equal(fitted([[60, 0, 3, 0, 0, [BOX]]]).length, 0);
  const top = (chunks) => Math.min(...chunks.flatMap(({ vertices }) => { const data = new DataView(vertices); return Array.from({ length: vertices.byteLength / VERTEX_BYTES }, (_, i) => data.getUint16(i * VERTEX_BYTES + 4, true) / 10); }));
  assert.equal(top(fitted([[60, 0, 0, 0, 0, [BOX]], [160, 61, 0, 0, 0, [BOX]]])), 80);
});

for (const id of ["beijing", "shanghai", "washington", "london", "paris", "tokyo", "new-york"]) test(id + ": roof fittings come apart from the buildings, within budget", () => {
  const city = JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url), "utf8"));
  const plain = buildMesh(city, 3000), since = performance.now(), all = buildMesh(city, 3000, true), took = performance.now() - since, extra = all.filter(({ reach }) => reach);
  assert.deepEqual(all.filter(({ reach }) => !reach).map(({ indices }) => indices.length), plain.map(({ indices }) => indices.length));
  const bytes = extra.reduce((sum, { vertices, indices }) => sum + vertices.byteLength + indices.byteLength, 0);
  console.log(`${id}: ${extra.length} squares, ${(bytes / 1e6).toFixed(1)} MB, ${Math.round(took)} ms`);
  assert.ok(bytes > 5e5 && bytes < 25e6, String(bytes));
  for (const { vertices } of extra) assert.ok(new DataView(vertices).getInt8(11) >= FITTINGS);
});
