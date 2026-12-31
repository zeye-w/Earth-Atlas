import { roadCheck } from "./cityFurniture.ts";
import { viaductFaces } from "./viaducts.ts";
import { eiffelTower } from "./eiffelTower.ts";
import { orientalPearl } from "./orientalPearl.ts";
import earcut from "earcut";
import { unpackLine, type CityPlan } from "./cityPlan.ts";
import { LANDMARKS, landmarksOf, outpostOf, placed, replaces } from "./landmarks/index.ts";
import { MATERIALS, type ModelFace, type Surface } from "./landmarks/shape.ts";
import { footing, groundAt, type Terrain } from "./terrain.ts";
import { styleOf, type CityStyle } from "./cityStyle.ts";
import { drawnIn, onRoof, roofFittings, type Point3 } from "./cityRoofs.ts";
export type { Point3 };

/** Bytes per vertex: x, y (0.1 m, signed), z (0.1 m), building number (16 bits each); normal and tint (8 bits each); how far along its wall and how long that is (0.01 m, 16 bits each; 0 for anything but an upright wall). */
export const VERTEX_BYTES = 16;
/** The city is cut into squares of this side, so that those out of view cost nothing. */
const CHUNK_M = 1_320;
/** What stands on the roofs comes in smaller squares, seen from this near only, and not at the city's edge. */
const FITTINGS_CHUNK_M = 500, FITTINGS_SEEN_M = 1_600, FITTINGS_REACH_M = 2_200;

export interface MeshChunk { fallbackFor?:string; detailFor?:string; vertices: ArrayBuffer; indices: Uint32Array; center: [number, number, number]; radius: number; /** Among mountains: metres to lift each vertex by. */ ground?: Float32Array; /** Drawn only within this distance of the camera, metres. */ reach?: number }

/** Wall tints, by index: curtain walls, masonry, plain towers without windows, and the Oriental Pearl Tower's spheres and concrete. */
export const TINTS = {
  glass: ["#b4c8d8", "#a3bccb", "#c2ced6", "#9fb4c6"],
  /** The last ones: chalets of larch wood, new to old. */
  masonry: ["#ead9c0", "#d3a48d", "#f2ebdf", "#ddd5c8", "#dfc4a4", "#f7f3ea", "#c08a5c", "#9c6a45", "#7a5138",
    // By city (cityStyle.ts): cream limestone; stock brick, red brick, stucco, Portland stone; brownstone and its neighbours; tile and paint.
    "#efe2c8", "#e6d5b4", "#f4ead6", "#cfbd9c", "#b58c7c", "#f5f2ea", "#d3cdbd", "#a98274", "#c3a693", "#97786c", "#eceae5", "#d6d5d2", "#e6d6c8", "#cdd2d2",
    // Painted corrugated iron: red, green, ochre.
    "#b4574a", "#93ad92", "#e0c27a"],
  plain: "#8f8173",
  pearl: ["#a34b68", "#c4c3c0"],
  /** On the roofs (cityRoofs.ts): metal and concrete, wood, a warning light. */
  fittings: ["#c3c4c2", "#8a6248", "#e0453a"],
  /** Pitched roofs of painted corrugated iron (CityStyle.gabled): reds, green, blue, bare and dark. */
  roofs: ["#a8695d", "#80574f", "#748a78", "#76899c", "#b4b7b8", "#83888c", "#606468"],
  /** Surfaces of the landmark models (landmarks/shape.ts), in the order of MATERIALS. */
  landmarks: Object.values(MATERIALS),
} as const;
/** Of walls, in the order of their indices. */
export const WALL_TINTS: readonly string[] = [...TINTS.glass, ...TINTS.masonry];
const PLASTERED = 6;
const GLASS = 0;
/** Tints from here to PLAIN are walls with windows in them. */
export const MASONRY = TINTS.glass.length;
export const PLAIN = MASONRY + TINTS.masonry.length;
/** Tints from here on are not facades. */
export const FITTINGS = PLAIN + 1 + TINTS.pearl.length;
export const ROOFS = FITTINGS + TINTS.fittings.length;
/** Tints from here on are the landmarks'. */
export const LANDMARK_TINTS = ROOFS + TINTS.roofs.length;
const WINDOWED = { glass: GLASS, paleGlass: GLASS + 2, stoneWindows: MASONRY, brickWindows: MASONRY + 1 } as const;
const surfaceTint = (surface: Surface): number => surface in WINDOWED ? WINDOWED[surface as keyof typeof WINDOWED] : LANDMARK_TINTS + Object.keys(MATERIALS).indexOf(surface);
const FITTING_TINT = { metal: FITTINGS, wood: FITTINGS + 1, beacon: FITTINGS + 2 } as const;

