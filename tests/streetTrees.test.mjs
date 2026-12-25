import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { roadCheck } from "../src/fireworks/cityFurniture.ts";
import { checkPlan, unpackLine } from "../src/fireworks/cityPlan.ts";
import { leafyTree, M, pit, spruce } from "../src/fireworks/streetModels.ts";
import { streetSet, THING } from "../src/fireworks/streetPlaces.ts";

const trees = [11, 18, 25].flatMap((seed) => [["leafy " + seed, leafyTree(seed), 3_000], ["leafy far off " + seed, leafyTree(seed, 84, true), 450]]);
const all = [...trees, ["spruce", spruce(3), 2_500], ["spruce far off", spruce(3, 9), 1_000], ["pit", pit(), 40]];
const corners = ({ vertices }) => Array.from({ length: vertices.length / 9 }, (_, i) => vertices.slice(i * 9, i * 9 + 9));

test("trees and their pits are whole, of their size and light enough", () => {
  for (const [name, shape, most] of all) {
    const list = corners(shape);
    assert.ok(shape.vertices.every(Number.isFinite) && shape.vertices.length % 9 === 0, name);
    assert.ok(shape.indices.length % 3 === 0 && shape.indices.every((i) => Number.isInteger(i) && i >= 0 && i < list.length), name);
    assert.ok(shape.indices.length / 3 < most, `${name} ${shape.indices.length / 3}`);
    for (const [x, y, z, a, b, c] of list) {
      assert.ok(Math.abs(Math.hypot(a, b, c) - 1) < 1e-6, name);
      assert.ok(Math.abs(x) <= 0.7 && Math.abs(y) <= 0.7 && z >= -0.04 && z <= (name === "pit" ? 0.05 : 1.1), `${name} ${x} ${y} ${z}`);
    }
  }
});

test("stems widen into roots that stay within a pit, and their bark closes round them", () => {
  for (const [name, shape] of trees) {
    const bark = corners(shape).filter((corner) => corner[6] === M.BARK), reach = (low, high) => Math.max(...bark.filter(([, , z]) => z >= low && z < high).map(([x, y]) => Math.hypot(x, y)));
    // The widest street tree is 12 m high and 0.82 times as wide; a pit reaches 0.65 m from its middle.
    assert.ok(reach(-0.02, 0.05) * 12 * 0.82 < 0.65 && reach(-0.02, 0.01) > 1.4 * reach(0.07, 0.17), `${name} ${reach(-0.02, 0.05)} ${reach(0.07, 0.17)}`);
    for (const corner of bark) { const up = corner[8] - Math.floor(corner[8]); assert.ok(corner[7] >= 0 && corner[7] <= 1 && corner[8] > 0 && up < 0.99, name); }
    // The stem comes first: each row ends where it began, one round farther.
    const row = bark.findIndex(([, , , , , , , share], i) => i > 0 && share > 0.999);
    assert.ok(Math.hypot(bark[row][0] - bark[0][0], bark[row][1] - bark[0][1]) < 1e-9, name);
    assert.ok(Math.hypot(...[3, 4, 5].map((k) => bark[row][k] - bark[0][k])) < 1e-9, name);
  }
});

test("pits only for trees on the paving along streets", () => {
  const plan = checkPlan(JSON.parse(readFileSync(new URL("../public/data/cities/paris.json", import.meta.url)))), mapped = unpackLine(plan.trees, plan.unit), places = [], reach = 700;
  for (let i = 0; i < mapped.length; i += 2) if (Math.hypot(mapped[i], mapped[i + 1]) < reach) places.push({ x: mapped[i], y: mapped[i + 1] });
  const { pit: pits } = streetSet(plan, reach, places), streets = roadCheck({ ...plan, roads: plan.roads.filter(([kind]) => kind < 5) }, reach), known = new Set(places.map(({ x, y }) => Math.fround(x) + "," + Math.fround(y)));
  assert.ok(pits.length / THING > 50 && pits.length / THING < places.length / 2, `${pits.length / THING} of ${places.length}`);
  for (let i = 0; i < pits.length; i += THING) assert.ok(known.has(pits[i] + "," + pits[i + 1]) && !streets(pits[i], pits[i + 1], 0.85) && streets(pits[i], pits[i + 1], 2.8));
  assert.equal(streetSet(plan, 300).pit.length, 0);
  plan.alpine = true;
  assert.equal(streetSet(plan, reach, places).pit.length, 0);
});
