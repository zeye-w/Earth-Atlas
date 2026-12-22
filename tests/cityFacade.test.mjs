import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Color } from "cesium";
import { cityStyle } from "../src/fireworks/cityFacade.ts";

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

test("neighbours differ in tint", () => {
  const seen = new Set();
  for (let elementId = 100; elementId < 120; elementId++) seen.add(tint({ elementId, "cesium#estimatedHeight": 12 }).toCssHexString());
  assert.ok(seen.size >= 5);
});

test("Cesium still has the styling uniforms the facade shader reads", () => {
  const read = (path) => readFileSync(new URL("../node_modules/@cesium/engine/Source/" + path, import.meta.url), "utf8");
  const source = read("Shaders/Model/SelectedFeatureIdStageCommon.glsl") + read("Scene/Model/SelectedFeatureIdPipelineStage.js") + read("Scene/Model/BatchTexturePipelineStage.js");
  for (const name of ["model_batchTexture", "model_featuresLength", "HAS_SELECTED_FEATURE_ID", "SELECTED_FEATURE_ID"]) assert.ok(source.includes(name), name);
});
