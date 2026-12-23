import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { landmarkBlocks } from "../src/fireworks/cityMesh.ts";
import { LANDMARKS, landmarksOf, placed } from "../src/fireworks/landmarks/index.ts";
import { MATERIALS, Shape } from "../src/fireworks/landmarks/shape.ts";

const normal = (points) => {
  let n = [0, 0, 0];
  points.forEach((a, i) => { const b = points[(i + 1) % points.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; });
  return n;
};
const volume = (faces) => faces.reduce((sum, { points: [a, ...rest] }) => { for (let i = 0; i + 1 < rest.length; i++) { const [b, c] = [rest[i], rest[i + 1]]; sum += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return sum; }, 0);
const near = (a, b, e) => assert.ok(Math.abs(a - b) < e, `${a} ~ ${b}`);

test("the modelling blocks close and face outward", () => {
  near(volume(new Shape().box(10, 20, 0, 5, "marble").faces), 1000, 1e-6);
  near(volume(new Shape().dome(10, 0, 10, 48, "copper").faces), 2 / 3 * Math.PI * 1000, 60);
  near(volume(new Shape().gable(10, 20, 0, 6, "slate", "y").faces), 600, 1e-6);
  near(volume(new Shape().gable(10, 20, 0, 6, "slate", "x").faces), 600, 1e-6);
  near(volume(new Shape().prism([[0, 0], [10, 0], [10, 10], [0, 10]], 0, 9, "steel", { top: 0.5 }).faces), 9 / 3 * (100 + 25 + 50), 1e-6);
  near(volume(new Shape().add(new Shape().box(2, 2, 0, 2, "white"), 0, 0, 0, 33).faces), 8, 1e-6);
});

for (const [city, landmarks] of Object.entries(LANDMARKS)) for (const landmark of landmarks) test(city + ": " + landmark.name, () => {
  const plan = JSON.parse(readFileSync(new URL(`../public/data/cities/${city}.json`, import.meta.url), "utf8"));
  assert.equal(landmarksOf(plan), LANDMARKS[city]);
  const faces = placed(landmark), points = faces.flatMap((face) => face.points);
  assert.ok(faces.length >= 12 && faces.length < 14_000, faces.length + " faces");
  const top = Math.max(...points.map((p) => p[2])), low = Math.min(...points.map((p) => p[2]));
  assert.ok(Math.abs(top - landmark.height) < landmark.height * 0.03 + 1, "height " + top); assert.ok(low > -0.01, "below the ground: " + low);
  for (const { points: corners, surface } of faces) {
    assert.ok(corners.length >= 3 && corners.every((p) => p.length === 3 && p.every(Number.isFinite)), "corner");
    assert.ok(surface in MATERIALS || ["glass", "paleGlass", "stoneWindows", "brickWindows"].includes(surface), surface);
    // Flat and convex: every turn goes the same way as the face.
    const n = normal(corners), size = Math.hypot(...n);
    if (size < 0.02) continue;
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length], c = corners[(i + 2) % corners.length], u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - b[k]);
      const turn = ((u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]) / size;
      assert.ok(turn > -0.35, "a face is not convex: " + JSON.stringify(corners.map((p) => p.map((v) => +v.toFixed(1)))));
    });
  }
  // It stands in for what the map has there, and for little else.
  const alone = landmarkBlocks({ ...plan });
  assert.ok(alone.size < 900, alone.size + " buildings replaced");
});
