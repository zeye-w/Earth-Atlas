import assert from "node:assert/strict";
import { test } from "node:test";
import { Event } from "cesium";

globalThis.document ??= { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" };
globalThis.cancelAnimationFrame ??= () => {};
globalThis.window ??= { matchMedia: () => ({ matches: true }) };
const { FireworksOverlay } = await import("../src/fireworks/FireworksOverlay.ts");
const { RocketOverlay } = await import("../src/fireworks/RocketOverlay.ts");
const { CityContext } = await import("../src/fireworks/cityContext.ts");
CityContext.prototype.view = () => {};
RocketOverlay.prototype.prepare = () => {}; // Its models need a real page.

function fakeViewer() {
  const camera = {
    moveEnd: new Event(),
    positionCartographic: { height: 20_000_000 },
    flyToBoundingSphere() {}, // Never completes: the show itself is not under test here.
    cancelFlight() {},
    lookAtTransform() {},
  };
  const scene = {
    screenSpaceCameraController: { minimumZoomDistance: 15_000 },
    primitives: { add: (p) => p, remove() {} },
    requestRender() {},
  };
  return { camera, scene, isDestroyed: () => false };
}

test("stopping a show near the ground does not pull the camera back up", () => {
  const viewer = fakeViewer();
  const controller = viewer.scene.screenSpaceCameraController;
  const overlay = new FireworksOverlay(viewer, () => {});
  assert.equal(overlay.launch({ longitude: 139.7, latitude: 35.7, label: "东京" }, "bloom", "rocket"), true);
  assert.equal(controller.minimumZoomDistance, 40);

  viewer.camera.positionCartographic.height = 700;
  overlay.stop();
  assert.equal(controller.minimumZoomDistance, 40, "restoring 15 km here would yank the camera up");
  viewer.camera.moveEnd.raiseEvent();
  assert.equal(controller.minimumZoomDistance, 40);

  viewer.camera.positionCartographic.height = 16_000;
  viewer.camera.moveEnd.raiseEvent();
  assert.equal(controller.minimumZoomDistance, 15_000);
  assert.equal(viewer.camera.moveEnd.numberOfListeners, 0);
  overlay.dispose();
});

test("a pending restore keeps the original minimum across shows and on dispose", () => {
  const viewer = fakeViewer();
  const controller = viewer.scene.screenSpaceCameraController;
  const overlay = new FireworksOverlay(viewer, () => {});
  overlay.launch({ longitude: 0, latitude: 0, label: "a" }, "ring", "rocket");
  viewer.camera.positionCartographic.height = 700;
  overlay.stop();
  overlay.launch({ longitude: 1, latitude: 1, label: "b" }, "willow", "rocket");
  assert.equal(controller.minimumZoomDistance, 40);
  overlay.stop();
  overlay.dispose();
  assert.equal(controller.minimumZoomDistance, 15_000);
  assert.equal(viewer.camera.moveEnd.numberOfListeners, 0);
});

test("stopping high above the minimum restores it at once", () => {
  const viewer = fakeViewer();
  const overlay = new FireworksOverlay(viewer, () => {});
  overlay.launch({ longitude: 0, latitude: 0, label: "a" }, "bloom", "rocket");
  overlay.stop();
  assert.equal(viewer.scene.screenSpaceCameraController.minimumZoomDistance, 15_000);
  assert.equal(viewer.camera.moveEnd.numberOfListeners, 0);
  overlay.dispose();
});

test("fireworks are refused outside the modelled cities", () => {
  const viewer = fakeViewer(), overlay = new FireworksOverlay(viewer, () => {});
  for (const site of [{ longitude: 139.7, latitude: 35.7, label: "x" }, { longitude: 0, latitude: 0, label: "y", city: "atlantis" }]) assert.equal(overlay.launch(site, "bloom"), false);
  overlay.dispose();
});
