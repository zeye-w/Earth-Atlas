import { decksOver, raisedRoads } from "./viaducts.ts";
import { roadWidth, unpackLine, type CityPlan } from "./cityPlan.ts";

/**
 * Where lamps stand and boats lie in a city's plan. Illustrative: neither is
 * mapped. Without a canvas, so that it runs anywhere.
 */

/** Which cells of a grid over the plan lie inside outlines (each a ring with holes). */
export class AreaGrid {
  readonly side: number;
  readonly cells: Uint8Array;
  private readonly half: number;
  private readonly cell: number;
  constructor(half: number, cell: number) { this.half = half; this.cell = cell; this.side = Math.ceil(2 * half / cell); this.cells = new Uint8Array(this.side * this.side); }

  fill(rings: readonly number[][], value = 1): void {
    const { half, cell, side } = this;
    let south = Infinity, north = -Infinity;
    for (let i = 1; i < rings[0].length; i += 2) { south = Math.min(south, rings[0][i]); north = Math.max(north, rings[0][i]); }
    const from = Math.max(0, Math.ceil((south + half) / cell - 0.5)), to = Math.min(side - 1, Math.floor((north + half) / cell - 0.5));
    if (to < from) return;
    // For each row through cell middles, where outlines cross it.
    const crossed: number[][] = Array.from({ length: to - from + 1 }, () => []);
    for (const ring of rings) for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length, ax = ring[i], ay = (ring[i + 1] + half) / cell - 0.5, bx = ring[j], by = (ring[j + 1] + half) / cell - 0.5;
      const low = Math.max(from, Math.ceil(Math.min(ay, by))), high = Math.min(to, Math.ceil(Math.max(ay, by)) - 1);
      for (let row = low; row <= high; row++) crossed[row - from].push(ax + (bx - ax) * (row - ay) / (by - ay));
    }
    crossed.forEach((places, k) => {
      places.sort((a, b) => a - b);
      for (let i = 0; i + 1 < places.length; i += 2) {
        const first = Math.max(0, Math.ceil((places[i] + half) / cell - 0.5)), last = Math.min(side - 1, Math.floor((places[i + 1] + half) / cell - 0.5));
        if (last >= first) this.cells.fill(value, (from + k) * side + first, (from + k) * side + last + 1);
      }
    });
  }

  /** Every cell a line passes through. */
  line(ax: number, ay: number, bx: number, by: number): void {
    const { half, cell, side } = this, steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / cell * 2.5));
    for (let i = 0; i <= steps; i++) {
      const column = Math.floor((ax + (bx - ax) * i / steps + half) / cell), row = Math.floor((ay + (by - ay) * i / steps + half) / cell);
      if (column >= 0 && row >= 0 && column < side && row < side) this.cells[row * side + column] = 1;
    }
  }

  at(x: number, y: number): boolean {
    const column = Math.floor((x + this.half) / this.cell), row = Math.floor((y + this.half) / this.cell);
    return column >= 0 && row >= 0 && column < this.side && row < this.side && this.cells[row * this.side + column] === 1;
  }
}

const ROAD_CELL_M = 40;
/** Whether a point is on, or within `margin` metres of, any road. */
export function roadCheck(plan: CityPlan, reach: number): (x: number, y: number, margin: number) => boolean {
  const cells = new Map<number, number[]>(), key = (column: number, row: number) => (column + 1000) * 2000 + row + 1000;
  for (const [kind, lanes, packed] of plan.roads) {
    const points = unpackLine(packed, plan.unit), half = roadWidth(kind, lanes) / 2, pad = half + 26;
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [ax, ay, bx, by] = points.slice(i, i + 4);
      if (Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)) > reach + 400) continue;
      for (let column = Math.floor((Math.min(ax, bx) - pad) / ROAD_CELL_M); column <= Math.floor((Math.max(ax, bx) + pad) / ROAD_CELL_M); column++)
        for (let row = Math.floor((Math.min(ay, by) - pad) / ROAD_CELL_M); row <= Math.floor((Math.max(ay, by) + pad) / ROAD_CELL_M); row++) {
          const list = cells.get(key(column, row));
          if (list) list.push(ax, ay, bx, by, half); else cells.set(key(column, row), [ax, ay, bx, by, half]);
        }
    }
  }
  return (x, y, margin) => {
    const list = cells.get(key(Math.floor(x / ROAD_CELL_M), Math.floor(y / ROAD_CELL_M)));
    if (!list) return false;
    for (let i = 0; i < list.length; i += 5) {
      const ax = list[i], ay = list[i + 1], ux = list[i + 2] - ax, uy = list[i + 3] - ay, square = ux * ux + uy * uy;
      const t = square ? Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy) / square)) : 0, dx = x - ax - ux * t, dy = y - ay - uy * t, near = list[i + 4] + margin;
      if (dx * dx + dy * dy < near * near) return true;
    }
    return false;
  };
}

const LAMP_EVERY_M = 32, LAMP_ASIDE_M = 0.8;

/**
 * Street lamps, nearest to the centre first: x, y (metres east and north) and
 * the way the arm points, over the road, in radians clockwise from north.
 */