const scatter = (n: number) => (Math.imul(n ^ (n >>> 7), 2654435761) >>> 16) & 0xffff;

const TALL_M = 48;
/** Index into TINTS (in the order glass, masonry, plain). `kind` as in build-ground.py: 1 homes, 2 offices and shops, 3 towers and monuments, 4 public and religious. */
export function tintOf(kind: number, height: number, number: number, walls: readonly number[] = [0, 1, 2, 3, 4, 5], glassy = false): number {
  const random = scatter(number + 1);
  if (glassy && kind === 1 && height >= TALL_M && random % 5 < 3) return GLASS + random % TINTS.glass.length;
  if (kind === 3) return PLAIN;
  if (kind !== 1 && kind !== 4 && (height >= 60 || (kind === 2 && height >= 25))) return GLASS + random % TINTS.glass.length;
  if (kind === 4) return MASONRY + [0, 2, 3, 5][random % 4];
  // Tall blocks are of a later time: render, concrete and pale stone.
  if (height >= TALL_M) return MASONRY + [2, 3, 0, 5][random % 4];
  return MASONRY + walls[random % walls.length];
}

class ChunkBuilder {
  private data: DataView;
  private count = 0;
  readonly indices: number[] = [];
  /** Metres to lift the faces that follow by. */
  ground = 0;
  private readonly lifts: number[] = [];
  private low = [Infinity, Infinity, Infinity];
  private high = [-Infinity, -Infinity, -Infinity];

  constructor(bytes = 1 << 20) { this.data = new DataView(new ArrayBuffer(bytes)); }

  /** A flat, convex face, counter-clockwise from outside. */
  face(points: readonly Point3[], number: number, tint: number): void {
    const [a, b, c] = points;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz);
    if (!(length > 1e-6)) return;
    const first = this.vertices(points, nx / length, ny / length, nz / length, number, tint);
    for (let i = 1; i + 1 < points.length; i++) this.indices.push(first, first + i, first + i + 1);
  }

  /** An upright wall between two corners of an outline; its last two points are the upper ones, whose height the shader takes for the wall's (flat varyings come from a triangle's last corner). */
  wall(ax: number, ay: number, bx: number, by: number, from: number, to: number, number: number, tint: number): void {
    const first = this.count;
    this.face([[ax, ay, from], [bx, by, from], [bx, by, to], [ax, ay, to]], number, tint);
    const long = Math.min(65535, Math.round(Math.hypot(bx - ax, by - ay) * 100));
    for (let i = first; i < this.count; i++) { const at = i * VERTEX_BYTES; this.data.setUint16(at + 12, i - first === 1 || i - first === 2 ? long : 0, true); this.data.setUint16(at + 14, long, true); }
  }

  vertices(points: readonly Point3[], nx: number, ny: number, nz: number, number: number, tint: number): number {
    const first = this.count;
    if ((this.count + points.length) * VERTEX_BYTES > this.data.byteLength) {
      const larger = new Uint8Array(Math.max(this.data.byteLength * 2, (this.count + points.length) * VERTEX_BYTES));
      larger.set(new Uint8Array(this.data.buffer));
      this.data = new DataView(larger.buffer);
    }
    for (const point of points) {
      this.lifts.push(this.ground);
      const at = this.count++ * VERTEX_BYTES;
      const short = (value: number) => Math.max(-32767, Math.min(32767, Math.round(value * 10)));
      this.data.setInt16(at, short(point[0]), true);
      this.data.setInt16(at + 2, short(point[1]), true);
      this.data.setUint16(at + 4, Math.max(0, Math.min(65535, Math.round(point[2] * 10))), true);
      this.data.setUint16(at + 6, number & 0xffff, true);
      this.data.setInt8(at + 8, Math.round(nx * 127));
      this.data.setInt8(at + 9, Math.round(ny * 127));
      this.data.setInt8(at + 10, Math.round(nz * 127));
      this.data.setInt8(at + 11, tint);
      for (let i = 0; i < 3; i++) { this.low[i] = Math.min(this.low[i], point[i] + (i === 2 ? this.ground : 0)); this.high[i] = Math.max(this.high[i], point[i] + (i === 2 ? this.ground : 0)); }
    }
    return first;
  }

  finish(): MeshChunk {
    const { low, high, lifts } = this;
    return {
      ...(lifts.some((lift) => lift !== 0) ? { ground: Float32Array.from(lifts) } : {}),
      vertices: this.data.buffer.slice(0, this.count * VERTEX_BYTES) as ArrayBuffer, indices: Uint32Array.from(this.indices),
      center: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2],
      radius: Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 2,
    };
  }
}

