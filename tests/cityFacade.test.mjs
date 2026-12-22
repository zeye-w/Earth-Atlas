import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Cartesian3 } from "cesium";
import { nightAt, shadowReach } from "../src/fireworks/cityContext.ts";
import { setFarView } from "../src/farView.ts";
import { layersPaused, onLayersPaused, setCityFocus } from "../src/layerPause.ts";

test("Cesium still has the internals the city view reads", () => {
  const read = (path) => readFileSync(new URL("../node_modules/@cesium/engine/Source/" + path, import.meta.url), "utf8");
  assert.ok(read("Scene/Camera.js").includes("this._currentFlight = "));
  assert.match(read("Scene/ShadowMap.js"), /_primitiveBias = \{[^}]*normalOffsetScale: 0\.1,/);
});

test("layers rest in the city view and in the far view, and wake when both are over", () => {
  const seen = [];
  const off = onLayersPaused((paused) => seen.push(paused));
  setCityFocus(true); assert.equal(layersPaused(), true);
  setFarView(true); setCityFocus(false); assert.equal(layersPaused(), true);
  setFarView(false); assert.equal(layersPaused(), false);
  assert.equal(seen[0], true); assert.equal(seen.at(-1), false);
  off(); setCityFocus(true); setCityFocus(false);
  assert.equal(seen.at(-1), false);
});

test("night falls gradually, and shadows point away from the Sun", () => {
  assert.equal(nightAt(0.5), 0); assert.equal(nightAt(-0.3), 1);
  assert.ok(nightAt(-0.04) > 0 && nightAt(-0.04) < 1);
  const [east, north] = shadowReach(Cartesian3.normalize(new Cartesian3(-0.6, -0.8, 1), new Cartesian3()));
  assert.ok(east > 0 && north > 0 && Math.abs(Math.hypot(east, north) - 1) < 0.2);
  assert.equal(shadowReach(new Cartesian3(1, 0, 0)), null);
  assert.ok(Math.hypot(...shadowReach(Cartesian3.normalize(new Cartesian3(1, 0, 0.06), new Cartesian3()))) <= 5.1, "a low Sun does not cover the city in shadow");
});