export function lampPlaces(plan: CityPlan, limit: number, reach: number): Float32Array {
  if (plan.ground) return new Float32Array();
  const taken = new AreaGrid(Math.min(plan.half, reach + 50), 2), onRoad = roadCheck(plan, reach);
  for (const rings of plan.water) taken.fill(rings.map((ring) => unpackLine(ring, plan.unit)));
  for (const [, base, , , , rings] of plan.buildings) if (base < 16) taken.fill([unpackLine(rings[0], plan.unit)]);
  const lamps: Array<[number, number, number, number]> = [], cells = new Map<string, Array<[number, number]>>();
  const under = decksOver(raisedRoads(plan));
  const crowded = (x: number, y: number) => {
    if (under(x, y, 2).length) return true;
    for (const dx of [-14, 0, 14]) for (const dy of [-14, 0, 14]) for (const [a, b] of cells.get(Math.floor((x + dx) / 14) + "," + Math.floor((y + dy) / 14)) ?? []) if (Math.hypot(a - x, b - y) < 14) return true;
    return false;
  };
  // Main streets first: where two come close, theirs stay.
  const roads = plan.roads.filter(([kind]) => kind >= 1 && kind <= 4).sort((a, b) => a[0] - b[0]);
  for (const [kind, lanes, packed] of roads) {
    const points = unpackLine(packed, plan.unit), aside = roadWidth(kind, lanes) / 2 + LAMP_ASIDE_M;
    let next = LAMP_EVERY_M / 3, side = 1;
    for (let i = 0; i + 3 < points.length; i += 2) {
      const dx = points[i + 2] - points[i], dy = points[i + 3] - points[i + 1], length = Math.hypot(dx, dy);
      if (length < 0.1) continue;
      for (; next < length; next += LAMP_EVERY_M, side = -side) {
        // Right of the line for side 1.
        const nx = side * dy / length, ny = -side * dx / length, x = points[i] + dx / length * next + nx * aside, y = points[i + 1] + dy / length * next + ny * aside, away = Math.hypot(x, y);
        if (away > reach || onRoad(x, y, LAMP_ASIDE_M - 0.3) || taken.at(x, y) || crowded(x, y)) continue;
        lamps.push([x, y, Math.atan2(-nx, -ny), away]);
        const cell = Math.floor(x / 14) + "," + Math.floor(y / 14), list = cells.get(cell);
        if (list) list.push([x, y]); else cells.set(cell, [[x, y]]);
      }
      next -= length;
    }
  }
  return Float32Array.from(lamps.sort((a, b) => a[3] - b[3]).slice(0, limit).flatMap(([x, y, heading]) => [x, y, heading]));
}

const WATER_CELL_M = 6, BOAT_CLEAR_M = 25, BOATS_APART_M = 120;

/** Boats on open water: x, y (metres east and north), heading in radians clockwise from north, along the water, and length in metres. */
export function boatPlaces(plan: CityPlan, limit: number, reach: number): Float32Array {
  if (plan.ground || !plan.water.length) return new Float32Array();
  const water = new AreaGrid(plan.half, WATER_CELL_M), onRoad = roadCheck(plan, reach);
  for (const rings of plan.water) water.fill(rings.map((ring) => unpackLine(ring, plan.unit)));
  const open = (x: number, y: number) => water.at(x, y) && !onRoad(x, y, 0);
  let state = (plan.roads.length * 7919 + plan.buildings.length) >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  const clear = (x: number, y: number, radius: number) => {
    for (const share of [0.5, 1]) for (let i = 0; i < 12; i++) if (!open(x + Math.sin(i * Math.PI / 6) * radius * share, y + Math.cos(i * Math.PI / 6) * radius * share)) return false;
    return open(x, y);
  };
  const boats: number[] = [];
  for (let tries = 0; tries < 60_000 && boats.length < limit * 4; tries++) {
    const x = (random() * 2 - 1) * reach, y = (random() * 2 - 1) * reach;
    if (!water.at(x, y) || Math.hypot(x, y) > reach || !clear(x, y, BOAT_CLEAR_M)) continue;
    let far = true;
    for (let i = 0; i < boats.length; i += 4) far &&= Math.hypot(boats[i] - x, boats[i + 1] - y) >= BOATS_APART_M;
    if (!far) continue;
    // The way the water stretches farthest, both ways together.
    let heading = 0, longest = 0;
    for (let i = 0; i < 18; i++) {
      const angle = i * Math.PI / 18, sin = Math.sin(angle), cos = Math.cos(angle);
      let run = 0;
      for (const way of [-1, 1]) for (let step = 12; step <= 480 && open(x + way * sin * step, y + way * cos * step); step += 12) run += 12;
      if (run > longest) { longest = run; heading = angle; }
    }
    const size = 12 + 33 * random() ** 2, length = longest > 300 ? size : Math.min(size, 20), sin = Math.sin(heading), cos = Math.cos(heading);
    if (![-0.5, 0, 0.5].every((share) => clear(x + sin * length * share, y + cos * length * share, BOAT_CLEAR_M))) continue;
    boats.push(x, y, heading + (random() < 0.5 ? Math.PI : 0), length);
  }
  return Float32Array.from(boats);
}
