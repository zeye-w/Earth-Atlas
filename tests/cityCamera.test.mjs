import assert from "node:assert/strict";
import { test } from "node:test";
import { Cartesian3 } from "cesium";
import { bestLook, CITY_START, followOrbit, liftOrbit, limitOrbit, orbitPose, orbitSettled, panOrbit, turnOrbit } from "../src/fireworks/cityCamera.ts";
import { checkPlan, roadWidth, roofLookup, unpackLine } from "../src/fireworks/cityPlan.ts";

const near = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) < epsilon, `${a} ~ ${b}`);

test("the view stays inside the city, above ground and not too far", () => {
  const far = limitOrbit({ east: 9000, north: -12000, distance: 90_000, heading: 40, pitch: -1 }, 2400);
  near(Math.hypot(far.east, far.north), 2400); near(far.east / far.north, -0.75);
  assert.ok(far.distance < 5000 && far.pitch > 0 && far.heading === 40, "turning is free");
  assert.ok(limitOrbit({ ...CITY_START, distance: 1, pitch: 3 }, 2400).pitch < Math.PI / 2);
  assert.deepEqual(limitOrbit(CITY_START, 2400), CITY_START);
  for (const pitch of [0, 0.5, 2]) assert.ok(orbitPose(limitOrbit({ ...CITY_START, distance: 0, pitch }, 2400)).position.z > 50);
});

test("the pose looks at the point, with an upright view", () => {
  for (const orbit of [CITY_START, { east: 300, north: -200, distance: 800, heading: 2.1, pitch: 0.9 }]) {
    const { position, direction, up } = orbitPose(orbit);
    near(position.x + direction.x * orbit.distance, orbit.east); near(position.y + direction.y * orbit.distance, orbit.north);
    near(Cartesian3.dot(direction, up), 0); near(Cartesian3.magnitude(up), 1); assert.ok(up.z > 0);
  }
});

test("dragging holds the ground, whichever way the view faces", () => {
  const north = panOrbit(CITY_START, 100, 0, 2);
  near(north.east, -200); near(north.north, 0);
  const east = panOrbit({ ...CITY_START, heading: Math.PI / 2 }, 0, 50, 2);
  assert.ok(east.east > 0); near(east.north, 0);
});

test("the view catches up smoothly, at the same pace at any frame rate", () => {
  const goal = { east: 500, north: 100, distance: 600, heading: 1, pitch: 0.8 };
  const run = (step) => { let now = { ...CITY_START }; for (let t = 0; t < 0.3 - 1e-9; t += step) now = followOrbit(now, goal, step); return now; };
  near(run(1 / 60).east, run(1 / 30).east, 1e-6); near(run(1 / 60).distance, run(1 / 20).distance, 1e-6);
  let now = { ...CITY_START }, frames = 0;
  while (!orbitSettled(now, goal) && frames < 400) { now = followOrbit(now, goal, 1 / 60); frames++; }
  assert.ok(frames < 90, "settles within a second and a half: " + frames);
});

test("city plans unpack to metres and reject anything else", () => {
  assert.deepEqual(unpackLine([10, -4, 2, 2, -12, 0], 0.5), [5, -2, 6, -1, 0, -1]);
  assert.throws(() => checkPlan({ half: 3300, unit: 0.5, roads: [] }));
  assert.ok(roadWidth(1, 6) > roadWidth(1, 0) && roadWidth(5, 8) === roadWidth(5, 0));
  const levels = new Uint8Array(1024 * 1024); levels[1024 * 1023 + 512] = 40;
  const roof = roofLookup(levels, 3300);
  assert.equal(roof(3, 3297), 100, "the first row is the southernmost");
  assert.equal(roof(3, -3297), 0); assert.equal(roof(9000, 0), 0);
});

test("rising over a roof keeps looking at the same point", () => {
  const before = orbitPose(CITY_START).position, orbit = liftOrbit(CITY_START, 200), after = orbitPose(orbit);
  near(after.position.x, before.x, 1e-3); near(after.position.y, before.y, 1e-3); near(after.position.z, before.z + 200, 1e-3);
  assert.equal(liftOrbit(CITY_START, 0), CITY_START);
});

test("what stands in front follows a turning drag", () => {
  /** Right and up on the screen of a point on the ground, seen from an orbit. */
  const onScreen = (orbit, x, y) => {
    const { position: p, direction: d, up: u } = orbitPose(orbit), v = [x - p.x, y - p.y, -p.z];
    const right = [d.y * u.z - d.z * u.y, d.z * u.x - d.x * u.z, d.x * u.y - d.y * u.x], along = v[0] * d.x + v[1] * d.y + v[2] * d.z;
    return [(v[0] * right[0] + v[1] * right[1] + v[2] * right[2]) / along, (v[0] * u.x + v[1] * u.y + v[2] * u.z) / along];
  };
  const start = { ...CITY_START, pitch: 0.6 }, near = [0, -400], before = onScreen(start, ...near);
  assert.ok(onScreen(turnOrbit(start, 60, 0), ...near)[0] > before[0], "right");
  assert.ok(onScreen(turnOrbit(start, -60, 0), ...near)[0] < before[0], "left");
  assert.ok(onScreen(turnOrbit(start, 0, 60), ...near)[1] < before[1], "down");
});

test("a look at something low stays aimed at it", () => {
  const tree = { ...CITY_START, distance: 140, pitch: 0.13, focus: 20 };
  assert.equal(limitOrbit(tree, 2400).focus, 20);
  assert.ok(!("focus" in limitOrbit(CITY_START, 2400)));
  let now = CITY_START;
  for (let i = 0; i < 400 && !orbitSettled(now, tree); i++) now = followOrbit(now, limitOrbit(tree, 2400), 1 / 60);
  const { position, direction } = orbitPose(now);
  // The middle of the picture, at the tree's distance.
  assert.ok(Math.abs(position.z + direction.z * now.distance - 20) < 1);
});

test("the look at the great tree goes round what stands in the way", () => {
  // A tower south of the tree; heading 0 looks north, over it.
  const roofAt = (x, y) => Math.abs(x) < 30 && y < -40 && y > -90 ? 120 : 0;
  const camera = { poseOf: (orbit) => orbitPose(orbit), roofAt, missing: (orbit) => { const { x, y, z } = orbitPose(orbit).position; return Math.max(0, roofAt(x, y) + 35 - z); } };
  const wish = { spot: { x: 0, y: 0 }, focus: 20, size: { high: 30, wide: 8, ring: 15 }, heading: 0, distances: [135, 115], pitches: [0.13, 0.3], keep: 0.25 };
  const look = bestLook(wish, camera), { x, y, z } = orbitPose(look).position;
  for (let t = 0; t < 1; t += 0.02) assert.ok(roofAt(x * (1 - t), y * (1 - t)) < z + (14 - z) * t);
  assert.ok(Math.abs(look.heading) > 0.3);
  // On open ground: just as wished.
  const open = bestLook(wish, { ...camera, roofAt: () => 0, missing: () => 0 });
  assert.deepEqual([open.heading, open.distance, open.pitch, open.focus], [0, 135, 0.13, 20]);
});
