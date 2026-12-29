import { findJunctions, roadWidth, unpackLine, type CityPlan } from "./fireworks/cityPlan.ts";
import { lampPlaces } from "./fireworks/cityFurniture.ts";
import { carriageways } from "./fireworks/passersBy.ts";
import type { RenderQuality } from "./performance.ts";

export function lifeBudget(q:RenderQuality) {
  if (q==="eco") return {walkers:64, crossings:24, lamps:160, reach:350};
  if (q==="high") return {walkers:360, crossings:144, lamps:900, reach:750};
  return {walkers:180, crossings:80, lamps:480, reach:540};
}

// Six floats per crossing: centre, outward road tangent, width, phase offset.
// The two axes alternate. Three seconds of amber precede the pedestrian interval.
export const HALF_CYCLE=24, AMBER=3;
export function signalPhase(time:number,offset:number) {
  const t=(time+offset)%(2*HALF_CYCLE);
  return t>=HALF_CYCLE ? 2 : t>=HALF_CYCLE-AMBER ? 1 : 0;
}

/** Seconds that somebody takes to turn about at the end of a walk. */
export const TURN=1.2;
/** Seconds there and back for a walk of `span` metres either way. All divide the 96 s after which the clock starts anew. */
export function walkPeriod(span:number) { return span<=4.9 ? 16 : span<=7.8 ? 24 : span<=10.7 ? 32 : 48; }
const LONGEST=16.4;

/** Whether somebody can stand at a place: not in a building or in water, nor on a carriageway. */
export function standing(plan:CityPlan) {
  const CELL=40, cells=new Map<number,number[][][]>();
  const shapes=plan.buildings.filter(b=>b[1]*plan.unit<2.5).map(b=>b[5]).concat(plan.water);
  for(const packed of shapes) {
    const rings=packed.map(r=>unpackLine(r,plan.unit));
    let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
    for(let i=0;i<rings[0].length;i+=2) {
      west=Math.min(west,rings[0][i]); east=Math.max(east,rings[0][i]);
      south=Math.min(south,rings[0][i+1]); north=Math.max(north,rings[0][i+1]);
    }
    const edge=plan.half+CELL;
    for(let a=Math.floor(Math.max(west,-edge)/CELL);a<=Math.floor(Math.min(east,edge)/CELL);a++)
      for(let b=Math.floor(Math.max(south,-edge)/CELL);b<=Math.floor(Math.min(north,edge)/CELL);b++) {
        const key=a*4096+b, list=cells.get(key);
        if(list) list.push(rings); else cells.set(key,[rings]);
      }
  }
  const within=(x:number,y:number)=>(cells.get(Math.floor(x/CELL)*4096+Math.floor(y/CELL))??[]).some(rings=>{
    let odd=false;
    for(const r of rings) for(let i=0,j=r.length-2;i<r.length;j=i,i+=2)
      if(r[i+1]>y!==r[j+1]>y && x<(r[j]-r[i])*(y-r[i+1])/(r[j+1]-r[i+1])+r[i]) odd=!odd;
    return odd;
  });
  const points:number[]=[],starts=[0],widths:number[]=[];
  plan.roads.forEach(([kind,lanes,line],i)=>{
    if(kind>4 || plan.trafficRules?.[i]===-1) return;
    for(const v of unpackLine(line,plan.unit)) points.push(v);
    starts.push(points.length/2); widths.push(roadWidth(kind,lanes));
  });
  const road=carriageways({points:Float32Array.from(points),starts:Uint32Array.from(starts),widths:Float32Array.from(widths)});
  return (x:number,y:number)=>!road(x,y,.2) && !within(x,y);
}

/** How many of `all` people are out when the streets are so busy, 0 to 1. */
export function peopleAbout(all:number,busy:number) { return Math.round(all*Math.min(1,Math.max(0,busy))); }

