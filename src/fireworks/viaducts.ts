import type { Point3 } from "./cityMesh.ts";
import { roadWidth, unpackLine, type CityPlan } from "./cityPlan.ts";
import type { Surface } from "./landmarks/shape.ts";

/** Roads that stand above the ground (scripts/city/viaducts.py): decks with parapets and lamps, on piers where there is room beneath, on banks where they come down. */
export interface RaisedRoad { kind: number; width: number; points: number[]; /** Metres, one per corner. */ heights: number[] }
export interface ViaductFace { points: Point3[]; surface: Surface }

const kept = new WeakMap<CityPlan, RaisedRoad[]>();
export function raisedRoads(plan: CityPlan): RaisedRoad[] {
  let roads = kept.get(plan);
  if (!roads) kept.set(plan, roads = (plan.raised ?? []).map(([kind, lanes, line, heights]) => ({ kind, width: roadWidth(kind, lanes), points: unpackLine(line, plan.unit), heights: heights.map((v) => v * plan.unit) })));
  return roads;
}

const CELL_M = 40;
/** What decks lie over a place, `margin` metres beside them included: the heights of their roads, and which. */
export function decksOver(roads: readonly RaisedRoad[]): (x: number, y: number, margin?: number) => { road: number; z: number }[] {
  const cells = new Map<number, number[]>(), key = (a: number, b: number) => (a + 4_096) * 8_192 + b + 4_096;
  roads.forEach(({ points, width }, road) => {
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [ax, ay, bx, by] = points.slice(i, i + 4), pad = width / 2 + 6;
      for (let a = Math.floor((Math.min(ax, bx) - pad) / CELL_M); a <= Math.floor((Math.max(ax, bx) + pad) / CELL_M); a++) for (let b = Math.floor((Math.min(ay, by) - pad) / CELL_M); b <= Math.floor((Math.max(ay, by) + pad) / CELL_M); b++) {
        const list = cells.get(key(a, b));
        if (list) list.push(road, i); else cells.set(key(a, b), [road, i]);
      }
    }
  });
  return (x, y, margin = 0) => {
    const out: { road: number; z: number }[] = [], list = cells.get(key(Math.floor(x / CELL_M), Math.floor(y / CELL_M))) ?? [];
    for (let k = 0; k < list.length; k += 2) {
      const { points, heights, width } = roads[list[k]], i = list[k + 1], ux = points[i + 2] - points[i], uy = points[i + 3] - points[i + 1], square = ux * ux + uy * uy;
      const t = square ? Math.min(1, Math.max(0, ((x - points[i]) * ux + (y - points[i + 1]) * uy) / square)) : 0;
      if (Math.hypot(x - points[i] - ux * t, y - points[i + 1] - uy * t) < width / 2 + margin) out.push({ road: list[k], z: heights[i / 2] + (heights[i / 2 + 1] - heights[i / 2]) * t });
    }
    return out;
  };
}

/** Corners beside a road's line, `aside` metres to its right, joined at the bends. */
function beside({ points }: RaisedRoad, aside: number): [number, number][] {
  const count = points.length / 2;
  const way = (i: number) => { const x = points[i * 2 + 2] - points[i * 2], y = points[i * 2 + 3] - points[i * 2 + 1], long = Math.hypot(x, y) || 1; return [x / long, y / long]; };
  return Array.from({ length: count }, (_, i): [number, number] => {
    const [ax, ay] = way(Math.max(0, i - 1)), [bx, by] = way(Math.min(count - 2, i)), mx = ax + bx, my = ay + by, long = Math.hypot(mx, my) || 1, x = mx / long, y = my / long;
    const far = aside / Math.max(0.6, x * bx + y * by);
    return [points[i * 2] + y * far, points[i * 2 + 1] - x * far];
  });
}

/** Thickness of a deck, height and breadth of its parapets, metres; lower than the third it stands on a bank. */
const DECK_M = 1.2, PARAPET_M = 0.95, RAIL_M = 0.35, BANK_M = 3.4, PIER_EVERY_M = 28, LAMP_EVERY_M = 36;

