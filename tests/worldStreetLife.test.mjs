import test from "node:test";
import assert from "node:assert/strict";
import {intersectionTile,roadTile} from "./buildingFixture.mjs";
import {decodeCity} from "../src/worldCityData.ts";
import {emptyPlan} from "../src/fireworks/cityPlan.ts";
import {HALF_CYCLE,lifeBudget,peopleAbout,signalPhase,standing,StopLines,streetLife,TURN,walkPeriod} from "../src/worldStreetLife.ts";

test("OSM walking paths take priority and exclude private and underground paths",()=>{
  const foot={class:"path",subclass:"footway"};
  const plan=tags=>decodeCity(roadTile({...foot,...tags},[9,2500,4000,10,2700,0]).buffer,500);
  assert.ok(streetLife(plan({}),"eco").walks.length>=5);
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

const square=(x,y,size)=>[x,y,size,0,0,size,-size,0];
const plan=(more)=>({...emptyPlan(),half:200,unit:1,trafficRules:undefined,...more});
test("nobody walks in a building, in water or on a carriageway",()=>{
  const p=plan({roads:[[4,2,[-190,0,380,0]]],water:[[square(-190,3,60)]],
    buildings:[[20,0,0,0,0,[square(0,3,60)]],[20,6,0,0,0,[square(-90,3,40)]]],
    footways:[[-180,1,360,0],[30,-100,0,200],[100,60,80,0]]});
  const free=standing(p), {walks}=streetLife(p,"high");
  assert.deepEqual([[0,0],[-160,30],[30,30],[-70,30],[30,-60]].map(([x,y])=>free(x,y)),[false,false,false,true,true]);
  assert.ok(walks.length/5>=4);
  for(let i=0;i<walks.length;i+=5) for(let d=-1;d<=1;d+=.1)
    assert.ok(free(walks[i]+walks[i+2]*d*walks[i+4],walks[i+1]+walks[i+3]*d*walks[i+4]));
});
test("people walk at an ordinary pace, and their walks repeat with the clock",()=>{
  for(let span=3;span<=16.4;span+=.1) {
    const period=walkPeriod(span), speed=2*span/(period/2-TURN);
    assert.ok(speed>.8 && speed<1.5,span+": "+speed);
    assert.equal(4*HALF_CYCLE%period,0);
  }
});
test("fewer people are about when it is quiet, and they are not all in one corner",()=>{
  assert.deepEqual([-1,0,.05,1,2].map(b=>peopleAbout(360,b)),[0,0,18,360,360]);
  const {walks}=streetLife(plan({footways:Array.from({length:19},(_,i)=>[-190,-180+i*20,380,0])}),"balanced");
  const first=walks.subarray(0,20*5), east=first.filter((_,i)=>i%5===0), north=first.filter((_,i)=>i%5===1);
  for(const at of [east,north]) assert.ok(at.some(v=>v<-60) && at.some(v=>v>60));
});