/** Only look up stop lines in the car's current 32 m cell. */
export class StopLines {
  private cells=new Map<number,number[]>();
  private readonly lines:Float32Array;
  constructor(lines:Float32Array) {
    this.lines=lines;
    for(let i=0;i<lines.length;i+=6) {
      const x=Math.floor(lines[i]/32), y=Math.floor(lines[i+1]/32);
      for(let a=x-1;a<=x+1;a++) for(let b=y-1;b<=y+1;b++) {
        const key=a*1024+b;
        if(!this.cells.has(key)) this.cells.set(key,[]);
        this.cells.get(key)!.push(i);
      }
    }
  }
  speed(x:number,y:number,dx:number,dy:number,front:number,time:number) {
    const c=this.lines;
    let scale=1;
    for(const i of this.cells.get(Math.floor(x/32)*1024+Math.floor(y/32))??[]) {
      if(dx*c[i+2]+dy*c[i+3]>-.8 || !signalPhase(time,c[i+5])) continue;
      const u=x-c[i],v=y-c[i+1];
      if(Math.abs(u*c[i+3]-v*c[i+2])>c[i+4]/2) continue;
      const gap=u*c[i+2]+v*c[i+3]-front-3;
      if(gap>=-1) scale=Math.min(scale,Math.max(0,gap/10));
    }
    return scale;
  }
}

export function streetLife(plan:CityPlan,quality:RenderQuality) {
  const b=lifeBudget(quality), half=plan.half;
  const inside=(x:number,y:number,pad:number)=>Math.max(Math.abs(x),Math.abs(y))+pad<half;
  const open={...plan,roads:plan.roads.filter(([kind],i)=>kind>=2 && plan.trafficRules?.[i]!==-1)};
  const crossings=Float32Array.from(findJunctions(open).crossings
    .filter(c=>c.width<=23 && inside(c.x,c.y,c.width/2+2))
    .slice(0,b.crossings).flatMap(c=>[c.x,c.y,c.dx,c.dy,c.width,Math.abs(c.dx)>Math.abs(c.dy)?HALF_CYCLE:0]));
  const lamps=lampPlaces(open,b.lamps,half*Math.SQRT2);
  const free=standing(plan), walks:number[]=[];
  // Which come first is mixed, so that any number of them is spread all over the tile.
  function add(places:number[][]) {
    const order=places.map((_,i)=>i).sort((i,j)=>i*.618034%1-j*.618034%1);
    for(const i of order) {
      if(walks.length>=b.walkers*5) return;
      const [x,y,dx,dy,longest]=places[i];
      for(const span of longest>=6 ? [longest,longest/2] : [longest]) {
        let clear=inside(x,y,span);
        for(let d=-span;clear && d<=span+.01;d+=span/Math.ceil(span/1.5))
          clear=free(x+dx*d-dy*.4,y+dy*d+dx*.4) && free(x+dx*d+dy*.4,y+dy*d-dx*.4);
        if(clear) { walks.push(x,y,dx,dy,span); break; }
      }
    }
  }
  let places=0;
  function along(line:number[],aside:number) {
    const p=unpackLine(line,plan.unit), out:number[][]=[];
    for(let i=2;i<p.length;i+=2) {
      const u=p[i]-p[i-2],v=p[i+1]-p[i-1],len=Math.hypot(u,v);
      if(len<14) continue;
      const dx=u/len,dy=v/len,parts=Math.max(1,Math.floor(len/40)),far=len/parts/2-4;
      for(let k=0;k<parts;k++) {
        // Not all at the same pace.
        const t=(k+.5)/parts, span=Math.min(LONGEST*(.76+.24*(places++*.618034%1)),far);
        out.push([p[i-2]+u*t+aside*dy,p[i-1]+v*t-aside*dx,dx,dy,span]);
      }
    }
    return out;
  }
  // Use mapped footways first. Fill sparse areas with pavement walks.
  add((plan.footways??[]).flatMap(line=>along(line,0)));
  add(open.roads.filter(([kind])=>kind<=4).flatMap(([kind,lanes,line])=>
    [-1,1].flatMap(side=>along(line,side*(roadWidth(kind,lanes)/2+1.4)))));
  return {walks:Float32Array.from(walks),crossings,lamps};
}
