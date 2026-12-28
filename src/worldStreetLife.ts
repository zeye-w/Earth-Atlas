import { findJunctions, roadWidth, unpackLine, type CityPlan } from "./fireworks/cityPlan.ts";
import { lampPlaces } from "./fireworks/cityFurniture.ts";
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
  // Use mapped footways first. Fill sparse areas with short pavement walks.
  const paths:number[][]=[];
  function add(line:number[],aside:number) {
    const p=unpackLine(line,plan.unit);
    for(let i=2;i<p.length;i+=2) {
      const u=p[i]-p[i-2],v=p[i+1]-p[i-1],len=Math.hypot(u,v);
      if(len<14) continue;
      const dx=u/len,dy=v/len,span=Math.min(11,len/2-4);
      const x=p[i]-u/2+aside*dy,y=p[i+1]-v/2-aside*dx;
      if(inside(x,y,span)) paths.push([x,y,dx,dy,span]);
    }
  }
  for(const line of plan.footways??[]) add(line,0);
  if(paths.length<b.walkers) for(const [kind,lanes,line] of open.roads) {
    if(kind<=4) add(line,(paths.length%2?1:-1)*(roadWidth(kind,lanes)/2+1.4));
  }
  const n=Math.min(paths.length,b.walkers);
  const walks=Float32Array.from(Array.from({length:n},(_,i)=>paths[Math.floor(i*paths.length/n)]).flat());
  return {walks,crossings,lamps};
}
