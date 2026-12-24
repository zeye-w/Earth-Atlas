import { landmarkBlocks } from "./cityMesh.ts";
import { unpackLine, type CityPlan } from "./cityPlan.ts";
import { onRoof } from "./cityRoofs.ts";

/**
 * The loud part of a feast (cityFestival.ts): which buildings carry pictures
 * of light on their walls, which are tied up as presents, and which wear a
 * hat or a figure on the roof. All of it is made up.
 */
export interface FestiveTowers {
  /** Pictures on walls, seven numbers each: middle, heading along the wall, width, height, height of the lower edge, and a number from 0 to 1 that is the same all round a building. */
  screens: Float32Array;
  /** Presents: middle, heading of the length, width, length, height. */
  presents: Float32Array;
  /** Roofs for a hat: middle, heading, how wide it may be, height of the roof. */
  hats: Float32Array;
  /** Broad low roofs for a figure: the same. */
  figures: Float32Array;
}

const CELL_M = 4, REACH_M = 2_300, SCREEN_TOP_M = 58;
const chance = (x: number, y: number) => { const v = Math.sin(x * 78.233 + y * 12.9898) * 43758.5453; return v - Math.floor(v); };

interface Box { x: number; y: number; heading: number; wide: number; long: number; fill: number }
/** The rectangle along an outline's longest side. */
export function boxAround(outer: readonly number[]): Box {
  let ux = 1, uy = 0, longest = 0, area = 0;
  for (let i = 0; i < outer.length; i += 2) {
    const j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], length = Math.hypot(dx, dy);
    area += (outer[i] * outer[j + 1] - outer[j] * outer[i + 1]) / 2;
    if (length > longest) { longest = length; ux = dx / length; uy = dy / length; }
  }
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (let i = 0; i < outer.length; i += 2) {
    const a = outer[i] * ux + outer[i + 1] * uy, b = outer[i + 1] * ux - outer[i] * uy;
    west = Math.min(west, a); east = Math.max(east, a); south = Math.min(south, b); north = Math.max(north, b);
  }
  const a = (west + east) / 2, b = (south + north) / 2;
  return { x: a * ux - b * uy, y: a * uy + b * ux, heading: Math.atan2(ux, uy), long: east - west, wide: north - south, fill: Math.abs(area) / Math.max(1, (east - west) * (north - south)) };
}

