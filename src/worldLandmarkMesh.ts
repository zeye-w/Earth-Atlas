import { landmarks, type WorldLandmark } from "./worldLandmarks.ts";
import { tileCentre, type Tile } from "./worldBuildings.ts";
import { tileLocal } from "./worldTerrain.ts";
import { unpackLine, type CityPlan } from "./fireworks/cityPlan.ts";
import { buildMesh, nativeMesh, type MeshChunk } from "./fireworks/cityMesh.ts";
import { groundAt, type Terrain } from "./fireworks/terrain.ts";

const rad=Math.PI/180;
export function tileSites(tile:Tile) {
  const {half,lon,lat}=tileCentre(tile);
  return landmarks.flatMap(site=>{
    const x=(site.lon*rad-lon)*6378137*Math.cos(lat);
    const y=(site.lat*rad-lat)*6378137;
    if (Math.max(Math.abs(x),Math.abs(y))>half+site.radius+5) return [];
    const local=tileLocal(tile,site.lon*rad,site.lat*rad);
    return [{site,x:local?.x??x,y:local?.y??y,owns:!!local}];
  });
}

/** Keep the mapped footprint as a separate draw until a replacement is actually ready. */
export function landmarkChunks(plan:CityPlan,tile:Tile,terrain?:Terrain) {
  const sites=tileSites(tile), chunks:MeshChunk[]=[];
  if (!sites.length) return chunks;
  const grouped=new Map<WorldLandmark,CityPlan["buildings"]>();
  plan.buildings=plan.buildings.filter(b=>{
    const ring=unpackLine(b[5][0],plan.unit);
    let x=0,y=0;
    for (let i=0;i<ring.length;i+=2) { x+=ring[i]; y+=ring[i+1]; }
    x/=ring.length/2; y/=ring.length/2;
    const item=sites.find(s=>Math.hypot(x-s.x,y-s.y)<s.site.radius);
    if (!item) return true;
    const group=grouped.get(item.site)??[];
    group.push(b); grouped.set(item.site,group);
    return false;
  });
  for (const [site,buildings] of grouped) {
    for (const chunk of buildMesh({...plan,buildings},plan.half*1.6,false,terrain,false)) {
      chunks.push({...chunk,fallbackFor:site.id});
    }
  }
  for (const {site,x,y,owns} of sites) if (owns && site.native) {
    chunks.push({...nativeMesh(site.native,x,y,terrain ? groundAt(terrain,x,y) : 0),detailFor:site.id});
  }
  return chunks;
}
