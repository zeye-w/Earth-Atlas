import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Cartesian3, Matrix4 } from "cesium";
import { holds, SteadyShadows } from "../src/fireworks/steadyShadows.ts";

test("a piece of the shadow map lasts while it holds the view, with room for what stands above", () => {
  const box = { view: Matrix4.IDENTITY, left: -10, right: 10, bottom: -10, top: 10, near: 0.01, far: 2_000 };
  assert.ok(holds(box, [new Cartesian3(9, -9, -1_000), new Cartesian3(-9, 9, -1_900)]));
  assert.ok(!holds(box, [new Cartesian3(11, 0, -1_000)]), "beside it");
  assert.ok(!holds(box, [new Cartesian3(0, 0, -2_100)]), "below it");
  assert.ok(!holds(box, [new Cartesian3(0, 0, -300)]), "too little above");
});

test("Cesium's shadow map still has the private parts that are used", () => {
  const read = (name) => readFileSync(new URL(`../node_modules/@cesium/engine/Source/Scene/${name}.js`, import.meta.url), "utf8"), map = read("ShadowMap"), scene = read("Scene");
  for (const name of ["_cascadesEnabled", "_numberOfCascades", "_needsUpdate", "_outOfView", "_cascadeSplits", "_cascadeMatrices", "_sceneCamera", "_shadowMapTexture", "_shadowMapCullingVolume", "_clearCommand", "_clearPassState", "_passes", "textureOffsets", "getViewProjection"]) assert.ok(map.includes(name), name);
  // The piece's camera is set first, then it is emptied, then the list is gone through.
  const at = ["uniformState.updateCamera(camera);", "shadowMap.updatePass(context, j);", "k < commandList.length"].map((line) => scene.indexOf(line, scene.indexOf("function executeShadowMapCastCommands")));
  assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2]);
});

test("a piece is drawn once, and again when something else casts a shadow", () => {
  class Shadows { update() {} updatePass() {} }
  const map = Object.assign(new Shadows(), { _passes: [{ commandList: [], framebuffer: {}, camera: {} }], _clearPassState: {} }), keeper = new SteadyShadows({ scene: { shadowMap: map } });
  let emptied = 0;
  const fresh = map._passes[0].camera;
  keeper.kept.push({ camera: {}, fresh, drawn: null, clear: { execute() { emptied++; } } });
  const house = { count: 30 }, tree = { count: 60, instanceCount: 5 };
  const draw = (...commands) => { map._passes[0].commandList = [...commands]; map.updatePass({}, 0); return map._passes[0].commandList.length; };
  assert.equal(draw(house, tree), 2); assert.equal(draw(tree, house), 0, "the same, in another order");
  assert.equal(draw(house), 1); assert.equal(draw(house), 0);
  keeper.key = "winter"; assert.equal(draw(house), 1);
  tree.instanceCount = 6; draw(house, tree); assert.equal(draw(house, tree), 0);
  assert.equal(emptied, keeper.drawn);
  keeper.dispose();
  assert.equal(map.update, Shadows.prototype.update); assert.equal(map._passes[0].camera, fresh);
});

test("a keeper that was followed by another leaves that one alone", () => {
  class Shadows { update() {} updatePass() {} }
  const map = Object.assign(new Shadows(), { _passes: [] }), viewer = { scene: { shadowMap: map } }, first = new SteadyShadows(viewer), second = new SteadyShadows(viewer), { update } = map;
  first.dispose(); assert.equal(map.update, update);
  second.dispose(); assert.equal(map.update, Shadows.prototype.update);
});
