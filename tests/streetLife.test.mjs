import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { REGIONS } from "../src/cityViews.ts";
import { checkAvatars } from "../src/fireworks/avatars.ts";
import { roadCheck } from "../src/fireworks/cityFurniture.ts";
import { checkPlan } from "../src/fireworks/cityPlan.ts";
import { buildNet, Traffic } from "../src/fireworks/cityTraffic.ts";
import { blockedLookup } from "../src/fireworks/cityWalk.ts";
import { carriageways, PassersBy } from "../src/fireworks/passersBy.ts";
import * as models from "../src/fireworks/streetModels.ts";
import { facadeHash, hung, streetSet, THING, THINGS, unhung, windowsOf } from "../src/fireworks/streetPlaces.ts";
import { walkGrid } from "../src/fireworks/walkGrid.ts";

const load = (id) => { const plan = checkPlan(JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url)))); if (id === "zermatt") plan.alpine = true; return plan; };

test("street models are whole, of their size, and light enough", () => {
  for (const [name, shape, wide, long, high] of [["umbrella", models.umbrella(), 1.2, 1.2, 1], ["saloon", models.saloon(), 2.25, 4.7, 1.5], ["suv", models.suv(), 2.3, 4.7, 1.72], ["van", models.van(), 2.4, 5.5, 2.4], ["bus", models.bus(), 2.9, 11.2, 3.3], ["saloon far off", models.saloon(false), 2.25, 4.7, 1.5], ["suv far off", models.suv(false), 2.3, 4.7, 1.72], ["van far off", models.van(false), 2.4, 5.5, 2.4], ["cornice", models.cornice(), 1.01, 0.8, 0.8], ["balcony", models.balcony(), 1.05, 0.8, 1.45], ["unit", models.unit(), 1, 0.6, 1.4], ["tree", models.leafyTree(1), 1.3, 1.3, 1.15], ["spruce", models.spruce(1), 1.4, 1.4, 1.05],
    ...["bench", "bin", "bollard", "kerb", "awning", "cafe", "bicycles", "planter"].map((thing) => [thing, models[thing](), 2, 3, 3.4])]) {
    const { vertices, indices } = shape, at = (axis) => Array.from({ length: vertices.length / 9 }, (_, i) => vertices[i * 9 + axis]), span = (axis) => { const all = at(axis); return all.reduce((a, b) => Math.max(a, b)) - all.reduce((a, b) => Math.min(a, b)); };
    assert.ok(vertices.every(Number.isFinite) && indices.every((i) => i < vertices.length / 9) && indices.length % 3 === 0, name);
    assert.ok(span(0) <= wide && span(1) <= long && span(2) <= high && indices.length / 3 < (["saloon", "suv", "van"].includes(name) ? 7_000 : 3_000), `${name} ${span(0)} ${span(1)} ${span(2)} ${indices.length / 3}`);
  }
});

for (const { model: { id } } of REGIONS) test(`pavements of ${id}: nothing stands on the road or in a house`, () => {
  const plan = load(id), set = streetSet(plan, 1_200), onRoad = roadCheck(plan, 1_300), { bits, half, cell } = walkGrid(plan), blocked = blockedLookup(bits, half, cell);
  for (const thing of THINGS) {
    const list = set[thing];
    assert.ok(list.length % THING === 0 && list.every(Number.isFinite), thing);
    if (plan.alpine && ["parked", "kerb", "awning"].includes(thing)) assert.equal(list.length, 0);
    if (["bin", "bench", "bollard"].includes(thing)) for (let i = 0; i < list.length; i += THING * 7) assert.ok(!onRoad(list[i], list[i + 1], 0), `${thing} on the road`);
  }
  let inside = 0;
  for (let i = 0; i < set.bin.length; i += THING) if (blocked(set.bin[i], set.bin[i + 1])) inside++;
  assert.ok(inside <= set.bin.length / THING * 0.03, String(inside));
});

// Beijing's broad roads lie side by side; half of its people once walked on them.
for (const [id, east, north, over] of [["paris", 900, -300, 0], ["beijing", 300, 300, 0.02], ["tokyo", 500, 300, 0.02]]) test(`passers-by of ${id} keep to the pavements, cross in one go and are not run over`, () => {
  const plan = load(id), net = buildNet(plan, 1_500), { bits, half, cell } = walkGrid(plan), blocked = blockedLookup(bits, half, cell), onRoad = carriageways(net);
  const people = new PassersBy(net, 80, blocked, east, north), traffic = new Traffic(net, 2_400);
  traffic.crowd = people; people.cars = traffic;
  let stray = 0, crossing = 0, houses = 0, seen = 0, hit = 0, fastest = 0;
  for (let step = 0; step < 700; step++) {
    const before = people.places.slice(), y0 = north + step * 0.05;
    traffic.walker = { east, north: y0 };
    people.advance(1 / 15, east, y0); traffic.advance(1 / 15);
    for (let i = 0; i < people.count; i++) {
      const [x, y, sin, cos] = people.places.subarray(i * 4, i * 4 + 4);
      assert.ok([x, y, sin, cos].every(Number.isFinite) && Math.abs(Math.hypot(sin, cos) - 1) < 1e-3);
      const moved = Math.hypot(x - before[i * 4], y - before[i * 4 + 1]);
      if (moved < 5 && Math.hypot(x - east, y - y0) < 200) fastest = Math.max(fastest, moved * 15);
      if (step % 15 || Math.hypot(x - east, y - y0) > 140) continue;
      seen++; if (blocked(x, y)) houses++;
      if (onRoad(x, y, -0.4)) { if (people.crossing[i]) crossing++; else stray++; }
      for (const car of traffic.near) { const c = car * 4, dx = x - traffic.places[c], dy = y - traffic.places[c + 1], a = traffic.places[c + 2], b = traffic.places[c + 3]; if (Math.abs(dx * a + dy * b) < traffic.bodies[c + 1] / 2 && Math.abs(dx * b - dy * a) < traffic.bodies[c] / 2) hit++; }
    }
  }
  const told = JSON.stringify({ seen, stray, crossing, houses, hit, fastest });
  // Fewer than asked for, where they would stand too close.
  assert.ok(seen > 1_000 && stray <= seen * 0.003 && crossing > seen * over && crossing < seen * 0.15 && houses < seen * 0.03 && hit <= seen * 0.002, told);
  assert.ok(fastest < 3.5, told);
});

