import test from "node:test";
import assert from "node:assert/strict";
import { emptyPlan } from "../src/fireworks/cityPlan.ts";
import { buildNet, Traffic } from "../src/fireworks/cityTraffic.ts";
import { walkGrid } from "../src/fireworks/walkGrid.ts";
import { deckBlocks, decksOver, raisedRoads, viaductFaces } from "../src/fireworks/viaducts.ts";

/** A main road from west to east: on the ground, up over a street, down again. */
const up = [0, 2, 4, 6.4, 6.4, 6.4, 6.4, 4, 2, 0], flat = { ...emptyPlan(), unit: 1, half: 600, ground: undefined, longitude: 116, latitude: 40 };
const plan = () => ({ ...flat, roads: [[0, 0, [-400, 0, 220, 0]], [0, 0, [180, 0, 220, 0]], [2, 0, [0, -300, 0, 600]]], raised: [[0, 0, [-180, 0, ...Array.from({ length: 9 }, () => [40, 0]).flat()], up]] });
const inner = ([a, b, c]) => { const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };

test("a viaduct has a deck that faces up, sides that face out, and piers off the street below", () => {
  const p = plan(), faces = viaductFaces(p, (x) => Math.abs(x) > 12);
  const decks = faces.filter(({ surface }) => surface === "asphalt");
  assert.equal(decks.length, 9);
  for (const { points } of decks) assert.ok(inner(points)[2] > 0);
  assert.ok(faces.every(({ points }) => points.every(([, , z]) => z >= 0 && z < 17)));
  const feet = faces.filter(({ points, surface }) => surface === "granite" && points[0][2] === 0 && points[1][2] === 0 && Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]) < 1);
  assert.ok(feet.length > 16);
  assert.ok(feet.every(({ points }) => Math.abs(points[0][0]) > 11));
  // The southern parapet looks south from outside.
  const south = faces.find(({ points, surface }) => surface === "granite" && points.every(([, y]) => y < -raisedRoads(p)[0].width / 2 - 0.3));
  assert.ok(inner(south.points)[1] < 0);
});
test("cars climb it and stay level with it; those below do not", () => {
  const net = buildNet(plan(), 500, true), traffic = new Traffic(net, 30);
  assert.equal(buildNet(plan(), 500).heights, undefined);
  assert.equal(net.heights.length * 2, net.points.length);
  let highest = 0, over = decksOver(raisedRoads(plan()));
  for (let k = 0; k < 1500; k++) {
    traffic.advance(0.05);
    for (let car = 0; car < traffic.count; car++) {
      const [x, y] = [traffic.places[car * 4], traffic.places[car * 4 + 1]], z = traffic.lifts[car * 2], street = Math.abs(traffic.places[car * 4 + 2]) < 0.2 && Math.abs(y) > 0;
      highest = Math.max(highest, z);
      if (street && Math.abs(y) < 6) assert.ok(z < 0.5);
      if (!street && Math.abs(x) < 50 && z > 2) assert.ok(Math.abs(over(x, y, 3)[0].z - z) < 0.8, `${x} ${z}`);
    }
  }
  assert.ok(highest > 6);
});
test("one walks under it where there is room, not through its banks; it casts a shadow", () => {
  const p = plan(), { bits, half, cell } = walkGrid(p, 300, 1), side = Math.ceil(2 * half / cell);
  const blocked = (x, y) => { const i = Math.floor((y + half) / cell) * side + Math.floor((x + half) / cell); return (bits[i >> 3] >> (i & 7)) & 1; };
  assert.equal(blocked(30, 0), 0);
  assert.equal(blocked(-150, 0), 1);
  const blocks = deckBlocks(p);
  assert.equal(blocks.length, 9);
  assert.ok(blocks[4][1] > 4 && blocks[0][1] === 0);
});
