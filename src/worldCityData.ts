import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { emptyPlan } from "./fireworks/cityPlan.ts";

/** MVT north is down the coordinate axis. CityPlan uses north-positive delta coordinates. */
export function decodeCity(data: ArrayBuffer, half: number) {
  const { layers } = new VectorTile(new PbfReader(new Uint8Array(data)));
  const plan = emptyPlan();
  plan.half = half;
  plan.unit = .1;
  for (const name of ["building", "transportation", "water", "park", "landcover"]) {
    const layer = layers[name];
    if (!layer) continue;
    for (let i=0; i<layer.length; i++) {
      const f = layer.feature(i), p = f.properties, scale = 2 * half / f.extent / plan.unit;
      const top = Number(p.render_height ?? 9), base = Math.max(0, Number(p.render_min_height ?? 0));
      if (name === "building" && (p.hide_3d || !(top > base && top <= 1500))) continue;
      if (name === "transportation" && p.brunnel === "tunnel") continue;
      const lines = f.loadGeometry();
      const pack = (line: typeof lines[number]) => {
        let x = f.extent/2, y = x;
        const out: number[] = [];
        for (const point of line) {
          out.push((point.x-x)*scale, (y-point.y)*scale);
          x = point.x; y = point.y;
        }
        return out;
      };
      if (name === "transportation" && f.type === 2) {
        const kind = ["motorway","trunk","primary","secondary","tertiary","minor","service"].indexOf(String(p.class));
        if (kind >= 0) for (const line of lines) plan.roads.push([Math.min(kind,5),0,pack(line)]);
      }
      if (f.type !== 3) continue;
      for (const polygon of classifyRings(lines)) {
        const rings = polygon.filter(line => line.length >= 4).map(line => pack(line.slice(0,-1)));
        if (!rings.length) continue;
        if (name === "building") {
          // Buffered tiles repeat outlines. Assign each footprint to one tile.
          const outer = polygon[0];
          let x = 0, y = 0;
          for (let j=1;j<outer.length;j++) { x += outer[j].x; y += outer[j].y; }
          const edge = f.extent*(outer.length-1);
          if (x<0 || y<0 || x>=edge || y>=edge) continue;
          plan.buildings.push([top/plan.unit,base/plan.unit,0,0,0,rings]);
        } else if (name === "water") plan.water.push(rings);
        else if (name === "park" || (name === "landcover" && ["wood","grass","forest"].includes(String(p.class)))) plan.grass.push(rings);
      }
    }
  }
  return plan;
}
