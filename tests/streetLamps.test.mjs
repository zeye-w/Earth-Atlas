import assert from "node:assert/strict";
import { test } from "node:test";
import { classicLamp, M, modernLamp } from "../src/fireworks/streetModels.ts";

const corners = ({ vertices }) => Array.from({ length: vertices.length / 9 }, (_, i) => vertices.slice(i * 9, i * 9 + 9));
const span = (points, axis) => { const all = points.map((p) => p[axis]); return [Math.min(...all), Math.max(...all)]; };

for (const [name, make] of [["modern", modernLamp], ["classic", classicLamp]]) test(`${name} street lamp: whole, light enough, and where the far one stands`, () => {
  const shape = make(), all = corners(shape), { indices } = shape;
  assert.ok(shape.vertices.every(Number.isFinite) && indices.length % 3 === 0 && indices.every((i) => Number.isInteger(i) && i >= 0 && i < all.length));
  assert.ok(indices.length / 3 < 1_500, String(indices.length / 3));
  for (const [, , , a, b, c] of all) assert.ok(Math.abs(Math.hypot(a, b, c) - 1) < 1e-6);
  const [west, east] = span(all, 0), [back, front] = span(all, 1), [low, high] = span(all, 2);
  assert.ok(west > -0.3 && east < 0.3 && back > -0.3 && front > 2.05 && front < 2.6 && low === 0 && high > 8.5 && high < 9.1, `${west} ${east} ${back} ${front} ${low} ${high}`);
  // The glass is centred where the light of the far one is, whatever the size of its panes.
  const glass = all.filter((p) => p[6] === M.LAMP), middle = [0, 1, 2].map((axis) => { const [a, b] = span(glass, axis); return (a + b) / 2; });
  assert.ok(glass.length && Math.hypot(middle[0], middle[1] - 2.05, middle[2] - 8.36) < 0.1, middle.join(" "));
  // Room for what a feast hangs under the arm.
  assert.ok(!all.some(([, y, z]) => y > 0.7 && y < 1.6 && z < 8.3));
});
