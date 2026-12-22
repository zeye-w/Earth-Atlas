import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Cartesian3, Color } from "cesium";
import { boundaryPlanes, nightAt, shadowReach } from "../src/fireworks/cityContext.ts";
import { cityStyle } from "../src/fireworks/cityFacade.ts";
import { setFarView } from "../src/farView.ts";
import { layersPaused, onLayersPaused, setCityFocus } from "../src/layerPause.ts";

const site = { longitude: 116.46, latitude: 39.91 };
const building = (properties) => ({
  getPropertyInherited: (name) => name === "feature" ? undefined : properties[name],
  getProperty: (name) => properties[name],
});
const tint = (properties) => cityStyle(site).color.evaluateColor(building(properties), new Color());
const curtain = (color) => color.blue > color.red + 0.015;

test("tall and commercial buildings get curtain walls, homes and low buildings masonry", () => {
  for (let elementId = 1; elementId < 30; elementId++) {
    assert.ok(curtain(tint({ elementId, "cesium#estimatedHeight": 180 })));
    assert.ok(curtain(tint({ elementId, building: "office", "cesium#estimatedHeight": 40 })));
    assert.ok(!curtain(tint({ elementId, building: "apartments", "cesium#estimatedHeight": 90 })));
    assert.ok(!curtain(tint({ elementId, "cesium#estimatedHeight": 12 })));
  }
});

test("every building is opaque and light enough to tint, whatever is missing", () => {
  for (const properties of [{}, { elementId: 5 }, { "cesium#estimatedHeight": 80 }, { "cesium#color": "#000000" }, { "cesium#color": "red", building: "office" }]) {
    const color = tint(properties);
    assert.equal(color.alpha, 1);
    assert.ok(Math.max(color.red, color.green, color.blue) > 0.3, JSON.stringify(properties));
  }
});

test("a tower is plain, as the shader recognises it", () => {
  const { red, green, blue } = tint({ building: "tower", "cesium#estimatedHeight": 330, "cesium#color": "#ff0000" });
  assert.ok(Math.hypot(red - 0.561, green - 0.506, blue - 0.451) < 0.005);
});

test("neighbours differ in tint", () => {
  const seen = new Set();
  for (let elementId = 100; elementId < 120; elementId++) seen.add(tint({ elementId, "cesium#estimatedHeight": 12 }).toCssHexString());
  assert.ok(seen.size >= 5);
});

test("Cesium still has the styling uniforms the facade shader reads", () => {
  const read = (path) => readFileSync(new URL("../node_modules/@cesium/engine/Source/" + path, import.meta.url), "utf8");
  const source = read("Shaders/Model/SelectedFeatureIdStageCommon.glsl") + read("Scene/Model/SelectedFeatureIdPipelineStage.js") + read("Scene/Model/BatchTexturePipelineStage.js");
  for (const name of ["model_batchTexture", "model_featuresLength", "HAS_SELECTED_FEATURE_ID", "SELECTED_FEATURE_ID"]) assert.ok(source.includes(name), name);
  assert.ok(read("Scene/Cesium3DTileset.js").includes("clippingPlanesOriginMatrix: {"));
  assert.ok(read("Scene/Camera.js").includes("this._currentFlight = "));
});

test("the city view shows whole buildings inside its radius only", () => {
  const show = cityStyle(site, 0, 3000).show;
  const at = (north) => building({ "cesium#longitude": site.longitude, "cesium#latitude": site.latitude + north / 111_320 });
  assert.equal(show.evaluate(at(2900)), true);
  assert.equal(show.evaluate(at(-3100)), false);
  assert.equal(show.evaluate(building({})), true, "no recorded centre: keep it");
  assert.equal(cityStyle(site).show, undefined);
});

test("the boundary planes keep the inside of an octagon", () => {
  const kept = (x, y) => boundaryPlanes(3300).every((plane) => plane.normal.x * x + plane.normal.y * y + plane.distance >= 0);
  assert.ok(kept(0, 0) && kept(3000, 0) && kept(-2100, 2100));
  assert.ok(!kept(3400, 0) && !kept(0, -3400) && !kept(2600, 2600));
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