/** `clear`: whether a place on the ground is free of carriageways, for the piers. */
export function viaductFaces(plan: CityPlan, clear: (x: number, y: number) => boolean): ViaductFace[] {
  const roads = raisedRoads(plan), over = decksOver(roads), faces: ViaductFace[] = [];
  const add = (surface: Surface, ...points: Point3[]) => { faces.push({ points, surface }); };
  /** Another deck goes on beside this one here: no parapet between them. */
  const joined = (road: number, x: number, y: number, z: number) => over(x, y, -0.4).some((deck) => deck.road !== road && Math.abs(deck.z - z) < 1.6);
  const post = (x: number, y: number, r: number, low: number, high: number, surface: Surface) => {
    const ring = Array.from({ length: 8 }, (_, i) => [x + r * Math.cos(i * Math.PI / 4), y + r * Math.sin(i * Math.PI / 4)]);
    ring.forEach((a, i) => { const b = ring[(i + 1) % 8]; add(surface, [a[0], a[1], low], [b[0], b[1], low], [b[0], b[1], high], [a[0], a[1], high]); });
  };
  roads.forEach((road, index) => {
    const { points, heights, width, kind } = road, half = width / 2, edge = half + RAIL_M;
    const [right, left, inRight, inLeft] = [edge, -edge, half, -half].map((aside) => beside(road, aside));
    let toPier = PIER_EVERY_M / 2, toLamp = LAMP_EVERY_M / 3, lampSide = 1;
    for (let i = 0; i + 1 < heights.length; i++) {
      const [z, w] = [heights[i], heights[i + 1]], ax = points[i * 2], ay = points[i * 2 + 1], dx = points[i * 2 + 2] - ax, dy = points[i * 2 + 3] - ay, long = Math.hypot(dx, dy);
      if (long < 0.05) continue;
      const at = ([x, y]: [number, number], h: number): Point3 => [x, y, Math.max(0, h)], bank = Math.min(z, w) < BANK_M, [lowA, lowB] = bank ? [0, 0] : [z - DECK_M, w - DECK_M];
      // The surface, seen from above counter-clockwise: right, on, left, back.
      const up = 0.04;
      add("asphalt", at(right[i], z + up), at(right[i + 1], w + up), at(left[i + 1], w + up), at(left[i], z + up));
      if (!bank) add("granite", at(left[i], lowA), at(left[i + 1], lowB), at(right[i + 1], lowB), at(right[i], lowA));
      const mx = ax + dx / 2, my = ay + dy / 2, mz = (z + w) / 2;
      for (const side of [1, -1]) {
        const outer = side > 0 ? right : left, inner = side > 0 ? inRight : inLeft, [a, b] = side > 0 ? [i, i + 1] : [i + 1, i], h = (k: number) => k === i ? z : w, low = (k: number) => k === i ? lowA : lowB;
        const open = joined(index, mx + side * dy / long * edge, my - side * dx / long * edge, mz), top = open ? up : PARAPET_M;
        add("granite", at(outer[a], low(a)), at(outer[b], low(b)), at(outer[b], h(b) + top), at(outer[a], h(a) + top));
        if (open) continue;
        add("granite", at(inner[b], h(b)), at(inner[a], h(a)), at(inner[a], h(a) + top), at(inner[b], h(b) + top));
        add("granite", at(outer[a], h(a) + top), at(outer[b], h(b) + top), at(inner[b], h(b) + top), at(inner[a], h(a) + top));
      }
      // Lines: broken ones between the lanes, one along either edge.
      if (kind < 4) {
        const count = Math.max(2, Math.round(width / 3.4)), stripe = (aside: number, from: number, to: number, wide: number) => {
          const spot = (s: number, d: number): Point3 => [ax + dx * s + dy / long * d, ay + dy * s - dx / long * d, z + (w - z) * s + 0.12];
          add("marble", spot(from, aside + wide), spot(to, aside + wide), spot(to, aside - wide), spot(from, aside - wide));
        };
        for (let lane = 1; lane < count; lane++) stripe(lane * width / count - half, 0.2, Math.min(0.75, 0.2 + 6 / long), 0.09);
        for (const side of [-1, 1]) stripe(side * (half - 0.5), 0, 1, 0.08);
      }
      for (; toPier < long; toPier += PIER_EVERY_M) {
        const s = toPier / long, x = ax + dx * s, y = ay + dy * s, h = z + (w - z) * s, cap = h - DECK_M;
        if (h < BANK_M + 1) continue;
        const spots = width > 11 ? [-width * 0.27, width * 0.27] : [0], radius = width > 11 ? 0.8 : 0.95;
        for (const d of spots) {
          const px = x + dy / long * d, py = y - dx / long * d;
          if (!clear(px, py) || over(px, py, radius + 0.3).some((deck) => deck.road !== index && deck.z < h - 2.5)) continue;
          post(px, py, radius, 0, cap, "granite");
        }
      }
      toPier -= long;
      for (; toLamp < long; toLamp += LAMP_EVERY_M, lampSide = -lampSide) {
        const s = toLamp / long, side = width > 11 ? lampSide : 1, ex = side * dy / long, ey = -side * dx / long, x = ax + dx * s + ex * edge, y = ay + dy * s + ey * edge, h = z + (w - z) * s;
        // Nor where another deck passes over.
        if (h < 1.5 || joined(index, x, y, h) || over(x, y, 1).some((deck) => deck.z > h + 2)) continue;
        const pole = 0.09, u = [dx / long * pole, dy / long * pole], v = [ex * pole, ey * pole], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [x + p * u[0] + q * v[0], y + p * u[1] + q * v[1]]);
        const turn = side > 0 ? [...ring].reverse() : ring;
        turn.forEach((a, k) => { const b = turn[(k + 1) % 4]; add("steel", [a[0], a[1], h], [b[0], b[1], h], [b[0], b[1], h + 8.5], [a[0], a[1], h + 8.5]); });
        // The lantern on its arm over the road.
        const [ix, iy] = [x - ex * 1.6, y - ey * 1.6], [ox, oy] = [x - ex * 0.1, y - ey * 0.1], [tx, ty] = [dx / long * 0.2, dy / long * 0.2], quad: Point3[] = [[ix - tx, iy - ty, h + 8.5], [ix + tx, iy + ty, h + 8.5], [ox + tx, oy + ty, h + 8.5], [ox - tx, oy - ty, h + 8.5]];
        add("lamp", ...quad); add("lamp", ...[...quad].reverse());
      }
      toLamp -= long;
    }
  });
  return faces;
}

/** Their decks as buildings are in a plan, for the shadows. */
export function deckBlocks(plan: CityPlan): CityPlan["buildings"] {
  return raisedRoads(plan).flatMap((road) => {
    const right = beside(road, road.width / 2 + RAIL_M), left = beside(road, -road.width / 2 - RAIL_M);
    return road.heights.slice(1).map((next, i): CityPlan["buildings"][number] => {
      const z = (road.heights[i] + next) / 2, ring: number[] = [];
      let x = 0, y = 0;
      for (const [a, b] of [right[i], right[i + 1], left[i + 1], left[i]]) { ring.push((a - x) / plan.unit, (b - y) / plan.unit); x = a; y = b; }
      return [(z + PARAPET_M) / plan.unit, z < BANK_M ? 0 : (z - DECK_M) / plan.unit, 2, 0, 0, [ring]];
    });
  });
}
