/**
 * The mountains around a city (public/data/cities/<id>-terrain.bin, built by
 * scripts/city/build-terrain.py): square grids of heights, the country far
 * around first, then the town and a peak in finer steps inside it. Heights are
 * metres above the town's middle, places metres east and north of it.
 * Without a canvas, so that it runs in a worker, on the page and in tests.
 */
export interface TerrainLevel {
  /** Middle, metres east and north. */
  x: number; y: number;
  /** Nodes a side (2^k + 1) and metres between them; the first row is the southernmost. */
  nodes: number; step: number;
  heights: Float32Array;
}
export interface Terrain { levels: TerrainLevel[]; /** Metres above the sea at height 0. */ base: number }
/** Bare rock, forest, grass, shrubs, ice and lasting snow, built-up ground. */
export const COVERS = 6;

const halfOf = ({ nodes, step }: Pick<TerrainLevel, "nodes" | "step">) => step * (nodes - 1) / 2;

/** Unzipped file to heights and, per level, the kind of ground at each node. */
export function readTerrain(file: ArrayBuffer): { terrain: Terrain; covers: Uint8Array[] } {
  const bytes = new Uint8Array(file), size = new DataView(file).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size))) as { base: number; unit: number; levels: Omit<TerrainLevel, "heights">[] };
  let at = 4 + size;
  const covers: Uint8Array[] = [], levels = header.levels.map((level): TerrainLevel => {
    const { nodes } = level, count = nodes * nodes, heights = new Float32Array(count), units = new Int32Array(count);
    if (at + count * 3 > bytes.length) throw new Error("Terrain file too short");
    for (let i = 0; i < count; i++) {
      const west = i % nodes ? units[i - 1] : 0, south = i >= nodes ? units[i - nodes] : 0, corner = i % nodes && i >= nodes ? units[i - nodes - 1] : 0;
      units[i] = ((bytes[at + i] | bytes[at + count + i] << 8) << 16 >> 16) + west + south - corner;
      heights[i] = units[i] * header.unit;
    }
    covers.push(bytes.slice(at + count * 2, at + count * 3));
    at += count * 3;
    return { ...level, heights };
  });
  return { terrain: { levels, base: header.base }, covers };
}

const inside = (level: TerrainLevel, x: number, y: number) => Math.max(Math.abs(x - level.x), Math.abs(y - level.y)) < halfOf(level);

function heightIn({ x: cx, y: cy, nodes, step, heights }: TerrainLevel, x: number, y: number): number {
  const half = step * (nodes - 1) / 2, column = Math.min(nodes - 1.001, Math.max(0, (x - cx + half) / step)), row = Math.min(nodes - 1.001, Math.max(0, (y - cy + half) / step));
  const c = Math.floor(column), r = Math.floor(row), u = column - c, v = row - r, i = r * nodes + c;
  return (heights[i] * (1 - u) + heights[i + 1] * u) * (1 - v) + (heights[i + nodes] * (1 - u) + heights[i + nodes + 1] * u) * v;
}

/** The ground's height at a place, from the finest grid there. */
export function groundAt({ levels }: Terrain, x: number, y: number): number {
  for (let i = levels.length - 1; i > 0; i--) if (inside(levels[i], x, y)) return heightIn(levels[i], x, y);
  return heightIn(levels[0], x, y);
}

/** The ground's height without its small ups and downs, for a camera that glides over it. */
export function gentleGround(terrain: Terrain, x: number, y: number): number {
  let sum = 2 * groundAt(terrain, x, y);
  for (let i = 0; i < 6; i++) sum += groundAt(terrain, x + 90 * Math.cos(i * Math.PI / 3), y + 90 * Math.sin(i * Math.PI / 3));
  return sum / 8;
}

/** Lowest and mean ground under an outline. */
export function footing(terrain: Terrain, outline: readonly number[]): { low: number; mean: number } {
  let low = Infinity, sum = 0;
  for (let i = 0; i < outline.length; i += 2) { const z = groundAt(terrain, outline[i], outline[i + 1]); low = Math.min(low, z); sum += z; }
  return { low, mean: sum / (outline.length / 2) };
}

export interface TerrainChunk { vertices: Float32Array; indices: Uint32Array; center: [number, number, number]; radius: number; level: number }

/** How far the drawn ground may lie from the true one, metres. */
const toleranceAt = (level: number, x: number, y: number) => { const away = Math.hypot(x, y); return level === 2 ? 2 : level === 1 ? 0.25 + Math.max(0, away - 700) / 900 : 5 + away / 1_200; };
const CHUNKS_A_SIDE = 4;

