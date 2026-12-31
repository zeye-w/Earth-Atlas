import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {roadTile} from "./buildingFixture.mjs";
import {decodeCity} from "../src/worldCityData.ts";
import {carFree,clippedRoads,unpackTrees} from "../src/worldStreets.ts";
import {treeIndex} from "../src/worldTreeIndex.ts";
import {cityTiles,streetBudget} from "../src/worldBuildings.ts";
import {buildNet,Traffic} from "../src/fireworks/cityTraffic.ts";

const net=tags=>buildNet(clippedRoads(decodeCity(roadTile({class:"primary",...tags}).buffer,500)),710);
test("buffered road clips to the tile and preserves explicit travel direction",()=>{
  const n=net({oneway:"-1"});
  assert.deepEqual([...n.points],[500,0,-500,0]);
  assert.equal(n.oneWay[0],1);
  assert.equal(net({class:"motorway",oneway:"no"}).oneWay[0],0);
  for (const tags of [{access:"private"},{motor_vehicle:"no"},{brunnel:"tunnel"},{indoor:"yes"}])
    assert.equal(net(tags).points.length,0);
  const cars=new Traffic(n,12), before=cars.places.slice();
  for (let i=0;i<100;i++) cars.advance(.1);
  assert.equal(cars.count,12);
  assert.notDeepEqual(cars.places,before);
  assert.ok(cars.places.every(Number.isFinite));
});
test("all mapped tree ranges decode inside their tile and cover each file",()=>{
  const offsets=new Map();
  let total=0;
  for(const [city,start,n] of Object.values(treeIndex)){
    const bytes=readFileSync(new URL("../public/data/world-trees/"+city+".bin",import.meta.url));
    assert.equal(start,offsets.get(city)??0);
    offsets.set(city,start+n*4);
    const packed=unpackTrees(bytes.buffer,bytes.byteOffset+start,n,1,1);
    let x=0,y=0;
    for(let i=0;i<packed.length;i+=2) {
      x+=packed[i]; y+=packed[i+1];
      assert.ok(Math.abs(x)<1 && Math.abs(y)<1);
    }
    total+=n;
  }
  assert.equal(total,155586);
  for(const [city,end] of offsets) assert.equal(readFileSync(new URL("../public/data/world-trees/"+city+".bin",import.meta.url)).length,end);
});
test("street draw and animation budgets scale with quality",()=>{
  const [eco,base,high]=["eco","balanced","high"].map(streetBudget);
  for(const k of Object.keys(base)) assert.ok(eco[k]<base[k] && base[k]<high[k]);
  assert.ok(high.hz<=30);
});
test("no cars in Zermatt, down to the last house; elsewhere in the valley and in other cities there are",()=>{
  const at=(lon,lat)=>carFree(cityTiles(lon*Math.PI/180,lat*Math.PI/180,14,1)[0])(0,0);
  assert.ok(at(7.7491,46.0207) && at(7.7535,46.0305) && at(7.742,46.008));
  assert.ok(!at(7.8803,46.2940) && !at(-73.9857,40.7484) && !at(7.7815,46.0905));
});
