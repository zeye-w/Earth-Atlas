import type { RenderQuality } from "./performance.ts";

export function streetBudget(quality:RenderQuality) {
  if (quality==="eco") return {trees:320,cars:45,reach:1150,tiles:2,hz:12};
  if (quality==="high") return {trees:1800,cars:190,reach:1850,tiles:6,hz:30};
  return {trees:960,cars:110,reach:1450,tiles:4,hz:20};
}

export interface Tile { x: number; y: number; z: number; key: string }
export function tileCentre({x,y,z}: Tile) {
  const n = 2 ** z;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / n)));
  return { lon: ((x + .5) / n * 2 - 1) * Math.PI, lat, half: Math.PI * 6378137 * Math.cos(lat) / n };
}

/** A dead band keeps the tile set stable during small changes in altitude. */
export function cityBudget(height: number, quality: RenderQuality, previous = 14) {
  const eco = quality === "eco", high = quality === "high";
  const z = height > (previous === 14 ? 4500 : 3700) ? 13 : 14;
  return { z, count: height > 9000 ? 0 : eco ? 5 : high ? 15 : 9,
    parallel: eco ? 1 : high ? 3 : 2, bytes: (eco ? 32 : high ? 128 : 72) * 1048576 };
}

export function cityTiles(lon: number, lat: number, z: number, count: number): Tile[] {
  if (!count || Math.abs(lat) > Math.atan(Math.sinh(Math.PI))) return [];
  const n = 2 ** z, u = (lon / Math.PI + 1) * n / 2, v = (1 - Math.asinh(Math.tan(lat)) / Math.PI) * n / 2;
  const tiles = [];
  for (let i = Math.floor(u)-2; i <= Math.floor(u)+2; i++) {
    for (let y = Math.floor(v)-2; y <= Math.floor(v)+2; y++) {
      if (y < 0 || y >= n) continue;
      const x = (i+n)%n;
      tiles.push({x,y,z,key: z+"/"+x+"/"+y, distance: Math.hypot(i+.5-u,y+.5-v)});
    }
  }
  return tiles.sort((a,b) => a.distance-b.distance).slice(0,count);
}

/** Approximate local solar time. Fewer offices stay lit after working hours. */
export function cityLight(sunUp: number, hour: number) {
  const t = Math.min(1, Math.max(0, (.06 - sunUp) / .20));
  const evening = Math.cos((hour-20) * Math.PI/12);
  return { night: t*t*(3-2*t), dusk: Math.max(0, 1-Math.abs(sunUp)/.22),
    homes: .23 + .92 * Math.max(0, evening), offices: .24 + .76 * Math.max(0, Math.cos((hour-16)*Math.PI/12)) };
}