export function signedArea(ring: readonly number[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i += 2) { const j = (i + 2) % ring.length; area += ring[i] * ring[j + 1] - ring[j] * ring[i + 1]; }
  return area / 2;
}

function reversed(ring: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = ring.length - 2; i >= 0; i -= 2) out.push(ring[i], ring[i + 1]);
  return out;
}

/** Faces of a roof rising from `eaves` to `top` over a simple outline (counter-clockwise), or null where the outline does not suit the shape. */
function shapedRoof(roof: number, ring: readonly number[], eaves: number, top: number): Point3[][] | null {
  const count = ring.length / 2, at = (i: number, z: number): Point3 => [ring[(i % count) * 2], ring[(i % count) * 2 + 1], z];
  let cx = 0, cy = 0;
  for (let i = 0; i < ring.length; i += 2) { cx += ring[i] / count; cy += ring[i + 1] / count; }
  const edges = Array.from({ length: count }, (_, i) => i);
  if (roof === 1) return edges.map((i) => [at(i, eaves), at(i + 1, eaves), [cx, cy, top]]);
  if (roof === 4 || (roof === 5 && count <= 8)) {
    // Rings drawn in towards the middle: a dome, or a mansard's steep slope and flat top.
    const levels = roof === 4 ? [0, 0.35, 0.7, 1.05, 1.4].map((angle) => [Math.cos(angle), Math.sin(angle) / Math.sin(1.4)]) : [[1, 0], [0.82, 1]];
    const level = (i: number, [scale, rise]: number[]): Point3 => {
      const [x, y] = at(i, 0);
      return [cx + (x - cx) * scale, cy + (y - cy) * scale, eaves + (top - eaves) * rise];
    };
    const faces: Point3[][] = [];
    for (let k = 0; k + 1 < levels.length; k++) for (const i of edges) faces.push([level(i, levels[k]), level(i + 1, levels[k]), level(i + 1, levels[k + 1]), level(i, levels[k + 1])]);
    for (const i of edges) faces.push([level(i, levels.at(-1)!), level(i + 1, levels.at(-1)!), [cx, cy, top]]);
    return faces;
  }
  if ((roof === 2 || roof === 3) && count === 4) {
    const length = (i: number) => Math.hypot(at(i + 1, 0)[0] - at(i, 0)[0], at(i + 1, 0)[1] - at(i, 0)[1]);
    // The ridge runs along the longer sides, which are s and s + 2.
    const s = length(0) + length(2) >= length(1) + length(3) ? 0 : 1;
    const middle = (i: number): [number, number] => [(at(i, 0)[0] + at(i + 1, 0)[0]) / 2, (at(i, 0)[1] + at(i + 1, 0)[1]) / 2];
    const p = middle(s + 3), q = middle(s + 1), long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const inset = roof === 3 ? Math.min(0.42, length(s + 1) / 2 / long) : 0;
    const from: Point3 = [p[0] + (q[0] - p[0]) * inset, p[1] + (q[1] - p[1]) * inset, top], to: Point3 = [q[0] + (p[0] - q[0]) * inset, q[1] + (p[1] - q[1]) * inset, top];
    return [[at(s, eaves), at(s + 1, eaves), to, from], [at(s + 2, eaves), at(s + 3, eaves), from, to], [at(s + 1, eaves), at(s + 2, eaves), to], [at(s + 3, eaves), at(s, eaves), from]];
  }
  return null;
}