/**
 * Triangles for each level, large where the ground is even and small where it
 * is rugged (right-triangulated irregular network, after Evans et al. 1998 and
 * Mapbox's Martini). Finer levels lie in holes of the first one; along their
 * edges every node is kept on both sides, so there are no gaps.
 */
export function terrainMesh({ levels }: Terrain): TerrainChunk[] {
  const chunks: TerrainChunk[] = [];
  levels.forEach((level, index) => {
    const { nodes, step, heights, x: cx, y: cy } = level, tile = nodes - 1, half = halfOf(level), wide = levels[0].step, holes = index ? [] : levels.slice(1);
    const errors = new Float32Array(nodes * nodes), at = (c: number) => c * step - half;
    const keep = (c: number, r: number) => {
      const x = cx + at(c), y = cy + at(r);
      if (index) { if (c === 0 || r === 0 || c === tile || r === tile) return (c * step) % wide === 0 && (r * step) % wide === 0; return false; }
      return holes.some((hole) => { const h = halfOf(hole), dx = Math.abs(x - hole.x), dy = Math.abs(y - hole.y); return (dx === h && dy <= h) || (dy === h && dx <= h); });
    };
    // From the smallest triangles up: the error at the middle of each longest side, never less than that of the triangles it would undo.
    const total = tile * tile * 2 - 2, parents = total - tile * tile;
    for (let i = total - 1; i >= 0; i--) {
      let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, qx = 0, qy = 0;
      if (id & 1) bx = by = qx = tile; else ax = ay = qy = tile;
      while ((id >>= 1) > 1) {
        const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
        if (id & 1) { bx = ax; by = ay; ax = qx; ay = qy; } else { ax = bx; ay = by; bx = qx; by = qy; }
        qx = mx; qy = my;
      }
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1, dx = mx - ay + my, dy = my + ax - mx, middle = my * nodes + mx;
      const error = keep(mx, my) ? Infinity : Math.abs((heights[ay * nodes + ax] + heights[by * nodes + bx]) / 2 - heights[middle]) / toleranceAt(index, cx + at(mx), cy + at(my));
      errors[middle] = Math.max(errors[middle], error);
      if (i < parents) errors[middle] = Math.max(errors[middle], errors[((ay + dy) >> 1) * nodes + ((ax + dx) >> 1)], errors[((by + dy) >> 1) * nodes + ((bx + dx) >> 1)]);
    }
    const groups = Array.from({ length: CHUNKS_A_SIDE ** 2 }, () => ({ seen: new Map<number, number>(), points: [] as number[], indices: [] as number[] }));
    const corner = (group: typeof groups[number], c: number, r: number): number => {
      const key = r * nodes + c;
      let found = group.seen.get(key);
      if (found === undefined) { group.seen.set(key, found = group.points.length / 3); group.points.push(cx + at(c), cy + at(r), heights[key]); }
      return found;
    };
    const split = (ax: number, ay: number, bx: number, by: number, qx: number, qy: number): void => {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (Math.abs(ax - qx) + Math.abs(ay - qy) > 1 && errors[my * nodes + mx] > 1) { split(qx, qy, ax, ay, mx, my); split(bx, by, qx, qy, mx, my); return; }
      const c = (ax + bx + qx) / 3, r = (ay + by + qy) / 3;
      if (holes.some((hole) => inside(hole, cx + at(c), cy + at(r)))) return;
      const place = (v: number) => Math.min(CHUNKS_A_SIDE - 1, Math.floor(v / tile * CHUNKS_A_SIDE)), group = groups[place(r) * CHUNKS_A_SIDE + place(c)];
      const i = corner(group, ax, ay), j = corner(group, bx, by), k = corner(group, qx, qy);
      if ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax) > 0) group.indices.push(i, j, k); else group.indices.push(i, k, j);
    };
    split(0, 0, tile, tile, tile, 0);
    split(tile, tile, 0, 0, 0, tile);
    for (const { points, indices } of groups) {
      if (!indices.length) continue;
      const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      points.forEach((value, i) => { low[i % 3] = Math.min(low[i % 3], value); high[i % 3] = Math.max(high[i % 3], value); });
      chunks.push({ vertices: Float32Array.from(points), indices: Uint32Array.from(indices), level: index,
        center: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2], radius: Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 2 });
    }
  });
  return chunks;
}

/** An image over a level, one texel per cell, four bytes each: its first row is the southernmost. */
export interface TerrainImage { size: number; pixels: Uint8Array }

