import test from "node:test";
import assert from "node:assert/strict";
import {intersectionTile,roadTile} from "./buildingFixture.mjs";
import {decodeCity} from "../src/worldCityData.ts";
import {lifeBudget,signalPhase,StopLines,streetLife} from "../src/worldStreetLife.ts";

test("OSM walking paths take priority and exclude private and underground paths",()=>{
  const foot={class:"path",subclass:"footway"};
  const plan=tags=>decodeCity(roadTile({...foot,...tags},[9,2500,4000,10,2700,0]).buffer,500);
  assert.equal(streetLife(plan({}),"eco").walks.length,5);
  for(const props of [{access:"private"},{foot:"no"},{brunnel:"tunnel"},{indoor:"yes"}])
    assert.equal(streetLife(plan(props),"eco").walks.length,0);
});
test("a mapped four-arm junction generates four opposing approaches, lamps and pavement walkers",()=>{
  const plan=decodeCity(intersectionTile().buffer,500);
  const {crossings,walks,lamps}=streetLife(plan,"eco");
  assert.equal(crossings.length,24);
  assert.deepEqual([...crossings.filter((_,i)=>i%6===5)].sort(),[0,0,24,24]);
  assert.ok(lamps.length && walks.length);
  for(const arr of [crossings,walks,lamps]) assert.ok(arr.every(Number.isFinite));
  const [low,med,high]=["eco","balanced","high"].map(lifeBudget);
  for(const key in low) assert.ok(low[key]<med[key] && med[key]<high[key]);
});
test("green, amber and red regulate only vehicles approaching the stop line",()=>{
  assert.deepEqual([0,21,24,47,48].map(t=>signalPhase(t,0)),[0,1,2,2,0]);
  const lines=new StopLines(Float32Array.of(31,0,1,0,9,0));
  assert.equal(lines.speed(36,0,-1,0,2,26),0);
  assert.equal(lines.speed(36,0,-1,0,2,2),1);
  assert.equal(lines.speed(41,0,-1,0,2,22),.5);
  assert.equal(lines.speed(36,0,1,0,2,26),1);
  assert.equal(lines.speed(36,8,-1,0,2,26),1);
});