/** Wood for most houses in a mountain village, old and new, plaster for the others. */
const chaletTint = (number: number, gabled: boolean): number => { const random = scatter(number + 7) % 100; return MASONRY + (random < (gabled ? 68 : 34) ? PLASTERED + random % 3 : [0, 2, 3, 5][random % 4]); };

const STOREY_M = 3.2, STEEP_M = 3.7;
/** A steep storey under a flat top, set back all round; null for houses without one. The eaves lie on a whole storey, so that the shader knows where its dormers go. */
export function mansardRoof(style: CityStyle, rings: readonly (readonly number[])[], height: number, index: number): { eaves: number; top: number; faces: Point3[][]; lids: number[][] } | null {
  if (height < style.mansardFrom || height > style.mansardTo || (scatter(index + 29) % 1000) / 1000 >= style.mansards || Math.abs(signedArea(rings[0])) < 45) return null;
  const eaves = Math.max(1, Math.round((height - STEEP_M) / STOREY_M)) * STOREY_M, top = eaves + STEEP_M, lids: number[][] = [], faces: Point3[][] = [];
  for (const ring of rings) {
    const line = drawnIn(ring, rings, 1.75);
    if (!line) return null;
    lids.push(line);
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length;
      faces.push([[ring[i], ring[i + 1], eaves], [ring[j], ring[j + 1], eaves], [line[j], line[j + 1], top], [line[i], line[i + 1], top]]);
    }
  }
  // Drawn in too far, an outline would turn over.
  if (signedArea(lids[0]) < 0.35 * signedArea(rings[0])) return null;
  return { eaves, top, faces, lids };
}

const EAVES_M = 1.1;
/** A gabled roof with wide eaves over a small house, whatever its corners; null where the house is large or far from a rectangle. `top`: its ridge; `pitch`: rise per width; `reach`: how far the eaves reach; `room`: walls at least this high, whatever becomes of the ridge. */
export function chaletRoof(outer: readonly number[], top: number, pitch = 0.23, reach = EAVES_M, room = 0): { eaves: number; faces: Point3[][] } | null {
  const area = Math.abs(signedArea(outer));
  let ux = 1, uy = 0, longest = 0;
  for (let i = 0; i < outer.length; i += 2) {
    const j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], length = Math.hypot(dx, dy);
    if (length > longest) { longest = length; ux = dx / length; uy = dy / length; }
  }
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (let i = 0; i < outer.length; i += 2) {
    const a = outer[i] * ux + outer[i + 1] * uy, b = outer[i + 1] * ux - outer[i] * uy;
    west = Math.min(west, a); east = Math.max(east, a); south = Math.min(south, b); north = Math.max(north, b);
  }
  // The ridge along the longer side.
  if (north - south > east - west) { [ux, uy] = [uy, -ux]; [west, east, south, north] = [-north, -south, west, east]; }
  const long = east - west, wide = north - south;
  if (area > 700 || wide > 22 || wide < 2.5 || area / (long * wide) < 0.68) return null;
  if (room) top = Math.max(top, room + Math.min(wide * pitch, 3.2));
  const rise = Math.min(wide * pitch, top * 0.5), eaves = top - rise, slope = rise / (wide / 2), out = Math.min(reach, wide * 0.12), middle = (south + north) / 2;
  const at = (a: number, b: number, z: number): Point3 => [a * ux - b * uy, a * uy + b * ux, z];
  const w = west - out, e = east + out, drop = eaves - out * slope, thick = 0.28, faces: Point3[][] = [];
  const roof = (z: number): Point3[][] => [[at(w, south - out, drop + z), at(e, south - out, drop + z), at(e, middle, top + z), at(w, middle, top + z)], [at(e, north + out, drop + z), at(w, north + out, drop + z), at(w, middle, top + z), at(e, middle, top + z)]];
  const over = roof(thick), under = roof(0);
  faces.push(...over, ...under.map((face) => [...face].reverse()));
  // Its edges, thick with stone slabs, and the walls under both gables.
  over.forEach((face, k) => { const low = under[k]; faces.push([low[0], low[1], face[1], face[0]], [low[1], low[2], face[2], face[1]], [low[3], low[0], face[0], face[3]]); });
  faces.push([at(west, north, eaves), at(west, south, eaves), at(west, middle, top)], [at(east, south, eaves), at(east, north, eaves), at(east, middle, top)]);
  return { eaves, faces };
}