test("a car stops for somebody on foot, and goes on afterwards", () => {
  const plan = { unit: 1, roads: [[3, 2, [0, -500, 0, 1000]]], ground: undefined };
  const traffic = new Traffic(buildNet(plan, 600), 1), at = () => traffic.places[1], [x, y, , cos] = traffic.places;
  traffic.walker = { east: x, north: y + cos * 25 };
  for (let i = 0; i < 200; i++) traffic.advance(0.05);
  const gap = (traffic.walker.north - at()) * cos;
  assert.ok(gap > 2.5 && gap < 9, String(gap));
  traffic.walker = null;
  for (let i = 0; i < 40; i++) traffic.advance(0.05);
  assert.ok((at() - y) * cos > 25);
});

test("the people's data is whole, and small enough to fetch", () => {
  const at = (name) => new URL("../public/data/people/" + name, import.meta.url), bin = readFileSync(at("people.bin")), list = checkAvatars(JSON.parse(readFileSync(at("people.json"))), bin.length);
  assert.ok(list.people.length === 20 && bin.length < 2e6);
  let pictures = 0;
  for (const { name, vertices: [from, count], near, far, stride, hand } of list.people) {
    pictures += readFileSync(at(name + ".webp")).length;
    for (const [start, size] of [near, far]) for (let i = 0; i < size; i++) assert.ok(bin.readUInt16LE(start + i * 2) < count);
    for (let i = 0; i < count; i += 17) { const o = from + i * 24, weights = [0, 1, 2, 3].map((k) => bin[o + 20 + k]); assert.equal(weights.reduce((a, b) => a + b), 255); assert.ok([0, 1, 2, 3].every((k) => bin[o + 16 + k] < list.bones)); }
    assert.ok(near[1] / 3 <= 3_500 && far[1] / 3 <= 800 && stride > 1 && stride < 1.7 && hand[2] > 1.2 && hand[2] < 1.6, name);
  }
  assert.ok(pictures < 2.4e6 && readFileSync(at("LICENSE.txt"), "utf8").includes("MIT License"));
});

test("what hangs on a wall fits its windows", () => {
  for (const [z, tint] of [[4.2, 5], [57.35, 26]]) assert.deepEqual(unhung(Math.fround(hung(z, tint))), [z, tint]);
  for (let i = 0; i < 500; i++) {
    const value = facadeHash(i * 131, 7), windows = windowsOf(1 + i * 0.1, 5 + i % 40, i, i % 2 === 0);
    assert.ok(value >= 0 && value < 1);
    if (windows) { assert.ok(Math.abs(windows.bays * windows.wide - (1 + i * 0.1)) < 1e-6); assert.ok(windows.high > 2 && windows.high < 5.1, String(windows.high)); assert.ok(windows.foot + windows.storeys * windows.high < 5 + i % 40); }
  }
  const { cornice, balcony, unit } = streetSet(load("paris"), 900);
  assert.ok(cornice.length > 1_000 && balcony.length > cornice.length && !unit.length);
});

test("every shop has its picture's place and a sign in each language", async () => {
  const source = readFileSync(new URL("../src/fireworks/cityShops.ts", import.meta.url), "utf8"), script = readFileSync(new URL("../scripts/shops/build.py", import.meta.url), "utf8");
  const listed = (text) => [...text.matchAll(/"([^"]+)"/g)].map(([, word]) => word), trades = listed(/TRADES = \[(.*?)\]/.exec(source)[1]);
  assert.deepEqual(trades, listed(/^SHOPS = \[(.*?)\]/m.exec(script)[1]));
  const tongues = [...source.matchAll(/^  (fr|en|de|ja|zh): \[(.*?)\],$/gm)];
  assert.equal(tongues.length, 5);
  for (const [, tongue, words] of tongues) assert.equal(listed(words).length, trades.length, tongue);
  const { columns, rows, wide, room, window } = Function("return (" + /SHOP_SHEET = (\{.*?\})/.exec(source)[1] + ")")();
  assert.equal(columns * rows, trades.length);
  // The picture's own size, from its header (extended WebP).
  const file = readFileSync(new URL("../public/data/shops/shops.webp", import.meta.url));
  assert.equal(file.toString("latin1", 12, 16), "VP8X"); assert.deepEqual([file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1], [columns * wide, rows * (room + window)]);
  assert.ok(file.length < 1.2e6);
});
