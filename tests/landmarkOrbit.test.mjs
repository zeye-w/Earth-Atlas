import assert from "node:assert/strict";
import { test } from "node:test";
import { orbiting, orbitOffset, orbitRange, startOrbit, stopOrbit } from "../src/landmarkOrbit.ts";
import { Cartographic } from "cesium";
import { landmarks } from "../src/worldLandmarks.ts";

test("the camera keeps its distance on the circle and looks along the heading", () => {
  for (const heading of [0, 1, Math.PI / 2, 4]) {
    const { x, y, z } = orbitOffset(heading, 500);
    assert.ok(Math.abs(Math.hypot(x, y, z) - 500) < 1e-9 && z > 0);
    assert.ok(Math.abs(-x - Math.hypot(x, y) * Math.sin(heading)) < 1e-9 && Math.abs(-y - Math.hypot(x, y) * Math.cos(heading)) < 1e-9);
  }
});

test("every landmark fits into the circle's picture and is not touched by it", () => {
  for (const site of landmarks) {
    const range = orbitRange(site), { x, y, z } = orbitOffset(0, range);
    // Cesium's usual opening is 60 degrees over the longer side: a good 34 upright on a wide screen.
    assert.ok(Math.atan(site.height * 0.52 / range) < 17.5 * Math.PI / 180, `${site.id} does not fit`);
    assert.ok(Math.hypot(x, y) > site.radius || z > site.height * 0.52 + 10, `${site.id} is in the way`);
  }
});

test("the camera climbs over a tower on its circle in time, comes down again, and stops at a touch", () => {
  const site = landmarks.find(({ id }) => id === "jin-mao"), queue = [], touches = {}, seen = [];
  globalThis.requestAnimationFrame = (step) => queue.push(step); globalThis.cancelAnimationFrame = () => { queue.length = 0; };
  let fly;
  const panel = { addEventListener: (type, touch) => { touches[type] = touch; }, removeEventListener: (type) => { delete touches[type]; } };
  const camera = { cancelFlight() {}, flyToBoundingSphere: (_, options) => { fly = options; }, setView: ({ destination }) => seen.push(Cartographic.fromCartesian(destination)) };
  // A tower of 700 m to the east, as wide as a block.
  const lon = site.lon * Math.PI / 180, surface = (x) => ({ ground: 5, roof: (x - lon) * 6_378_137 * Math.cos(site.lat * Math.PI / 180) > 780 ? 700 : 30 });
  startOrbit({ camera, container: { closest: () => panel }, isDestroyed: () => false }, site, 0, 5, surface);
  assert.equal(orbiting(), "jin-mao"); assert.equal(seen.length, 0, "not before it has arrived");
  fly.complete();
  for (let now = performance.now(), k = 0; k < 56 * 20; k++) queue.shift()(now += 50);
  const over = seen.filter(({ longitude }) => surface(longitude).roof === 700), heights = seen.map(({ height }) => height);
  assert.ok(over.length > 40, String(over.length)); assert.ok(over.every(({ height }) => height > 712), String(Math.min(...over.map(({ height }) => height))));
  assert.ok(Math.min(...heights) < 600 && Math.max(...heights) < 735);
  for (let k = 1; k < heights.length; k++) assert.ok(Math.abs(heights[k] - heights[k - 1]) < 9, "no leap");
  touches.pointerdown({ type: "pointerdown" });
  assert.equal(orbiting(), null); assert.equal(queue.length, 0); assert.deepEqual(touches, {});
  stopOrbit();
});