/** Two slopes over a house of four corners and the walls under their ends, no more: there are tens of thousands. The ridge runs along the row where a house is as narrow as those of a terrace, else along the house. */
function slateRoof(outer: readonly number[], top: number): { eaves: number; faces: Point3[][] } | null {
  if (outer.length !== 8) return null;
  const side = (i: number) => Math.hypot(outer[(i + 2) % 8] - outer[i], outer[(i + 3) % 8] - outer[i + 1]), a = (side(0) + side(4)) / 2, b = (side(2) + side(6)) / 2, wide = Math.min(a, b);
  if (Math.abs(side(0) - side(4)) > a * 0.25 || Math.abs(side(2) - side(6)) > b * 0.25 || wide > 14) return null;
  // The gables stand on the sides from corner g to the next, and opposite.
  const terrace = wide < 6.8, g = (a < b) === terrace ? 2 : 0, span = g ? b : a, rise = Math.min(span * 0.33, top * 0.42), eaves = top - rise;
  const at = (i: number, z: number): Point3 => [outer[(i + g) % 8], outer[(i + g + 1) % 8], z], half = (i: number, j: number): Point3 => { const [x, y] = at(i, 0), [u, v] = at(j, 0); return [(x + u) / 2, (y + v) / 2, top]; };
  const p = half(0, 2), q = half(4, 6);
  return { eaves, faces: [[at(2, eaves), at(4, eaves), q, p], [at(6, eaves), at(0, eaves), p, q], [at(0, eaves), at(2, eaves), p], [at(4, eaves), at(6, eaves), q]] };
}

/** The pitched roof of a small house where such are usual, or null. Homes, and houses of unknown use. */
export function gabledRoof({ gabled = 0, look }: CityStyle, outer: readonly number[], top: number, kind: number, index: number): ReturnType<typeof chaletRoof> {
  if (kind > 1 || top > 13 || scatter(index + 77) / 65_536 >= gabled) return null;
  const area = Math.abs(signedArea(outer));
  if (area < 34 || area > 420) return null;
  return look === 3 ? slateRoof(outer, top) : chaletRoof(outer, top, 0.36, 0.45, 2.6);
}
/** Its colour: every house its own; rows built together often share one. */
const roofTint = (index: number): number => ROOFS + [0, 0, 1, 2, 3, 4, 4, 5, 5, 6][scatter(index + 191) % 10];
const upward = ([a, b, c]: Point3[]): number => {
  const x = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return z / (Math.hypot(x, y, z) || 1);
};

/**
 * Number and tint of every building. A part that stands on another one (a
 * skyscraper mapped in stages) looks like the part below it.
 */
export function looksOf(plan: CityPlan): Array<{ number: number; tint: number }> {
  const CELL_M = 60, cells = new Map<string, number[]>(), { walls, glassy } = styleOf(plan);
  const looks = plan.buildings.map(([top, , kind], number) => ({ number, tint: tintOf(kind, top * plan.unit, number, walls, glassy) }));
  const places = plan.buildings.map((building) => {
    const outer = unpackLine(building[5][0], plan.unit);
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (let i = 0; i < outer.length; i += 2) { west = Math.min(west, outer[i]); east = Math.max(east, outer[i]); south = Math.min(south, outer[i + 1]); north = Math.max(north, outer[i + 1]); }
    return { x: (west + east) / 2, y: (south + north) / 2, west, east, south, north };
  });
  const raised = plan.buildings.map((_, i) => i).filter((i) => plan.buildings[i][1] > 0 && plan.buildings[i][2] !== 5);
  if (!raised.length) return looks;
  places.forEach(({ x, y }, i) => {
    const key = Math.floor(x / CELL_M) + "," + Math.floor(y / CELL_M), cell = cells.get(key);
    if (cell) cell.push(i); else cells.set(key, [i]);
  });
  // From the lowest up, so that the look is handed on.
  for (const i of raised.sort((a, b) => plan.buildings[a][1] - plan.buildings[b][1])) {
    const { x, y } = places[i], base = plan.buildings[i][1], cx = Math.floor(x / CELL_M), cy = Math.floor(y / CELL_M);
    let below = -1;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of cells.get((cx + dx) + "," + (cy + dy)) ?? []) {
      const [top, low, kind] = plan.buildings[j], place = places[j];
      if (kind === 5 || low >= base || top < base - 2 || x < place.west || x > place.east || y < place.south || y > place.north) continue;
      if (below < 0 || top > plan.buildings[below][0]) below = j;
    }
    if (below >= 0) looks[i] = looks[below];
  }
  // A tower that stands on a low block is as tall as its last stage: no old brick for it.
  for (const i of raised) {
    const look = looks[i], tall = plan.buildings[i][0] * plan.unit;
    if (tall >= TALL_M && look.tint >= MASONRY && look.tint < PLAIN) look.tint = tintOf(1, tall, look.number);
  }
  return looks;
}