export function festiveTowers(plan: CityPlan, spot: { x: number; y: number }, limits = { towers: 90, presents: 70, hats: 34, figures: 16 }): FestiveTowers {
  const half = Math.min(plan.half, REACH_M + 200), side = Math.ceil(2 * half / CELL_M), tops = new Float32Array(side * side), gone = landmarkBlocks(plan);
  const cell = (v: number) => Math.floor((v + half) / CELL_M);
  const blocks = plan.buildings.map(([top, base, kind, roof, , rings], index) => ({ top: top * plan.unit, base: base * plan.unit, kind, roof, index, rings })).filter(({ top }) => top >= 8).map((block) => ({ ...block, rings: block.rings.map((ring) => unpackLine(ring, plan.unit)) }));
  for (const { top, rings } of blocks) {
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (let i = 0; i < rings[0].length; i += 2) { west = Math.min(west, rings[0][i]); east = Math.max(east, rings[0][i]); south = Math.min(south, rings[0][i + 1]); north = Math.max(north, rings[0][i + 1]); }
    if (east < -half || west > half || north < -half || south > half) continue;
    for (let r = Math.max(0, cell(south)); r <= Math.min(side - 1, cell(north)); r++) for (let c = Math.max(0, cell(west)); c <= Math.min(side - 1, cell(east)); c++) {
      const i = r * side + c;
      if (tops[i] < top && onRoof(rings, (c + 0.5) * CELL_M - half, (r + 0.5) * CELL_M - half)) tops[i] = top;
    }
  }
  const topAt = (x: number, y: number) => { const c = cell(x), r = cell(y); return c < 0 || r < 0 || c >= side || r >= side ? 0 : tops[r * side + c]; };
  /** Nothing higher stands on it, and it covers these places itself. */
  const bare = ({ x, y, heading }: Box, wide: number, long: number, top: number) => {
    const ax = Math.sin(heading), ay = Math.cos(heading);
    for (const s of [-0.42, 0, 0.42]) for (const t of [-0.42, 0, 0.42]) if (Math.abs(topAt(x + ax * long * s + ay * wide * t, y + ay * long * s - ax * wide * t) - top) > 1.5) return false;
    return true;
  };
  const screens: number[] = [], presents: number[] = [], hats: number[] = [], figures: number[] = [];
  const taken: Array<[number, number, string]> = [], apart = (x: number, y: number, what: string, metres: number) => taken.every(([u, v, w]) => w !== what || Math.hypot(u - x, v - y) > metres);
  let towers = 0;
  const near = blocks.filter(({ index, kind, roof, rings }) => !gone.has(index) && kind !== 5 && kind !== 4 && !roof && Math.hypot(rings[0][0], rings[0][1]) < REACH_M)
    .map((block) => ({ ...block, box: boxAround(block.rings[0]) }))
    // The highest first, those near the market before others.
    .map((block) => ({ ...block, worth: Math.min(block.top, 260) - Math.min(Math.hypot(block.box.x - spot.x, block.box.y - spot.y), Math.hypot(block.box.x, block.box.y)) / 9 })).sort((a, b) => b.worth - a.worth);
  for (const { top, base, rings, box } of near) {
    const outer = rings[0], random = chance(Math.round(box.x), Math.round(box.y)), small = Math.min(box.wide, box.long);
    // A hat on a tower that ends in a plain roof.
    if (top > 62 && small > 13 && random < 0.42 && hats.length < limits.hats * 5 && apart(box.x, box.y, "hat", 210) && box.fill > 0.6 && bare(box, small, small, top)) { hats.push(box.x, box.y, box.heading, Math.min(small, 58), top); taken.push([box.x, box.y, "hat"]); }
    if (base < 1 && top > 17 && top < 170 && small > 13 && box.long < 95 && box.fill > 0.88 && outer.length <= 16 && random > 0.5 && presents.length < limits.presents * 6 && apart(box.x, box.y, "present", 125) && bare(box, box.wide, box.long, top)) {
      presents.push(box.x, box.y, box.heading, box.wide, box.long, top); taken.push([box.x, box.y, "present"]);
      continue;
    }
    if (top < 60 && small > 26 && box.fill > 0.75 && figures.length < limits.figures * 5 && Math.hypot(box.x - spot.x, box.y - spot.y) < 1_100 && apart(box.x, box.y, "figure", 190) && bare(box, small, small, top)) { figures.push(box.x, box.y, box.heading, Math.min(small, 40), top); taken.push([box.x, box.y, "figure"]); }
    if (top < SCREEN_TOP_M || towers >= limits.towers || random > 0.80) continue;
    let area = 0;
    for (let i = 0; i < outer.length; i += 2) { const j = (i + 2) % outer.length; area += outer[i] * outer[j + 1] - outer[j] * outer[i + 1]; }
    let walls = 0;
    for (let i = 0; i < outer.length; i += 2) {
      const j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], long = Math.hypot(dx, dy);
      if (long < 13) continue;
      const nx = dy / long * Math.sign(area), ny = -dx / long * Math.sign(area), x = (outer[i] + outer[j]) / 2, y = (outer[i + 1] + outer[j + 1]) / 2;
      // Down to the roofs in front of it.
      let low = Math.max(base, 6);
      for (const t of [-0.35, 0, 0.35]) for (const out of [5, 9]) low = Math.max(low, topAt(x + dx * t + nx * out, y + dy * t + ny * out) + 2);
      if (top - low < 26) continue;
      screens.push(x + nx * 0.5, y + ny * 0.5, Math.atan2(dx * Math.sign(area), dy * Math.sign(area)), long - 0.8, top - low - 1.5, low, chance(Math.round(box.x) + 3, Math.round(box.y)));
      walls++;
    }
    if (walls) towers++;
  }
  return { screens: Float32Array.from(screens), presents: Float32Array.from(presents), hats: Float32Array.from(hats), figures: Float32Array.from(figures) };
}
