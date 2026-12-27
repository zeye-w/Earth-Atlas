import { test } from "node:test";
import assert from "node:assert/strict";
import { terrarium, terrainGrid, surfaceMesh, shadowBudget, tileLocal } from "../src/worldTerrain.ts";
import { tileCentre } from "../src/worldBuildings.ts";
import { groundAt } from "../src/fireworks/terrain.ts";
import { buildMesh } from "../src/fireworks/cityMesh.ts";
import { decodeCity } from "../src/worldCityData.ts";
import { buildingTile } from "./buildingFixture.mjs";

const tile={x:4823,y:6160,z:14,key:"14/4823/6160"};
const {half,lat,lon}=tileCentre(tile);
const pixels=new Uint8ClampedArray(256*256*4);
for (let i=0;i<pixels.length;i+=4) {
  pixels[i]=128;
  pixels[i+1]=255-Math.floor(i/1024);
  pixels[i+3]=255;
}
const terrain=terrainGrid(pixels,half,128);

test("Terrarium metres and north-positive slope",()=>{
  assert.equal(terrarium(127,255,128),-.5);
  assert.equal(terrarium(130,12,64),524.25);
  assert.equal(groundAt(terrain,0,0),127.5);
  assert.ok(groundAt(terrain,0,half)>254);
  assert.equal(groundAt(terrain,0,-half),0);
  assert.throws(()=>terrainGrid(new Uint8ClampedArray(0),half,128));
});
test("a street tile and its building use the same slope without alpine roof changes",()=>{
  const plan=decodeCity(buildingTile(12).buffer,half);
  const [chunk]=buildMesh(plan,half*1.6,false,terrain,false);
  assert.equal(chunk.indices.length,30);
  assert.ok(chunk.ground[0]<127.5 && chunk.ground[0]>115);
  assert.ok(Math.abs(chunk.center[2]*2-chunk.ground[0]-139.5)<2);
  const local=tileLocal(tile,lon,lat);
  assert.ok(Math.hypot(local.x,local.y)<.001);
  assert.equal(tileLocal(tile,lon+.1,lat),null);
});
test("relief mesh coordinates stay valid, including skirts at the tile boundaries",()=>{
  const {xyz,indices,uv}=surfaceMesh(tile,terrain);
  assert.equal(xyz.length/3,129*129+4*129);
  assert.ok(indices.every(i=>i<xyz.length/3));
  assert.ok(uv.every(u=>u>=0 && u<=1));
  assert.ok(xyz.every(Number.isFinite));
  assert.equal(indices.length,6*(128*128+4*128));
});
test("no night or distant shadow passes, quality limits map size",()=>{
  assert.equal(shadowBudget("high",100,-.5),0);
  assert.equal(shadowBudget("high",3000,.7),0);
  assert.equal(shadowBudget("eco",700,.7),0);
  assert.equal(shadowBudget("eco",400,.7),512);
  assert.equal(shadowBudget("balanced",400,.7),1024);
  assert.equal(shadowBudget("high",400,.7),2048);
});
