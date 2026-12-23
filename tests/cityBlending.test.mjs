import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { skipBlending } from "../src/fireworks/cityBlending.ts";

class Blending { cleared = 0; isSupported() { return true; } update() {} clear() { this.cleared++; } }
/** What Cesium's updateAndClearFramebuffers does. */
const frame = (oit) => { let use = oit.isSupported(); if (use) { oit.update(); oit.clear(); use = oit.isSupported(); } return use; };

test("blending passes rest while skipped, translucent commands stay prepared, and all is put back", () => {
  const oit = new Blending(), scene = { _defaultView: { oit } };
  assert.equal(frame(oit), true);
  for (let i = 0; i < 2; i++) skipBlending(scene, true);
  for (let i = 0; i < 3; i++) { assert.equal(frame(oit), false); assert.equal(oit.isSupported(), true); }
  assert.equal(oit.cleared, 1);
  for (let i = 0; i < 2; i++) skipBlending(scene, false);
  assert.equal(frame(oit), true); assert.deepEqual(Object.keys(oit), ["cleared", "_numSamples"]);
  skipBlending({}, true);
});

test("Cesium still asks for blending in that order", () => {
  const source = readFileSync(new URL("../node_modules/@cesium/engine/Source/Scene/Scene.js", import.meta.url), "utf8");
  assert.match(source, /const oit = view\.oit;[\s\S]{0,120}oit\.isSupported\(\)\);\s+if \(useOIT\) \{\s+oit\.update\([^;]*;\s+oit\.clear\([^;]*;\s+environmentState\.useOIT = oit\.isSupported\(\);/);
  assert.match(source, /defined\(oit\) && oit\.isSupported\(\)\) \{\s+if \(lightShadowsEnabled/);
});

test("blending rebuilds its framebuffers when it comes back", () => {
  const oit = Object.assign(new Blending(), { _numSamples: 1 }), scene = { _defaultView: { oit } };
  skipBlending(scene, true); assert.equal(oit._numSamples, 1);
  skipBlending(scene, false); assert.equal(oit._numSamples, undefined);
  const source = readFileSync(new URL("../node_modules/@cesium/engine/Source/Scene/OIT.js", import.meta.url), "utf8");
  assert.match(source, /const samplesChanged = this\._numSamples !== numSamples;\s+if \(textureChanged \|\| samplesChanged\) \{\s+this\._numSamples = numSamples;\s+updateTextures/);
  assert.match(source, /textureChanged \|\|\s+samplesChanged\s+\) \{\s+if \(!updateFramebuffers/);
});
