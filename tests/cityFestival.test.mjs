import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { REGIONS } from "../src/cityViews.ts";
import { arrange, dress } from "../src/fireworks/cityFestive.ts";
import { BAUBLE, BOUGH, BULB, greatTree } from "../src/fireworks/greatTree.ts";
import { boxAround, festiveTowers } from "../src/fireworks/festiveTowers.ts";
import { festivalAt, festivePlaces, sleighAt, treeSize, wishedSpot } from "../src/fireworks/cityFestival.ts";
import { lampPlaces } from "../src/fireworks/cityFurniture.ts";
import { checkPlan } from "../src/fireworks/cityPlan.ts";
import { villageRoads } from "../src/fireworks/mountains.ts";
import { groundAt, readTerrain } from "../src/fireworks/terrain.ts";

const most = (numbers) => numbers.reduce((a, b) => Math.max(a, b), -Infinity);
const at = (day, city = "paris", longitude = 2.3) => festivalAt(Date.parse(day + "T04:00:00Z"), city, longitude);

test("Christmas lasts from the first of December to Epiphany, by local date", () => {
  assert.deepEqual(["2026-11-30", "2026-12-01", "2026-12-24", "2027-01-06", "2027-01-07"].map((day) => at(day)), [null, "christmas", "christmas", "christmas", null]);
  // Still November in New York.
  assert.equal(festivalAt(Date.parse("2026-12-01T02:00:00Z"), "new-york", -74), null);
  assert.equal(sleighAt(Date.parse("2026-12-24T12:00:00Z"), 0), true);
  assert.equal(sleighAt(Date.parse("2026-12-26T12:00:00Z"), 0), false);
});

test("the lunar New Year is kept in Beijing and Shanghai until the Lantern Festival", () => {
  const days = ["2027-01-29", "2027-01-30", "2027-02-06", "2027-02-20", "2027-02-21"];
  assert.deepEqual(days.map((day) => at(day, "beijing", 116)), [null, "lunar", "lunar", "lunar", null]);
  assert.equal(at("2027-02-06"), null);
});

for (const { model: { id, lat, lon } } of REGIONS) test(`decorations of ${id} have room and stand on the ground`, () => {
  const plan = checkPlan(JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url))));
  let terrain = null;
  if (id === "zermatt") {
    const raw = gunzipSync(readFileSync(new URL("../public/data/cities/zermatt-terrain.bin", import.meta.url)));
    ({ terrain } = readTerrain(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
    plan.alpine = true; plan.roads = villageRoads(plan);
  }
  const places = festivePlaces(plan, wishedSpot({ lat, lon }, id), terrain), { spot, strings, across, stalls } = places;
  assert.ok(spot.clear >= 15 && Math.hypot(spot.x, spot.y) < (id === "cape-town" ? 1_300 : 1_000), JSON.stringify(spot));
  assert.ok(across > 50 && strings.length / 6 > across + 14 && strings.length / 6 <= 560 + 21 + 2_400);
  assert.ok(stalls.length / 3 >= 6);
  for (let i = 0; i < strings.length; i += 6) {
    const [x, y, , long, high, sag] = strings.subarray(i, i + 6);
    assert.ok([x, y, long, high, sag].every(Number.isFinite) && long > 0 && long < 90);
    if (!terrain) assert.ok(high - sag > 3 && high < 9);
  }
  if (terrain) assert.ok(Math.abs(groundAt(terrain, spot.x + 10, spot.y) - groundAt(terrain, spot.x - 10, spot.y)) < 4);
  // The tree keeps off the stalls, and these off houses and roads.
  const { ring, wide, high } = treeSize(spot.clear);
  assert.ok(wide + 2 < ring && ring <= Math.max(11, spot.clear) && high > 22 && high < 60, JSON.stringify({ ring, wide, high }));
  const lamps = lampPlaces(plan, 3_500, 1_600);
  for (const feast of ["christmas", "lunar"]) for (const { model, rows } of arrange(feast, places, lamps)) {
    assert.ok(model.vertices.every(Number.isFinite) && most(model.indices) < model.vertices.length / 9);
    assert.ok(rows.every((row) => row.length >= 8 && row.every(Number.isFinite)));
  }
});

test("loud decorations: pictures on tall walls, presents and hats on plain roofs, within bounds", () => {
  for (const id of ["shanghai", "new-york", "paris"]) {
    const plan = checkPlan(JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url)))), towers = festiveTowers(plan, { x: 0, y: 0 });
    const { screens, presents, hats, figures } = towers;
    assert.ok(screens.length / 7 > 10 && screens.length / 7 < 900 && presents.length / 6 > 30 && presents.length / 6 <= 70 && hats.length / 5 <= 34 && figures.length / 5 <= 16, id);
    for (let i = 0; i < screens.length; i += 7) { const [, , , wide, high, low, seed] = screens.subarray(i, i + 7); assert.ok(wide > 12 && high > 24 && low >= 6 && seed >= 0 && seed < 1); }
    for (const feast of ["christmas", "lunar"]) for (const { model, rows } of dress(feast, towers)) {
      assert.ok(model.vertices.every(Number.isFinite) && most(model.indices) < model.vertices.length / 9 && model.indices.includes(0));
      assert.ok(rows.every((row) => row.every(Number.isFinite)));
    }
  }
  const box = boxAround([0, 0, 30, 0, 30, 10, 0, 10]);
  assert.deepEqual([box.x, box.y, box.long, box.wide, box.fill], [15, 5, 30, 10, 1]);
});

test("the great tree keeps to its size, small and large, and is not too heavy", () => {
  for (const clear of [15, 21, 40]) {
    const { wide, high } = treeSize(clear), { vertices, indices } = greatTree({ vertices: [], indices: [] }, high, wide), parts = new Map();
    let out = 0, top = 0, low = 0;
    for (let i = 0; i < vertices.length; i += 9) {
      out = Math.max(out, Math.hypot(vertices[i], vertices[i + 1])); top = Math.max(top, vertices[i + 2]); low = Math.min(low, vertices[i + 2]);
      parts.set(vertices[i + 6], (parts.get(vertices[i + 6]) ?? 0) + 1);
    }
    assert.ok(vertices.every(Number.isFinite) && out < wide * 1.2 + 0.7 && top > high && top < high * 1.1 && low >= 0, `${out} ${top} ${low}`);
    for (const part of [BOUGH, BAUBLE, BULB]) assert.ok(parts.get(part) > 500);
    assert.ok(indices.length / 3 < 90_000 && most(indices) < vertices.length / 9);
  }
});
