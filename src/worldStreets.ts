import type { RenderQuality } from "./performance.ts";
import { type CityPlan, plantTrees, unpackLine } from "./fireworks/cityPlan.ts";
import { buildNet } from "./fireworks/cityTraffic.ts";
import type { StreetThings } from "./fireworks/cityStreets.ts";
import { streetBudget, tileCentre, type Tile } from "./worldBuildings.ts";
import { streetLife } from "./worldStreetLife.ts";
import { treeIndex } from "./worldTreeIndex.ts";
import { decodeCity } from "./worldCityData.ts";

// Vector tiles have an overlap. Clip traffic paths at the edge so adjacent
// street networks never put cars on the same buffered stretch.
export function clippedRoads(plan:CityPlan) {
  const roads:CityPlan["roads"]=[], trafficRules:CityPlan["trafficRules"]=[];
  const half=plan.half;
  plan.roads.forEach(([kind,lanes,line],index)=>{
    if (kind>4 || plan.trafficRules?.[index]===-1) return;
    const points=unpackLine(line,plan.unit);
    let path:number[]=[];
    const finish=()=>{
      if (path.length>=4) {
        for (let j=path.length-1;j>=2;j--) path[j]-=path[j-2];
        roads.push([kind,lanes,path]);
        trafficRules.push(plan.trafficRules?.[index]);
      }
      path=[];
    };
    for (let i=2;i<points.length;i+=2) {
      const x=points[i-2],y=points[i-1],dx=points[i]-x,dy=points[i+1]-y;
      if (!dx && !dy) continue;
      let a=0,b=1;
      for (const [v,d] of [[x,dx],[y,dy]]) {
        if (!d) { if (Math.abs(v)>half) b=-1; continue; }
        const start=(-half-v)/d,end=(half-v)/d;
        a=Math.max(a,Math.min(start,end)); b=Math.min(b,Math.max(start,end));
      }
      if (a>=b) { finish(); continue; }
      if (!path.length) path.push(x+dx*a,y+dy*a);
      path.push(x+dx*b,y+dy*b);
      if (b<1) finish();
    }
    finish();
  });
  return {...plan,unit:1,roads,trafficRules};
}

export function unpackTrees(data:ArrayBuffer,offset:number,count:number,half:number,unit:number) {
  const view=new DataView(data,offset,count*4), packed:number[]=[];
  let lastX=0,lastY=0;
  const metres=(i:number)=>((view.getUint16(i,true)+.5)/32768-1)*half/unit;
  for (let i=0;i<count*4;i+=4) {
    const x=metres(i),y=metres(i+2);
    packed.push(x-lastX,y-lastY);
    lastX=x; lastY=y;
  }
  return packed;
}

/** Places closed to cars: longitude and latitude, degrees, and how far round them, metres. The vector tiles do not say so. */
const CAR_FREE:readonly [string,number,number,number][]=[["zermatt",7.7491,46.0207,4500]];
/** Whether cars stay out of a place given in metres from the middle of a tile. */
export function carFree(tile:Tile) {
  const {lat,lon}=tileCentre(tile), rad=Math.PI/180;
  const near=CAR_FREE.map(([,x,y,reach])=>({x:(x*rad-lon)*6378137*Math.cos(lat),y:(y*rad-lat)*6378137,reach}));
  return (x:number,y:number)=>near.some(p=>Math.hypot(x-p.x,y-p.y)<p.reach);
}

const files=new Map<string,Promise<ArrayBuffer>>();
async function mappedTrees(tile:Tile,plan:CityPlan) {
  const row=treeIndex[tile.key];
  if (!row) return;
  const [city,offset,count]=row;
  try {
    if (!files.has(city)) files.set(city,fetch("/data/world-trees/"+city+".bin",{signal:AbortSignal.timeout(4000)})
      .then(r=>{ if (!r.ok) throw Error(); return r.arrayBuffer(); }));
    plan.trees=unpackTrees(await files.get(city)!,offset,count,plan.half,plan.unit);
  } catch { files.delete(city); }
}

export async function buildStreets(tile:Tile,bytes:ArrayBuffer,quality:RenderQuality):Promise<StreetThings> {
  const {half,lon,lat}=tileCentre(tile), plan=decodeCity(bytes,half);
  plan.latitude=lat*180/Math.PI; plan.longitude=lon*180/Math.PI;
  const locations=mappedTrees(tile,plan);
  const reach=half*Math.SQRT2+1;
  const closed=carFree(tile);
  plan.roads.forEach(([,,line],i)=>{ if (closed(line[0]*plan.unit,line[1]*plan.unit)) plan.trafficRules![i]=-1; });
  const net=buildNet(clippedRoads(plan),reach);
  await locations;
  const trees=plan.trees?.length || plan.wooded.length || plan.roads.length ?
    plantTrees(plan,streetBudget(quality).trees,reach,true) : [];
  return {net,...streetLife(plan,quality),trees:Float32Array.from(trees.flatMap(t=>[t.x,t.y,t.height,t.tone]))};
}
