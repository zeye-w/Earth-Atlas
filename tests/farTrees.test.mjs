import assert from "node:assert/strict";
import { test } from "node:test";
import { fir, plainFir, plainTree, plantGroves, tree } from "../src/fireworks/cityStreets.ts";

const corners = ({ vertices }) => Array.from({ length: vertices.length / 9 }, (_, i) => vertices.slice(i * 9, i * 9 + 3));

for (const [name, plain, full] of [["tree", plainTree(), tree()], ["fir", plainFir(), fir()]]) test(`a far ${name} has the outline of a near one with few corners, seen from outside`, () => {
  assert.ok(plain.indices.length <= full.indices.length * 0.27, `${plain.indices.length / 3} of ${full.indices.length / 3}`);
  const at = corners(plain);
  for (let i = 0; i < plain.indices.length; i += 3) {
    const [a, b, c] = plain.indices.slice(i, i + 3), u = at[b].map((v, k) => v - at[a][k]), w = at[c].map((v, k) => v - at[a][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const out = [0, 1, 2].map((k) => plain.vertices[a * 9 + 3 + k] + plain.vertices[b * 9 + 3 + k] + plain.vertices[c * 9 + 3 + k]);
    assert.ok(n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0, `triangle ${i / 3} is seen from inside`);
  }
  // The area seen from the side: about the same.
  const side = (model) => { const list = corners(model); let sum = 0; for (let i = 0; i < model.indices.length; i += 3) { const [a, b, c] = model.indices.slice(i, i + 3).map((k) => list[k]), area = ((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2; if (area > 0) sum += area; } return sum; };
  assert.ok(Math.abs(side(plain) / side(full) - 1) < 0.2, `${side(plain)} ${side(full)}`);
});

test("every tree is in one square, within its circle", () => {
  const trees = new Float32Array(4_000).map((_, i) => i % 4 < 2 ? (Math.sin(i * 12.9) * 43758.5 % 1) * 3_000 : 9), { order, groves } = plantGroves(trees);
  assert.deepEqual([...order].sort((a, b) => a - b), Array.from({ length: 1_000 }, (_, i) => i));
  assert.equal(groves.reduce((sum, { from, count }) => { assert.equal(from, sum); return sum + count; }, 0), 1_000);
  for (const { from, count, x, y, radius } of groves) { assert.ok(radius < 380); for (const i of order.slice(from, from + count)) assert.ok(Math.hypot(trees[i * 4] - x, trees[i * 4 + 1] - y) <= radius); }
});
