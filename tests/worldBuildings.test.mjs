import test from "node:test";
import assert from "node:assert/strict";
import { cityBudget, cityLight, cityTiles, tileCentre } from "../src/worldBuildings.ts";
import { decodeCity } from "../src/worldCityData.ts";
import { buildMesh } from "../src/fireworks/cityMesh.ts";
import { buildingTile } from "./buildingFixture.mjs";

test("global cities wrap across the antimeridian and stop at the Mercator limits", () => {
  const tiles = cityTiles(Math.PI,0,14,9);
  assert.equal(new Set(tiles.map(t => t.key)).size,9);
  assert.ok(tiles.some(t => t.x === 0) && tiles.some(t => t.x === 16383));
  assert.equal(cityTiles(0,Math.PI/2,14,9).length,0);
  for (const t of tiles) {
    const {lon,lat,half} = tileCentre(t);
    assert.equal(cityTiles(lon,lat,14,1)[0].key,t.key);
    assert.ok(half>1200 && half<1230);
  }
});
test("global cities limit work at altitude and avoid zoom oscillation", () => {
  assert.equal(cityBudget(9001,"high").count,0);
  assert.equal(cityBudget(4000,"high",13).z,13);
  assert.equal(cityBudget(4000,"high",14).z,14);
  assert.ok(cityBudget(800,"eco").bytes < cityBudget(800,"high").bytes);
});
test("city lighting fades through twilight and quiets after midnight", () => {
  assert.equal(cityLight(.5,12).night,0);
  assert.equal(cityLight(-.5,0).night,1);
  assert.ok(cityLight(0,18).night>0 && cityLight(0,18).night<1);
  assert.ok(cityLight(-.5,20).homes > cityLight(-.5,3).homes);
  assert.ok(cityLight(-.5,18).offices > cityLight(-.5,1).offices);
});
test("vector buildings preserve metre heights, keep roofs and support low blocks", () => {
  const plan = decodeCity(buildingTile().buffer,1000);
  const [mesh] = buildMesh(plan,1600);
  assert.equal(mesh.center[2],45);
  assert.equal(mesh.indices.length,30);
  assert.equal(decodeCity(buildingTile(8).buffer,1000).buildings.length,1);
});
