import { raisedRoads } from "./viaducts.ts";
import { AreaGrid } from "./cityFurniture.ts";
import { landmarkBlocks, landmarkFaces } from "./cityMesh.ts";
import { roadWidth, unpackLine, type CityPlan } from "./cityPlan.ts";

/** Where nobody can stand in a city, one bit per cell: in water (but on its bridges), in houses, against the feet of landmarks. */
export interface WalkGrid { bits: Uint8Array; half: number; cell: number }
export const WALK_REACH_M = 2_400;
/** What hangs higher than this one walks under. */
const HEADROOM_M = 2.6;
/** Lower than this a viaduct stands on a bank (viaducts.ts). */
const BANK_CLEAR_M = 3.4;

export function walkGrid(plan: CityPlan, half = Math.min(plan.half, WALK_REACH_M + 20), cell = 1): WalkGrid {
  const grid = new AreaGrid(half, cell), { unit } = plan, near = (points: readonly number[]) => { for (let i = 0; i < points.length; i += 2) if (Math.abs(points[i]) < half && Math.abs(points[i + 1]) < half) return true; return false; };
  for (const rings of plan.water) grid.fill(rings.map((ring) => unpackLine(ring, unit)));
  for (const [kind, lanes, packed] of plan.roads) {
    const points = unpackLine(packed, unit), wide = Math.max(3, roadWidth(kind, lanes)) / 2 + 0.5;
    if (!near(points)) continue;
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [ax, ay, bx, by] = points.slice(i, i + 4), long = Math.hypot(bx - ax, by - ay);
      if (long < 0.1) continue;
      const u = (bx - ax) / long * wide, v = (by - ay) / long * wide;
      // A little beyond both ends, so that bends stay whole.
      grid.fill([[ax - u - v, ay - v + u, bx + u - v, by + v + u, bx + u + v, by + v - u, ax - u + v, ay - v - u]], 0);
    }
  }
  const gone = landmarkBlocks(plan);
  plan.buildings.forEach(([, base, kind, , , rings], index) => {
    if (kind === 5 || gone.has(index) || base * unit > HEADROOM_M) return;
    grid.fill(rings.map((ring) => unpackLine(ring, unit)));
    // Its walls too: a thin one may pass between the middles of two cells.
    for (const ring of rings) { const points = unpackLine(ring, unit); for (let i = 0; i < points.length; i += 2) { const j = (i + 2) % points.length; grid.line(points[i], points[i + 1], points[j], points[j + 1]); } }
  });
  // Nor under a viaduct where it comes down: walls, then too little room.
  for (const { points, heights, width } of raisedRoads(plan)) for (let i = 0; i + 3 < points.length; i += 2) {
    if (Math.min(heights[i / 2], heights[i / 2 + 1]) > BANK_CLEAR_M) continue;
    const [ax, ay, bx, by] = points.slice(i, i + 4), long = Math.hypot(bx - ax, by - ay), wide = width / 2 + 0.5;
    if (long < 0.05 || Math.hypot(ax, ay) > half * 1.4) continue;
    const u = (bx - ax) / long * wide, v = (by - ay) / long * wide;
    grid.fill([[ax + v, ay - u, bx + v, by - u, bx - v, by + u, ax - v, ay + u]]);
  }
  // Landmarks are cut at the height of the hips.
  for (const { points } of landmarkFaces(plan)) for (const level of [0.4, 1.3]) {
    const cut: number[][] = [];
    points.forEach((a, i) => { const b = points[(i + 1) % points.length]; if ((a[2] < level) !== (b[2] < level)) { const t = (level - a[2]) / (b[2] - a[2]); cut.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
    for (let i = 0; i + 1 < cut.length; i += 2) grid.line(cut[i][0], cut[i][1], cut[i + 1][0], cut[i + 1][1]);
  }
  const bits = new Uint8Array(Math.ceil(grid.cells.length / 8));
  for (let i = 0; i < grid.cells.length; i++) if (grid.cells[i]) bits[i >> 3] |= 1 << (i & 7);
  return { bits, half, cell };
}