/** Buildings that carry another one on their roof (a tower mapped in stages): no fittings there. */
function stoodOn(plan: CityPlan): Set<number> {
  const CELL_M = 100, cells = new Map<string, { x: number; y: number; base: number }[]>(), out = new Set<number>();
  const boxOf = (ring: readonly number[]) => {
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (let i = 0; i < ring.length; i += 2) { west = Math.min(west, ring[i]); east = Math.max(east, ring[i]); south = Math.min(south, ring[i + 1]); north = Math.max(north, ring[i + 1]); }
    return { west, east, south, north };
  };
  for (const [, base, kind, , , rings] of plan.buildings) {
    if (!base || kind === 5) continue;
    const { west, east, south, north } = boxOf(unpackLine(rings[0], plan.unit)), x = (west + east) / 2, y = (south + north) / 2;
    const key = Math.floor(x / CELL_M) + "," + Math.floor(y / CELL_M), cell = cells.get(key);
    if (cell) cell.push({ x, y, base: base * plan.unit }); else cells.set(key, [{ x, y, base: base * plan.unit }]);
  }
  if (cells.size) plan.buildings.forEach(([top, , , , , rings], index) => {
    const outer = unpackLine(rings[0], plan.unit), { west, east, south, north } = boxOf(outer);
    for (let cx = Math.floor(west / CELL_M); cx <= Math.floor(east / CELL_M); cx++) for (let cy = Math.floor(south / CELL_M); cy <= Math.floor(north / CELL_M); cy++) {
      if (cells.get(cx + "," + cy)?.some(({ x, y, base }) => Math.abs(base - top * plan.unit) <= 2 && onRoof([outer], x, y))) { out.add(index); return; }
    }
  });
  return out;
}

/** Mapped buildings that a landmark's model stands in for. */
export function landmarkBlocks(plan: CityPlan): ReadonlySet<number> {
  const landmarks = landmarksOf(plan), gone = new Set<number>();
  if (landmarks.length) plan.buildings.forEach(([, , kind, , , [outer]], index) => {
    if (kind === 5) return;
    const points = unpackLine(outer, plan.unit), count = points.length / 2;
    let x = 0, y = 0;
    for (let i = 0; i < points.length; i += 2) { x += points[i] / count; y += points[i + 1] / count; }
    if (landmarks.some((landmark) => replaces(landmark, x, y))) gone.add(index);
  });
  return gone;
}
/** All landmark faces of a city, where they stand. */
export const landmarkFaces = (plan: CityPlan): ModelFace[] => landmarksOf(plan).flatMap(placed);

