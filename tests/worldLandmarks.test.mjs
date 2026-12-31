import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { landmarks, initialGrade, detailAt, framing } from "../src/worldLandmarks.ts";
import { tileSites, landmarkChunks } from "../src/worldLandmarkMesh.ts";
import { cityTiles, tileCentre } from "../src/worldBuildings.ts";
import { emptyPlan } from "../src/fireworks/cityPlan.ts";

const tilesFor=s=>cityTiles(s.lon*Math.PI/180,s.lat*Math.PI/180,14,9);
test("landmarks have one owning tile, a safe camera and distinct identifiers",()=>{
  assert.equal(landmarks.length,45);
  assert.equal(new Set(landmarks.map(s=>s.id)).size,45);
  for(const site of landmarks){
    const owners=tilesFor(site).flatMap(tileSites).filter(x=>x.owns && x.site===site);
    assert.equal(owners.length,1,site.id);
    assert.ok(Number.isFinite(initialGrade[site.id]));
    assert.ok(framing(site,true)>site.radius);
    assert.ok(framing(site,false)>framing(site,true));
  }
});
test("model pairs match the original licensed GLB manifests",()=>{
  for(const site of landmarks.filter(s=>!s.native)){
    const base=new URL("../public/models/landmarks/"+site.id,import.meta.url);
    const meta=JSON.parse(readFileSync(new URL(base+".json"),"utf8"));
    assert.deepEqual(meta.origin,[site.lon,site.lat]);
    assert.equal(meta.license,"CC-BY-4.0");
    assert.deepEqual(meta.axes,{x:"east",y:"up",z:"south"});
    for(const level of ["near","far"]){
      const file=readFileSync(new URL(base+"-"+level+".glb"));
      assert.equal(file.readUInt32LE(8),meta.assets[level].bytes);
      assert.equal(file.length,meta.assets[level].bytes);
      assert.equal(file.toString("ascii",0,4),"glTF");
      const gltf=JSON.parse(file.toString("utf8",20,20+file.readUInt32LE(12)));
      assert.ok(gltf.meshes.length>0);
      assert.ok(!gltf.buffers.some(b=>b.uri));
    }
  }
});
test("distance thresholds retain detail across small changes",()=>{
  const site=landmarks[0];
  assert.equal(detailAt(site,1320,"balanced",false),"far");
  assert.equal(detailAt(site,1320,"balanced",true),"near");
  assert.equal(detailAt(site,1100,"eco",false),"far");
  assert.equal(detailAt(site,1100,"high",false),"near");
});
test("native geometry reaches its declared height and follows local terrain",()=>{
  for(const site of landmarks.filter(s=>s.native)){
    const tile=tilesFor(site)[0];
    const plan=emptyPlan();
    plan.half=tileCentre(tile).half;
    const chunks=landmarkChunks(plan,tile,{levels:[{nodes:2,step:2*plan.half,x:0,y:0,heights:new Float32Array(4).fill(30)}],base:0});
    const mesh=chunks.find(c=>c.detailFor===site.id);
    assert.ok(mesh.indices.length>900);
    assert.ok(mesh.ground.every(z=>z===30));
    assert.ok(Math.abs((mesh.center[2]-30)*2-site.height)<6,site.id);
  }
});
test("a replacement keeps a separately drawable mapped fallback",()=>{
  const tile=tilesFor(landmarks[0])[0],plan=emptyPlan();
  const {x,y}=tileSites(tile).find(s=>s.site===landmarks[0]);
  plan.unit=1;plan.half=tileCentre(tile).half;
  plan.buildings.push([30,0,0,0,0,[[x-5,y-5,10,0,0,10,-10,0]]]);
  const chunks=landmarkChunks(plan,tile);
  assert.equal(plan.buildings.length,0);
  assert.equal(chunks[0].fallbackFor,landmarks[0].id);
});
