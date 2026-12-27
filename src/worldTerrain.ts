import type { Terrain } from "./fireworks/terrain.ts";
import { tileCentre, type Tile } from "./worldBuildings.ts";

export function terrarium(r: number,g: number,b: number) {
  return r*256 + g + b/256 - 32768;
}

/** Terrarium pixels start at the north-west. The mesh and building plans start in the south. */
export function terrainGrid(rgba: Uint8ClampedArray, half: number, cells: number): Terrain {
  if (rgba.length !== 256*256*4) throw Error("Expected a 256px Terrarium tile");
  const nodes = cells+1, heights = new Float32Array(nodes*nodes);
  for (let row=0;row<nodes;row++) for (let col=0;col<nodes;col++) {
    const x = col*256/cells, y = 256-row*256/cells;
    let sum = 0;
    for (let j=y-1;j<=y;j++) for (let i=x-1;i<=x;i++) {
      const at = 4*(Math.min(255,Math.max(0,j))*256+Math.min(255,Math.max(0,i)));
      sum += terrarium(rgba[at],rgba[at+1],rgba[at+2]);
    }
    // The underlying globe remains at sea level.
    heights[row*nodes+col] = Math.max(0,sum/4);
  }
  return {base:0,levels:[{nodes,step:2*half/cells,x:0,y:0,heights}]};
}

/** WGS84 positions with skirts along DEM boundaries, including adjacent tiles of different detail. */
export function surfaceMesh(tile: Tile, terrain: Terrain) {
  const {nodes,heights} = terrain.levels[0], cells = nodes-1, n = 2**tile.z;
  const size = nodes*nodes+4*nodes;
  const xyz = new Float64Array(size*3), uv = new Float32Array(size*2);
  const indices = new Uint16Array(6*(cells*cells+4*cells));
  let k=0, next=0;
  function vertex(i:number,skirt:number) {
    const u = (i%nodes)/cells, v = Math.floor(i/nodes)/cells;
    const lat = Math.atan(Math.sinh(Math.PI*(1-2*(tile.y+1-v)/n)));
    const lon = Math.PI*(2*(tile.x+u)/n-1), s = Math.sin(lat);
    const radius = 6378137/Math.sqrt(1-.00669437999014*s*s);
    const h = heights[i]-skirt, r = (radius+h)*Math.cos(lat);
    xyz[3*next] = r*Math.cos(lon);
    xyz[3*next+1] = r*Math.sin(lon);
    xyz[3*next+2] = (radius*.99330562000986+h)*s;
    uv[2*next] = u; uv[2*next+1] = v;
    return next++;
  }
  function quad(a:number,b:number,c:number,d:number) {
    indices[k++]=a; indices[k++]=b; indices[k++]=c;
    indices[k++]=b; indices[k++]=d; indices[k++]=c;
  }
  for (let i=0;i<heights.length;i++) {
    vertex(i,0);
    if (i%nodes && i>=nodes) quad(i-nodes-1,i-nodes,i-1,i);
  }
  for (const [start,step] of [[0,1],[cells,nodes],[nodes*nodes-1,-1],[nodes*cells,-nodes]]) {
    for (let j=0;j<nodes;j++) {
      const i=start+step*j, bottom=vertex(i,80);
      if (j) quad(i,i-step,bottom,bottom-1);
    }
  }
  return {xyz,uv,indices};
}

export function tileLocal(tile: Tile, lon: number, lat: number) {
  const {half} = tileCentre(tile), n = 2**tile.z;
  const u = (lon/Math.PI+1)*n/2-tile.x, v = (1-Math.asinh(Math.tan(lat))/Math.PI)*n/2-tile.y;
  if (u<0 || v<0 || u>=1 || v>=1) return null;
  return {x:(2*u-1)*half,y:(1-2*v)*half};
}

export function shadowBudget(quality: string, height: number, sun: number) {
  if (sun < .04 || height > (quality==="eco" ? 650 : 2400)) return 0;
  return quality==="eco" ? 512 : quality==="high" ? 2048 : 1024;
}
