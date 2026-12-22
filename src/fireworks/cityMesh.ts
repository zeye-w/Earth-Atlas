import { eiffelTower } from "./eiffelTower.ts";
import { orientalPearl } from "./orientalPearl.ts";
import earcut from "earcut";
import { unpackLine, type CityPlan } from "./cityPlan.ts";

/** Bytes per vertex: x, y (0.1 m, signed), z (0.1 m), building number (16 bits each); normal and tint (8 bits each). */
export const VERTEX_BYTES = 12;
/** The city is cut into squares of this side, so that those out of view cost nothing. */
const CHUNK_M = 1_320;

export interface MeshChunk { vertices: ArrayBuffer; indices: Uint32Array; center: [number, number, number]; radius: number }

/** Wall tints, by index: curtain walls, masonry, plain towers without windows, and the Oriental Pearl Tower's spheres and concrete. */
export const TINTS = {
  glass: ["#b4c8d8", "#a3bccb", "#c2ced6", "#9fb4c6"],
  masonry: ["#ead9c0", "#d3a48d", "#f2ebdf", "#ddd5c8", "#dfc4a4", "#f7f3ea"],
  plain: "#8f8173",
  pearl: ["#a34b68", "#c4c3c0"],
} as const;
const GLASS = 0, MASONRY = TINTS.glass.length, PLAIN = MASONRY + TINTS.masonry.length;

const scatter = (n: number) => (Math.imul(n ^ (n >>> 7), 2654435761) >>> 16) & 0xffff;

/** Index into TINTS (in the order glass, masonry, plain). `kind` as in build-ground.py: 1 homes, 2 offices and shops, 3 towers and monuments, 4 public and religious. */
export function tintOf(kind: number, height: number, number: number): number {
  const random = scatter(number + 1);
  if (kind === 3) return PLAIN;
  if (kind !== 1 && kind !== 4 && (height >= 60 || (kind === 2 && height >= 25))) return GLASS + random % TINTS.glass.length;
  if (kind === 4) return MASONRY + [0, 2, 3, 5][random % 4];
  return MASONRY + random % TINTS.masonry.length;
}

export type Point3 = readonly [number, number, number];

class ChunkBuilder {
  private data = new DataView(new ArrayBuffer(1 << 20));
  private count = 0;
  readonly indices: number[] = [];
  private low = [Infinity, Infinity, Infinity];
  private high = [-Infinity, -Infinity, -Infinity];

  /** A flat, convex face, counter-clockwise from outside. */
  face(points: readonly Point3[], number: number, tint: number): void {
    const [a, b, c] = points;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz);
    if (!(length > 1e-6)) return;
    const first = this.vertices(points, nx / length, ny / length, nz / length, number, tint);
    for (let i = 1; i + 1 < points.length; i++) this.indices.push(first, first + i, first + i + 1);
  }

  vertices(points: readonly Point3[], nx: number, ny: number, nz: number, number: number, tint: number): number {
    const first = this.count;
    if ((this.count + points.length) * VERTEX_BYTES > this.data.byteLength) {
      const larger = new Uint8Array(Math.max(this.data.byteLength * 2, (this.count + points.length) * VERTEX_BYTES));
      larger.set(new Uint8Array(this.data.buffer));
      this.data = new DataView(larger.buffer);
    }
    for (const point of points) {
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
      for (let i = 0; i < 3; i++) { this.low[i] = Math.min(this.low[i], point[i]); this.high[i] = Math.max(this.high[i], point[i]); }
    }
    return first;
  }

  finish(): MeshChunk {
    const { low, high } = this;
    return {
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

/** All buildings within `reach` metres as meshes ready for the graphics card. */
/**
 * Number and tint of every building. A part that stands on another one (a
 * skyscraper mapped in stages) looks like the part below it.
 */
export function looksOf(plan: CityPlan): Array<{ number: number; tint: number }> {
  const CELL_M = 60, cells = new Map<string, number[]>();
  const looks = plan.buildings.map(([top, , kind], number) => ({ number, tint: tintOf(kind, top * plan.unit, number) }));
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
  return looks;
}

export function buildMesh(plan: CityPlan, reach: number): MeshChunk[] {
  const chunks = new Map<string, ChunkBuilder>();
  const looks = looksOf(plan);
  plan.buildings.forEach(([topUnits, baseUnits, kind, roof, riseUnits, packed], index) => {
    if (kind === 5) return;
    const { number, tint } = looks[index];
    const rings = packed.map((ring, i) => {
      const points = unpackLine(ring, plan.unit), counterClockwise = signedArea(points) > 0;
      return counterClockwise === (i === 0) ? points : reversed(points);
    });
    const [outer] = rings, x = outer[0], y = outer[1];
    if (Math.hypot(x, y) > reach) return;
    const key = Math.floor(x / CHUNK_M) + "," + Math.floor(y / CHUNK_M);
    let chunk = chunks.get(key);
    if (!chunk) chunks.set(key, chunk = new ChunkBuilder());
    const top = topUnits * plan.unit, base = baseUnits * plan.unit;
    let shaped: Point3[][] | null = null, eaves = top;
    if (roof && rings.length === 1) {
      const size = Math.sqrt(Math.abs(signedArea(outer)));
      eaves = top - (riseUnits ? riseUnits * plan.unit : Math.min(size * 0.35, 8, (top - base) * 0.4));
      shaped = shapedRoof(roof, outer, eaves, top);
      if (!shaped) eaves = top;
    }
    if (eaves - base > 0.05) {
      for (const ring of rings) {
        for (let i = 0; i < ring.length; i += 2) {
          const j = (i + 2) % ring.length;
          chunk.face([[ring[i], ring[i + 1], base], [ring[j], ring[j + 1], base], [ring[j], ring[j + 1], eaves], [ring[i], ring[i + 1], eaves]], number, tint);
        }
      }
    }
    if (shaped) { for (const face of shaped) chunk.face(face, number, tint); return; }
    const flat = rings.flat(), holes: number[] = [];
    for (let i = 1, start = outer.length / 2; i < rings.length; start += rings[i].length / 2, i++) holes.push(start);
    const triangles = earcut(flat, holes), points: Point3[] = [];
    for (let i = 0; i < flat.length; i += 2) points.push([flat[i], flat[i + 1], top]);
    const first = chunk.vertices(points, 0, 0, 1, number, tint);
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]];
      const up = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]) > 0;
      chunk.indices.push(first + a, first + (up ? b : c), first + (up ? c : b));
    }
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
  return [...chunks.values()].filter((chunk) => chunk.indices.length > 0).map((chunk) => chunk.finish());
}