/** Slope east and north (red, green: the normal's parts, 128 for level), and how far the ground stands out (above 128) or lies in a hollow. */
export function reliefImage(level: TerrainLevel): TerrainImage {
  const { nodes, step, heights } = level, size = nodes - 1, pixels = new Uint8Array(size * size * 4), spread = Math.max(2, Math.round(120 / step)), wide = blurred(heights, nodes, spread);
  for (let r = 0, o = 0; r < size; r++) for (let c = 0; c < size; c++, o += 4) {
    const i = r * nodes + c, a = heights[i], b = heights[i + 1], d = heights[i + nodes], e = heights[i + nodes + 1];
    const dx = (b + e - a - d) / 2 / step, dy = (d + e - a - b) / 2 / step, long = Math.hypot(dx, dy, 1);
    pixels[o] = 128 - 127 * dx / long; pixels[o + 1] = 128 - 127 * dy / long;
    pixels[o + 2] = Math.max(0, Math.min(255, 128 + ((a + b + d + e) / 4 - wide[i]) * 2.4));
    pixels[o + 3] = 255;
  }
  return { size, pixels };
}

/** Running mean over squares, twice. */
function blurred(values: ArrayLike<number>, nodes: number, radius: number): Float32Array {
  let from = Float32Array.from(values), to = new Float32Array(from.length);
  for (const [next, stride] of [[1, nodes], [nodes, 1], [1, nodes], [nodes, 1]]) {
    for (let line = 0; line < nodes; line++) {
      const start = line * stride;
      let sum = 0, count = 0;
      for (let k = 0; k < radius && k < nodes; k++) { sum += from[start + k * next]; count++; }
      for (let k = 0; k < nodes; k++) {
        if (k + radius < nodes) { sum += from[start + (k + radius) * next]; count++; }
        if (k - radius - 1 >= 0) { sum -= from[start + (k - radius - 1) * next]; count--; }
        to[start + k * next] = sum / count;
      }
    }
    [from, to] = [to, from];
  }
  return from;
}

/** Forest, grass (shrubs count half), lasting snow and ice, built-up ground; what is left is rock. */
export function coverImage(cover: Uint8Array, nodes: number): TerrainImage {
  const size = nodes - 1, pixels = new Uint8Array(size * size * 4), count = nodes * nodes;
  [[0, 1, 0, 0, 0, 0], [0, 0, 1, 0.55, 0, 0], [0, 0, 0, 0, 1, 0], [0, 0, 0, 0, 0, 1]].forEach((weights, channel) => {
    const plane = new Float32Array(count);
    for (let i = 0; i < count; i++) plane[i] = weights[cover[i]] ?? 0;
    const soft = blurred(plane, nodes, 1);
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) pixels[(r * size + c) * 4 + channel] = 255 * soft[r * nodes + c];
  });
  return { size, pixels };
}

const SHADE_SIZE = 512;
/** Where mountains let the Sun through (red, 255: full sun). `sun`: towards it, east, north, up. */
export function shadeImage(terrain: Terrain, level: TerrainLevel, sun: readonly [number, number, number]): TerrainImage {
  const size = Math.min(SHADE_SIZE, level.nodes - 1), pixels = new Uint8Array(size * size * 4), half = halfOf(level), cell = 2 * half / size;
  const flat = Math.hypot(sun[0], sun[1]), rise = sun[2] / Math.max(flat, 1e-4), ux = sun[0] / (flat || 1), uy = sun[1] / (flat || 1);
  let top = -Infinity;
  for (const { heights } of terrain.levels) for (let i = 0; i < heights.length; i += 7) top = Math.max(top, heights[i]);
  for (let r = 0, o = 0; r < size; r++) for (let c = 0; c < size; c++, o += 4) {
    const x = level.x - half + (c + 0.5) * cell, y = level.y - half + (r + 0.5) * cell, from = groundAt(terrain, x, y) + 4;
    let open = 1;
    if (rise <= -0.02) open = 0;
    else for (let t = Math.max(24, cell); t < 14_000; t *= 1.16) {
      const ray = from + rise * t;
      if (ray > top) break;
      // The Sun is a disc: a far ridge covers it little by little.
      open = Math.min(open, 0.5 - (groundAt(terrain, x + ux * t, y + uy * t) - ray) / (t * 0.02 + 6));
      if (open <= 0) { open = 0; break; }
    }
    pixels[o] = pixels[o + 1] = pixels[o + 2] = 255 * Math.min(1, open);
    pixels[o + 3] = 255;
  }
  return { size, pixels };
}