/** All buildings within `reach` metres as meshes ready for the graphics card; `details` adds what stands on their roofs. */
export function buildMesh(plan: CityPlan, reach: number, details = false, terrain: Terrain | null = null, alpine = true): MeshChunk[] {
  const chunks = new Map<string, ChunkBuilder>(), fittings = new Map<string, ChunkBuilder>();
  const looks = looksOf(plan), carrying = details || styleOf(plan).mansards || styleOf(plan).gabled ? stoodOn(plan) : new Set<number>();
  const { longitude = 0, latitude = 0 } = plan as CityPlan & { longitude?: number; latitude?: number };
  const tanks = Math.hypot(longitude + 74, latitude - 40.75) < 0.5;
  const style = styleOf(plan), gone = landmarkBlocks(plan), outpost = outpostOf(plan, reach);
  plan.buildings.forEach(([topUnits, baseUnits, kind, roof, riseUnits, packed], index) => {
    if (kind === 5 || gone.has(index)) return;
    const { number } = looks[index];
    let { tint } = looks[index];
    const rings = packed.map((ring, i) => {
      const points = unpackLine(ring, plan.unit), counterClockwise = signedArea(points) > 0;
      return counterClockwise === (i === 0) ? points : reversed(points);
    });
    const [outer] = rings, x = outer[0], y = outer[1];
    if (Math.hypot(x, y) > reach && !(outpost && Math.hypot(x - outpost[0], y - outpost[1]) < outpost[2])) return;
    const key = Math.floor(x / CHUNK_M) + "," + Math.floor(y / CHUNK_M);
    let chunk = chunks.get(key);
    if (!chunk) chunks.set(key, chunk = new ChunkBuilder());
    let top = topUnits * plan.unit;
    const base = baseUnits * plan.unit;
    if (terrain) {
      // The walls start at the lowest corner and the storeys count from the middle of the slope.
      const { low, mean } = footing(terrain, outer);
      chunk.ground = alpine ? low : low - 0.6;
      top += Math.min(mean - low, 12);
      const chalet = alpine && kind !== 4 ? chaletRoof(outer, top) : null;
      if (alpine && kind !== 4 && top < 19) tint = chaletTint(number, chalet !== null);
      if (chalet) {
        for (const ring of rings) for (let i = 0; i < ring.length; i += 2) {
          const j = (i + 2) % ring.length;
          chunk.face([[ring[i], ring[i + 1], base], [ring[j], ring[j + 1], base], [ring[j], ring[j + 1], chalet.eaves], [ring[i], ring[i + 1], chalet.eaves]], number, tint);
        }
        for (const face of chalet.faces) chunk.face(face, number, tint);
        return;
      }
    }
    const house = !terrain && !roof && base < 1 && rings.length === 1 && !carrying.has(index) ? gabledRoof(style, outer, top, kind, index) : null;
    if (house) {
      for (let i = 0; i < outer.length; i += 2) {
        const j = (i + 2) % outer.length;
        chunk.wall(outer[i], outer[i + 1], outer[j], outer[j + 1], base, house.eaves, number, tint);
      }
      // The last two are the walls under the gables.
      house.faces.forEach((face, k) => chunk.face(face, number, k < house.faces.length - 2 && style.look !== 3 ? roofTint(index) : tint));
      return;
    }
    let shaped: Point3[][] | null = null, eaves = top;
    if (roof && rings.length === 1) {
      const size = Math.sqrt(Math.abs(signedArea(outer)));
      eaves = top - (riseUnits ? riseUnits * plan.unit : Math.min(size * 0.35, 8, (top - base) * 0.4));
      shaped = shapedRoof(roof, outer, eaves, top);
      if (!shaped) eaves = top;
    }
    const mansard = !shaped && !terrain && base < 1 && kind < 2 && !carrying.has(index) ? mansardRoof(style, rings, top, index) : null;
    if (mansard) eaves = mansard.eaves;
    if (eaves - base > 0.05) {
      for (const ring of rings) {
        for (let i = 0; i < ring.length; i += 2) {
          const j = (i + 2) % ring.length;
          chunk.wall(ring[i], ring[i + 1], ring[j], ring[j + 1], base, eaves, number, tint);
        }
      }
    }
    if (shaped) { for (const face of shaped) chunk.face(face, number, style.gabled && style.look !== 3 && top < 20 && upward(face) > 0.2 ? roofTint(index) : tint); return; }
    if (mansard) {
      for (const face of mansard.faces) chunk.face(face, number, tint);
      top = mansard.top;
    }
    const lids = mansard?.lids ?? rings, flat = lids.flat(), holes: number[] = [];
    for (let i = 1, start = lids[0].length / 2; i < lids.length; start += lids[i].length / 2, i++) holes.push(start);
    const triangles = earcut(flat, holes), points: Point3[] = [];
    for (let i = 0; i < flat.length; i += 2) points.push([flat[i], flat[i + 1], top]);
    const first = chunk.vertices(points, 0, 0, 1, number, tint);
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]];
      const up = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]) > 0;
      chunk.indices.push(first + a, first + (up ? b : c), first + (up ? c : b));
    }
    if (!details || terrain || kind === 3 || carrying.has(index) || Math.hypot(x, y) > FITTINGS_REACH_M) return;
    const area = Math.abs(signedArea(outer)) - rings.slice(1).reduce((sum, ring) => sum + Math.abs(signedArea(ring)), 0);
    const faces = roofFittings({ rings: lids, top, chimneys: style.chimneys && top < 32, base, area, glass: tint < MASONRY, masonry: tint >= MASONRY && tint < PLAIN, seed: index, tanks });
    if (!faces.length) return;
    const square = Math.floor(x / FITTINGS_CHUNK_M) + "," + Math.floor(y / FITTINGS_CHUNK_M);
    let builder = fittings.get(square);
    if (!builder) fittings.set(square, builder = new ChunkBuilder(1 << 16));
    for (const { points: corners, kind: material } of faces) builder.face(corners, number, FITTING_TINT[material]);
  });
  if (plan.landmark?.name === "eiffel-tower") {
    const [x, y] = plan.landmark.at, tower = new ChunkBuilder();
    for (const face of eiffelTower()) tower.face(face.map((point): Point3 => [point[0] + x, point[1] + y, point[2]]), 0, PLAIN);
    chunks.set("landmark", tower);
  } else if (plan.landmark?.name === "oriental-pearl") {
    const [x, y] = plan.landmark.at, tower = new ChunkBuilder();
    for (const { face, rose } of orientalPearl()) tower.face(face.map((point): Point3 => [point[0] + x, point[1] + y, point[2]]), 0, PLAIN + (rose ? 1 : 2));
    chunks.set("landmark", tower);
  }
  // One piece each: they are few, and seen from afar.
  landmarksOf(plan).forEach((landmark, i) => {
    const model = new ChunkBuilder(1 << 16);
    if (terrain) model.ground = groundAt(terrain, ...landmark.at);
    for (const { points, surface, look } of placed(landmark)) model.face(points, look, surfaceTint(surface));
    chunks.set("landmark-" + i, model);
  });
  if (plan.raised?.length) {
    const onRoad = roadCheck(plan, reach);
    for (const { points, surface } of viaductFaces(plan, (x, y) => !onRoad(x, y, 0.9))) {
      const [x, y] = points[0], key = "viaduct " + (x < 0) + (y < 0);
      if (Math.hypot(x, y) > reach) continue;
      // Lines and lamps are drawn from near only, as what stands on the roofs.
      const small = surface === "marble" || surface === "steel" || surface === "lamp", builders = small ? fittings : chunks;
      if (small && !details) continue;
      const place = small ? Math.floor(x / FITTINGS_CHUNK_M) + "," + Math.floor(y / FITTINGS_CHUNK_M) : key;
      let chunk = builders.get(place);
      if (!chunk) builders.set(place, chunk = new ChunkBuilder(1 << 17));
      chunk.face(points, 0, surfaceTint(surface));
    }
  }
  const finish = (builders: Map<string, ChunkBuilder>) => [...builders.values()].filter((chunk) => chunk.indices.length > 0).map((chunk) => chunk.finish());
  return [...finish(chunks), ...finish(fittings).map((chunk) => ({ ...chunk, reach: FITTINGS_SEEN_M }))];
}

/** A district landmark in the coordinate system of its owning global tile. */
export function nativeMesh([city,index]:readonly [string,number],x:number,y:number,height:number):MeshChunk {
  const builder=new ChunkBuilder(65536);
  builder.ground=height;
  const shift=(points:Point3[])=>points.map(([a,b,z]):Point3=>[x+a,y+b,z]);
  if (index===-1) {
    for (const {face,rose} of orientalPearl()) builder.face(shift(face),0,PLAIN+(rose?1:2));
  } else {
    const site=LANDMARKS[city][index];
    for (const {points,look,surface} of placed({...site,at:[0,0]})) builder.face(shift(points),look,surfaceTint(surface));
  }
  return builder.finish();
}
