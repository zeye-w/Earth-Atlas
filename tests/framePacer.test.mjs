import assert from "node:assert/strict";
import { test } from "node:test";
import { FramePacer, LifePace, MotionScale } from "../src/fireworks/framePacer.ts";
import { cityRenderSettings, setCityMotionScale } from "../src/performance.ts";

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
  const canvas = { style: { imageRendering: "pixelated" } };
  const viewer = { cesiumWidget, canvas, resolutionScale: 1, isDestroyed: () => false,
    scene: { context: { _gl: gl }, requestRender() {}, postRender: { addEventListener: (listener) => { listeners.push(listener); return () => listeners.splice(listeners.indexOf(listener), 1); } } } };
  globalThis.window ??= globalThis;
  const pacer = new FramePacer(viewer), loop = () => { cesiumWidget.resize(); cesiumWidget.render(); };
  for (let i = 0; i < 5; i++) loop();
  assert.deepEqual(calls, ["resize", "render", "resize", "render"]);
  finished = true;
  loop();
  assert.equal(calls.length, 6); assert.equal(deleted, 2);
  assert.equal(canvas.style.imageRendering, "auto");
  pacer.dispose();
  assert.equal(canvas.style.imageRendering, "pixelated");
  assert.deepEqual(Object.keys(cesiumWidget), []); assert.equal(listeners.length, 0); assert.equal(deleted, 3);
  assert.equal(cityRenderSettings("balanced", 1).resolutionScale, 1);
});

test("standing still, the city is drawn finer than the screen, within a budget", () => {
  setCityMotionScale(null);
  assert.equal(cityRenderSettings("balanced", 1.25, 2048 * 983).resolutionScale, 1.5625);
  const eco = cityRenderSettings("eco", 1.25, 2048 * 983).resolutionScale;
  assert.ok(eco > 1.5 && eco ** 2 * 2048 * 983 <= 5e6 + 1);
  assert.ok(cityRenderSettings("high", 2, 3840 * 2160).resolutionScale >= 1, "never below the usual one");
  setCityMotionScale(0.6);
  assert.equal(cityRenderSettings("eco", 1.25, 2048 * 983).resolutionScale, 0.6);
  setCityMotionScale(1);
});

test("a resting view goes on moving at up to 35 pictures a second, or not at all", () => {
  const quick = new LifePace(), middling = new LifePace(), slow = new LifePace();
  for (let i = 0; i < 30; i++) { assert.equal(quick.next(8), 20); const next = middling.next(40); assert.ok(next > 0 && next < 10, "hardly slower than in movement"); }
  const answers = Array.from({ length: 8 }, () => slow.next(150));
  assert.ok(answers.slice(0, 6).every((next) => next > 0)); assert.equal(answers[6], null);
});

test("a card with time to spare gets a finer picture back, but not for ever", () => {
  const motion = new MotionScale();
  feed(motion, 60, true); feed(motion, 60, true);
  const low = motion.scale;
  assert.ok(low < 0.7);
  const rest = (ms, times) => { let raised = 0; for (let i = 0; i < times; i++) if (motion.rest(ms)) raised++; return raised; };
  assert.equal(rest(20, 500), 0, "busy enough");
  assert.ok(rest(6, 5_000) <= 2); assert.ok(motion.scale > low && motion.scale <= 1);
  feed(motion, 60, true);
  const last = motion.scale;
  assert.equal(rest(6, 5_000), 0); assert.equal(motion.scale, last, "no to and fro");
});

test("a city keeps its canvas when the view comes to rest, with traffic or without; elsewhere a still view is drawn finer", async () => {
  for (const [living, keeps] of [[true, false], [false, true], [false, false]]) {
    const listeners = [], view = Array.from({ length: 16 }, () => 0), scales = [];
    const gl = { SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, fenceSync: () => ({}), getSyncParameter: () => 2, deleteSync() {}, flush() {} };
    const cesiumWidget = { resize() {}, render() { listeners.forEach((listener) => listener()); } };
    let scale = 1;
    const viewer = { cesiumWidget, canvas: { style: {} }, camera: { viewMatrix: view }, get resolutionScale() { return scale; }, set resolutionScale(value) { if (value !== scale) scales.push(value); scale = value; }, isDestroyed: () => false,
      scene: { context: { _gl: gl }, requestRender() {}, postRender: { addEventListener: (listener) => { listeners.push(listener); return () => {}; } } } };
    globalThis.window ??= globalThis; globalThis.document ??= { hidden: false };
    window.innerWidth = 1600; window.innerHeight = 900; window.devicePixelRatio = 1;
    const pacer = new FramePacer(viewer);
    pacer.measuring = true; pacer.living = living; pacer.keepsCanvas = keeps;
    for (let i = 0; i < 6; i++) { view[0] = i; cesiumWidget.resize(); cesiumWidget.render(); }
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(scales.length, living || keeps ? 0 : 1, JSON.stringify(scales));
    if (!living && !keeps) assert.ok(scales[0] > 1);
    pacer.dispose();
  }
});

test("somebody in the streets who stops sees them go on as before: same resolution, picture after picture", () => {
  const listeners = [];
  let asked = 0;
  const gl = { SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, fenceSync: () => ({}), getSyncParameter: () => 2, deleteSync() {}, flush() {} };
  const cesiumWidget = { resize() {}, render() { listeners.forEach((listener) => listener()); } }, view = Array.from({ length: 16 }, () => 0);
  const viewer = { cesiumWidget, canvas: { style: {} }, camera: { viewMatrix: view }, resolutionScale: 1, isDestroyed: () => false,
    scene: { context: { _gl: gl }, requestRender() { asked++; }, postRender: { addEventListener: (listener) => { listeners.push(listener); return () => {}; } } } };
  globalThis.window ??= globalThis;
  const pacer = new FramePacer(viewer);
  pacer.measuring = pacer.living = true; pacer.afoot = true;
  asked = 0;
  // The view never changes: nobody moves.
  for (let i = 0; i < 40; i++) { cesiumWidget.resize(); cesiumWidget.render(); }
  assert.equal(asked, 40, "each picture asks for the next one");
  assert.ok(viewer.resolutionScale <= 1, "not finer than in movement");
  pacer.dispose();
});
