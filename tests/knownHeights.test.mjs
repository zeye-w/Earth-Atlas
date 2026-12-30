import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { emptyPlan } from "../src/fireworks/cityPlan.ts";
import { KNOWN_HEIGHTS, withKnownHeights } from "../src/knownHeights.ts";

const block = (x, y, size, top) => [top, 0, 0, 0, 0, [[x - size / 2, y - size / 2, size, 0, 0, size, -size, 0]]];
const at = (plan, [, lon, lat]) => [(lon - plan.longitude) * 111_320 * Math.cos(lat * Math.PI / 180), (lat - plan.latitude) * 111_100];

test("a tower mapped without its height gets the known one; huts, neighbours and mapped heights stay", () => {
  const place = KNOWN_HEIGHTS[0], plan = { ...emptyPlan(), half: 600, unit: 1, buildings: [block(3, -2, 60, 8), block(0, 0, 10, 4), block(90, 0, 60, 8), block(0, 4, 50, 200)] };
  withKnownHeights(plan, place[1], place[2]);
  assert.deepEqual(plan.buildings.slice(0, 1).concat(plan.buildings.slice(1, 2)).map((b) => b[0]), [place[3], 4]);
  assert.equal(plan.buildings[3][0], 200);
  const far = { ...emptyPlan(), half: 600, unit: 1, buildings: [block(0, 0, 60, 8)] };
  withKnownHeights(far, 10, 50);
  assert.equal(far.buildings[0][0], 8);
});
test("every tower of the list stands on an outline of its city's plan", () => {
  const plans = readdirSync("public/data/cities").filter((name) => name.endsWith(".json")).map((name) => JSON.parse(readFileSync("public/data/cities/" + name, "utf8")));
  for (const tower of KNOWN_HEIGHTS) {
    const plan = plans.find((p) => at(p, tower).every((v) => Math.abs(v) < p.half));
    assert.ok(plan, tower[0]);
    withKnownHeights(plan, plan.longitude, plan.latitude);
    const [x, y] = at(plan, tower);
    assert.ok(plan.buildings.some((b) => {
      let px = 0, py = 0, west = Infinity, east = -Infinity, south = Infinity, north = -Infinity; const ring = b[5][0];
      for (let i = 0; i < ring.length; i += 2) { px += ring[i] * plan.unit; py += ring[i + 1] * plan.unit; west = Math.min(west, px); east = Math.max(east, px); south = Math.min(south, py); north = Math.max(north, py); }
      return Math.abs(b[0] * plan.unit - tower[3]) < 1 && Math.hypot((west + east) / 2 - x, (south + north) / 2 - y) < 15;
    }), tower[0]);
  }
});
