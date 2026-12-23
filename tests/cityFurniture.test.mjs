import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { boatPlaces, lampPlaces } from "../src/fireworks/cityFurniture.ts";
import { besideLine, drivesOnLeft, findJunctions, roadWidth } from "../src/fireworks/cityPlan.ts";

const plan = (parts) => ({ half: 1000, unit: 0.5, water: [], wooded: [], grass: [], roads: [], rails: [], buildings: [], ...parts });
const city = (id) => JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url), "utf8"));
/** A main street west to east and a smaller one north, meeting in the middle. */
const TEE = [[2, 0, [-400, 0, 400, 0]], [2, 0, [0, 0, 400, 0]], [3, 0, [0, 0, 0, 400]]];

test("a junction gets a crossing on every arm, clear of the other streets; short arms and small lanes get none", () => {
  const { junctions, crossings } = findJunctions(plan({ roads: TEE }));
  assert.equal(junctions.length, 1); assert.equal(crossings.length, 3);
  for (const { x, y, dx, dy } of crossings) {
    assert.ok(Math.abs(x * dy - y * dx) < 1e-6 && x * dx + y * dy > 0, "on the street, facing outward");
    if (Math.abs(dy) > 0.9) assert.ok(y - 1.5 >= roadWidth(2, 0) / 2 + 2); else assert.ok(Math.abs(x) - 1.5 >= roadWidth(3, 0) / 2 + 2);
  }
  assert.equal(findJunctions(plan({ roads: [TEE[0], TEE[1], [3, 0, [0, 0, 0, 24]]] })).crossings.length, 2);
  assert.equal(findJunctions(plan({ roads: TEE.map(([, lanes, line]) => [4, lanes, line]) })).junctions.length, 0);
  assert.equal(findJunctions(plan({ roads: TEE, ground: "#fff" })).crossings.length, 0);
  // The street mapped in pieces is still one street.
  assert.equal(findJunctions(plan({ roads: [TEE[0], [2, 0, [0, 0, 10, 0]], [2, 0, [10, 0, 390, 0]], TEE[2]] })).crossings.length, 3);
});

test("a line beside another keeps its distance, also round a bend", () => {
  assert.deepEqual(besideLine([0, 0, 0, 10], 2), [2, 0, 2, 10]);
  const [, , x, y] = besideLine([0, 0, 0, 10, 10, 10], 2);
  assert.ok(Math.abs(x - 2) < 1e-9 && Math.abs(y - 8) < 1e-9);
  assert.deepEqual(["london", "tokyo", "paris", "shanghai", "new-york"].map((id) => drivesOnLeft(city(id))), [true, true, false, false, false]);
});

test("lamps stand beside the street with the arm over it, not in buildings or water", () => {
  const lamps = lampPlaces(plan({ roads: [TEE[0]] }), 1000, 900), aside = roadWidth(2, 0) / 2 + 0.8;
  assert.equal(lamps.length % 3, 0); assert.ok(lamps.length / 3 >= 5);
  const sides = new Set();
  for (let i = 0; i < lamps.length; i += 3) {
    assert.ok(Math.abs(Math.abs(lamps[i + 1]) - aside) < 1e-3);
    assert.ok(Math.abs(lamps[i + 1] + Math.cos(lamps[i + 2]) * aside) < 1e-3, "the arm points back to the street");
    sides.add(Math.sign(lamps[i + 1]));
  }
  assert.equal(sides.size, 2);
  const block = [-600, 4, 1200, 0, 0, 100, -1200, 0];
  for (const parts of [{ water: [[block]] }, { buildings: [[40, 0, 1, 0, 0, [block]]] }]) {
    const left = lampPlaces(plan({ roads: [TEE[0]], ...parts }), 1000, 900);
    assert.ok(left.length > 0 && left.length < lamps.length);
    for (let i = 1; i < left.length; i += 3) assert.ok(left[i] < 0);
  }
});

test("boats lie on open water along the river, apart from each other", () => {
  const river = [[-1800, -100, 3600, 0, 0, 200, -3600, 0]], boats = boatPlaces(plan({ water: [river] }), 20, 900);
  assert.ok(boats.length >= 4 * 4);
  for (let i = 0; i < boats.length; i += 4) {
    assert.ok(Math.abs(boats[i + 1]) <= 25 + 6 && Math.abs(Math.sin(boats[i + 2])) > 0.98 && boats[i + 3] >= 12 && boats[i + 3] <= 45);
    for (let j = 0; j < i; j += 4) assert.ok(Math.hypot(boats[i] - boats[j], boats[i + 1] - boats[j + 1]) >= 119.9);
  }
  assert.equal(boatPlaces(plan({ water: [[[-20, -20, 40, 0, 0, 40, -40, 0]]] }), 20, 900).length, 0);
});

test("real cities have both, quickly", () => {
  for (const id of ["shanghai", "tokyo"]) {
    const real = city(id), lamps = lampPlaces(real, 3500, 1600), { crossings } = findJunctions(real);
    assert.ok(lamps.length / 3 > 500 && lamps.length / 3 <= 3500); assert.ok(crossings.length > 200 && crossings.length < 12_000);
  }
  assert.ok(boatPlaces(city("shanghai"), 40, 3000).length / 4 > 5);
});
