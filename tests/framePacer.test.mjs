import assert from "node:assert/strict";
import { test } from "node:test";
import { FramePacer, MotionScale } from "../src/fireworks/framePacer.ts";
import { cityRenderSettings } from "../src/performance.ts";

const feed = (motion, ms, held, frames = 12) => { for (let i = 0; i < frames; i++) motion.add(ms, held); return motion.scale; };

test("the resolution drops only where the graphics card sets a slow pace, and not without end", () => {
  const motion = new MotionScale();
  assert.equal(feed(motion, 17, true), 1);
  assert.equal(feed(motion, 34, false), 1, "a 30 Hz display");
  const first = feed(motion, 42, true);
  assert.ok(first >= 0.65 && first < 0.8, String(first));
  assert.equal(feed(motion, 20, true), first, "good enough");
  assert.equal(feed(motion, 300, true, 120), 0.55);
});

test("no frame starts while two wait, resize and render wait together, and all is put back", () => {
  const listeners = [], calls = [];
  let finished = false, deleted = 0;
  const gl = { SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, fenceSync: () => ({}), getSyncParameter: () => finished ? 2 : 0, deleteSync: () => { deleted++; }, flush() {} };
  class Widget { resize() { calls.push("resize"); } render() { calls.push("render"); listeners.forEach((listener) => listener()); } }
  const cesiumWidget = new Widget();
  const viewer = { cesiumWidget, resolutionScale: 1, isDestroyed: () => false,
    scene: { context: { _gl: gl }, requestRender() {}, postRender: { addEventListener: (listener) => { listeners.push(listener); return () => listeners.splice(listeners.indexOf(listener), 1); } } } };
  globalThis.window ??= globalThis;
  const pacer = new FramePacer(viewer), loop = () => { cesiumWidget.resize(); cesiumWidget.render(); };
  for (let i = 0; i < 5; i++) loop();
  assert.deepEqual(calls, ["resize", "render", "resize", "render"]);
  finished = true;
  loop();
  assert.equal(calls.length, 6); assert.equal(deleted, 2);
  pacer.dispose();
  assert.deepEqual(Object.keys(cesiumWidget), []); assert.equal(listeners.length, 0); assert.equal(deleted, 3);
  assert.equal(cityRenderSettings("balanced", 1).resolutionScale, 1);
});
