import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildMesh, gabledRoof, landmarkBlocks, PLAIN, MASONRY, tintOf } from "../src/fireworks/cityMesh.ts";
import { styleOf } from "../src/fireworks/cityStyle.ts";
import { landmarksOf, outpostOf } from "../src/fireworks/landmarks/index.ts";

const plan = JSON.parse(readFileSync("public/data/cities/manchester.json", "utf8")), style = styleOf(plan);

test("Manchester: the towers and halls replace their mapped blocks, Old Trafford stands at the edge", () => {
  const names = landmarksOf(plan).map(({ name }) => name);
  for (const name of ["Manchester Town Hall", "Beetham Tower", "Deansgate Square South Tower", "Old Trafford"]) assert.ok(names.includes(name), name);
  const gone = landmarkBlocks(plan), tall = plan.buildings.filter(([top], i) => top * plan.unit > 195 && !gone.has(i));
  assert.equal(tall.length, 0); assert.ok(gone.size > 20 && gone.size < 60, String(gone.size));
  const [x, y] = outpostOf(plan, 3_150);
  assert.ok(Math.hypot(x + 2_809, y + 1_551) < 1);
  assert.ok(plan.buildings.filter(([, , , , , [ring]]) => Math.hypot(ring[0] * plan.unit - x, ring[1] * plan.unit - y) < 480).length > 60);
});

test("Manchester: the ridge of a terrace runs along the row", () => {
  // Five metres wide, nine deep: the gables are on the long sides, which the neighbours share.
  const house = [0, 0, 5, 0, 5, 9, 0, 9], roof = Array.from({ length: 20 }, (_, i) => gabledRoof(style, house, 8, 1, i)).find(Boolean);
  const [first] = roof.faces, ridge = first.filter(([, , z]) => z === 8);
  assert.equal(roof.faces.length, 4); assert.equal(ridge.length, 2); assert.ok(ridge.every(([, y]) => y === 4.5));
  assert.ok(roof.eaves > 4.6 && roof.eaves < 8);
  for (const face of roof.faces.slice(0, 2)) { const [a, b, c] = face; assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0, "faces up"); }
});

test("Manchester: within the budget of the other cities; many tall flats are of glass", () => {
  const triangles = buildMesh(plan, 3_300).reduce((sum, chunk) => sum + chunk.indices.length / 3, 0);
  assert.ok(triangles < 1_000_000, String(triangles)); console.log("triangles", triangles);
  const glass = Array.from({ length: 200 }, (_, i) => tintOf(1, 90, i, style.walls, true)).filter((tint) => tint < MASONRY).length;
  assert.ok(glass > 80 && glass < 160); assert.ok(PLAIN > MASONRY);
});
