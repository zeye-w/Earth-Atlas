import { AreaGrid, roadCheck } from "./cityFurniture.ts";
import { landmarkBlocks } from "./cityMesh.ts";
import { drivesOnLeft, findJunctions, roadWidth, unpackLine, type CityPlan } from "./cityPlan.ts";

/** Kinds of things on a pavement. */
export const THINGS = ["kerb", "parked", "bench", "bin", "bollard", "bicycles", "planter", "awning", "cafe"] as const;
export type Thing = typeof THINGS[number];
/** Five numbers each: x, y (metres east and north), heading (radians clockwise from north), length or width in metres, and a number from 0 to 1 of its own. */
export type StreetSet = Record<Thing, Float32Array>;
export const THING = 5;

/** Illustrative street furniture, parked cars, kerbs and awnings; none of it is mapped. */
export function streetSet(plan: CityPlan, reach: number): StreetSet {
  const out: Record<Thing, number[]> = { kerb: [], parked: [], bench: [], bin: [], bollard: [], bicycles: [], planter: [], awning: [], cafe: [] };
  if (!plan.ground) {
    const taken = new AreaGrid(Math.min(plan.half, reach + 60), 1), onRoad = roadCheck(plan, reach + 60), { unit } = plan, gone = landmarkBlocks(plan);
    for (const rings of plan.water) taken.fill(rings.map((ring) => unpackLine(ring, unit)));
    for (const [, base, , , , rings] of plan.buildings) if (base * unit < 3) taken.fill([unpackLine(rings[0], unit)]);
    let state = 90210;
    const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
    const free = (x: number, y: number, r: number) => ![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => taken.at(x + a, y + b));
    const { crossings, junctions } = findJunctions(plan), CELL = 24, near = new Map<string, Array<[number, number, number]>>();
    const note = (x: number, y: number, r: number) => { const key = Math.floor(x / CELL) + "," + Math.floor(y / CELL), list = near.get(key); if (list) list.push([x, y, r]); else near.set(key, [[x, y, r]]); };
    for (const { x, y, dx, dy, width } of crossings) for (const side of [-1, 1]) note(x + dy * width / 2 * side, y - dx * width / 2 * side, 2.2);
    const corners = new Map<string, Array<[number, number, number]>>();
    for (const { x, y, radius } of junctions) { const key = Math.floor(x / CELL) + "," + Math.floor(y / CELL), list = corners.get(key); if (list) list.push([x, y, radius]); else corners.set(key, [[x, y, radius]]); }
    const close = (map: Map<string, Array<[number, number, number]>>, x: number, y: number, more: number) => {
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [u, v, r] of map.get((Math.floor(x / CELL) + a) + "," + (Math.floor(y / CELL) + b)) ?? []) if (Math.hypot(u - x, v - y) < r + more) return true;
      return false;
    };
    const flow = drivesOnLeft(plan) ? -1 : 1;
    for (const [kind, lanes, packed] of plan.roads) {
      if (kind < 1 || kind > 4) continue;
      const points = unpackLine(packed, unit), half = roadWidth(kind, lanes) / 2;
      for (const side of [1, -1]) {
        let next = 4 * random(), park = 3 + 5 * random();
        for (let i = 0; i + 3 < points.length; i += 2) {
          const [ax, ay] = [points[i], points[i + 1]], dx = points[i + 2] - ax, dy = points[i + 3] - ay, long = Math.hypot(dx, dy);
          if (long < 0.3 || Math.min(Math.hypot(ax, ay), Math.hypot(ax + dx, ay + dy)) > reach) continue;
          const ux = dx / long, uy = dy / long, nx = uy * side, ny = -ux * side, at = (along: number, aside: number): [number, number] => [ax + ux * along + nx * aside, ay + uy * along + ny * aside], heading = Math.atan2(ux, uy);
          if (!plan.alpine) {
            const pieces = Math.max(1, Math.round(long / 5)), piece = long / pieces;
            for (let k = 0; k < pieces; k++) { const [x, y] = at((k + 0.5) * piece, half + 0.13); if (!onRoad(x, y, -0.2) && !taken.at(x, y) && !close(near, x, y, 1.2)) out.kerb.push(x, y, heading, piece + 0.02, random()); }
          }
          for (; next < long; next += 7 + 9 * random()) {
            const pick = random(), [x, y] = at(next, half + 1.0);
            if (!free(x, y, 0.8) || onRoad(x, y, 0.5) || close(near, x, y, 1.5)) continue;
            // They face the houses, or stand along the kerb.
            const inward = Math.atan2(nx, ny);
            if (pick < 0.16) out.bin.push(x, y, inward, 1, random());
            else if (pick < 0.32 && kind < 4 && free(...at(next, half + 1.7), 0.6) && !onRoad(...at(next, half + 1.25), 0.4)) out.bench.push(...at(next, half + 1.25), inward, 1, random());
            else if (pick < 0.42) out.bicycles.push(...at(next, half + 1.15), inward, 1, random());
            else if (pick < 0.62) for (let k = -1; k <= 1; k++) { const post = at(next + k * 1.6, half + 0.55); if (!onRoad(...post, 0.3) && !taken.at(...post)) out.bollard.push(...post, heading, 1, random()); }
          }
          next -= long;
          // No cars are left standing in a village without any.
          if (kind < 3 || plan.alpine || (kind === 4 && side < 0)) continue;
          for (; park < long; park += 5.9 + (random() < 0.4 ? 6 * random() : 0)) {
            const [x, y] = at(park, half + 0.25);
            if (random() < 0.30 || close(corners, x, y, 9) || close(near, x, y, 4) || !free(x, y, 1.2) || [-2.3, 2.3].some((v) => { const [a, b] = at(park + v, half + 0.9); return taken.at(a, b) || onRoad(a, b, 0.1); })) continue;
            out.parked.push(x, y, heading + (side * flow > 0 ? 0 : Math.PI), 4.3 + 0.5 * random(), random());
          }
          park -= long;
        }
      }
    }
    if (!plan.alpine) plan.buildings.forEach(([top, base, kind, , , rings], index) => {
      if (base || kind === 5 || gone.has(index) || top * unit < 7 || random() > 0.62) return;
      const outer = unpackLine(rings[0], unit);
      if (Math.hypot(outer[0], outer[1]) > reach) return;
      let area = 0;
      for (let i = 0; i < outer.length; i += 2) { const j = (i + 2) % outer.length; area += outer[i] * outer[j + 1] - outer[j] * outer[i + 1]; }
      const way = Math.sign(area) || 1, dye = random();
      for (let i = 0; i < outer.length; i += 2) {
        const j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], long = Math.hypot(dx, dy);
        if (long < 5) continue;
        const nx = dy / long * way, ny = -dx / long * way;
        if (!onRoad((outer[i] + outer[j]) / 2 + nx * 7, (outer[i + 1] + outer[j + 1]) / 2 + ny * 7, 2)) continue;
        // The bays of the shop fronts in cityFacade.ts: 4.4 m along (-n.y, n.x).
        const ax = -ny, ay = nx, from = outer[i] * ax + outer[i + 1] * ay, to = outer[j] * ax + outer[j + 1] * ay, level = outer[i] * nx + outer[i + 1] * ny;
        for (let bay = Math.ceil(Math.min(from, to) / 4.4); (bay + 1) * 4.4 <= Math.max(from, to); bay++) {
          if (random() > 0.5) continue;
          const s = (bay + 0.5) * 4.4, x = nx * level + ax * s, y = ny * level + ay * s, heading = Math.atan2(nx, ny);
          if (taken.at(x + nx * 1.8, y + ny * 1.8) || onRoad(x + nx * 1.4, y + ny * 1.4, 0.2)) continue;
          out.awning.push(x + nx * 0.03, y + ny * 0.03, heading, 3.9, dye);
          const extra = random(), clear = !onRoad(x + nx * 2.6, y + ny * 2.6, 0.3) && !taken.at(x + nx * 2.4, y + ny * 2.4);
          if (extra < 0.30 && clear) for (const v of [-1, 1]) out.cafe.push(x + nx * 1.0 + ax * v * 1.05, y + ny * 1.0 + ay * v * 1.05, heading + 0.3 * (random() - 0.5), 1, random());
          else if (extra < 0.55) for (const v of [-1.6, 1.6]) out.planter.push(x + nx * 0.45 + ax * v, y + ny * 0.45 + ay * v, heading, 1, random());
        }
      }
    });
  }
  return Object.fromEntries(THINGS.map((thing) => [thing, Float32Array.from(out[thing])])) as StreetSet;
}
