import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "fflate";
import { decodeLunarTile, lunarTileBounds, lunarTileMesh, LUNAR_RADIUS, shouldRefineLunarTile, TERRAIN_SEGMENTS } from "../src/lunarTerrainMesh.ts";

const decode = (tile) => decodeLunarTile(gunzipSync(readFileSync(new URL(`../public/planets/lola/${tile.level}/${tile.x}-${tile.y}.bin.gz`, import.meta.url))), TERRAIN_SEGMENTS[tile.level]);
const magnitude = (a, offset) => Math.hypot(a[offset], a[offset + 1], a[offset + 2]);

test("LOLA manifest records the signed global source raster and actual elevation range", () => {
  const m = JSON.parse(readFileSync(new URL("../public/planets/lola/manifest.json", import.meta.url), "utf8"));
  assert.equal(m.product, "NASA LRO LOLA LDEM_64 V3.1");
  assert.deepEqual(m.sourceGrid, [23040, 11520]);
  assert.deepEqual(m.segments, TERRAIN_SEGMENTS);
  assert.ok(m.minimumMeters < -8000 && m.maximumMeters > 10000);
});

test("terrain displaces real vertices by signed metres, retains lunar map UVs, and computes slope normals", () => {
  const tile = { level: 0, x: 1, y: 0 };
  const heights = decode(tile), mesh = lunarTileMesh(tile, heights);
  const seg = TERRAIN_SEGMENTS[0], side = seg + 1;
  let minimum = Infinity, maximum = -Infinity, angled = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = y * side + x, height = heights[(y + 1) * (seg + 3) + x + 1];
    const radius = magnitude(mesh.positions, i * 3);
    assert.ok(Math.abs(radius - LUNAR_RADIUS - height) < 1e-5);
    minimum = Math.min(minimum, height); maximum = Math.max(maximum, height);
    assert.ok(Math.abs(magnitude(mesh.normals, i * 3) - 1) < 1e-5);
    const dot = (mesh.positions[i * 3] * mesh.normals[i * 3] + mesh.positions[i * 3 + 1] * mesh.normals[i * 3 + 1] + mesh.positions[i * 3 + 2] * mesh.normals[i * 3 + 2]) / radius;
    assert.ok(dot > 0.5);
    if (dot < 0.99999) angled++;
  }
  assert.ok(maximum - minimum > 3000 && angled > 50);
  assert.deepEqual([...mesh.st.subarray(0, 2)], [0.25, 1]);
  assert.ok(mesh.indices.every((v) => v < mesh.positions.length / 3));
});

test("neighboring LOLA tiles, including the antimeridian, share exact boundary heights", () => {
  for (const level of [0, 5]) {
    const count = 4 * 2 ** level, seg = TERRAIN_SEGMENTS[level], stride = seg + 3;
    const a = decode({ level, x: count - 1, y: 1 });
    const b = decode({ level, x: 0, y: 1 });
    for (let y = 0; y <= seg; y++) assert.equal(a[(y + 1) * stride + seg + 1], b[(y + 1) * stride + 1]);
    const c = decode({ level, x: 1, y: 0 });
    const d = decode({ level, x: 1, y: 1 });
    for (let x = 0; x <= seg; x++) assert.equal(c[(seg + 1) * stride + x + 1], d[stride + x + 1]);
  }
});

test("zoom refines visible near-side tiles but not the far side or the finest level", () => {
  const front = { level: 0, x: 2, y: 0 }, back = { level: 0, x: 0, y: 1 };
  const bounds = lunarTileBounds(front), lon = bounds.west + bounds.span / 2, lat = bounds.north - bounds.span / 2;
  const cameraAt = (d) => [d * Math.cos(lat) * Math.cos(lon), d * Math.cos(lat) * Math.sin(lon), d * Math.sin(lat)];
  assert.equal(shouldRefineLunarTile(front, cameraAt(20 * LUNAR_RADIUS), 600), false);
  assert.equal(shouldRefineLunarTile(front, cameraAt(LUNAR_RADIUS + 20_000), 600), true);
  assert.equal(shouldRefineLunarTile(back, cameraAt(LUNAR_RADIUS + 20_000), 600), false);
  assert.equal(shouldRefineLunarTile({ level: 5, x: 64, y: 16 }, cameraAt(LUNAR_RADIUS + 20_000), 600), false);
});
