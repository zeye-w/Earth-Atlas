/** NASA LRO LOLA terrain grid and mesh math. Coordinates match the 8K lunar map. */
export const LUNAR_RADIUS = 1_737_400;
export const LUNAR_MAX_ELEVATION = 11_000;
export const LUNAR_MIN_CAMERA_ALTITUDE = 18_000;
export const TERRAIN_SEGMENTS = [64, 64, 64, 64, 96, 180] as const;
export const MAX_TERRAIN_LEVEL = TERRAIN_SEGMENTS.length - 1;
export const TERRAIN_ROOTS = 8;

export interface LunarTile { level: number; x: number; y: number }
export type LunarVector = [number, number, number];

export function lunarTileBounds(tile: LunarTile) {
  const span = Math.PI / 2 / 2 ** tile.level;
  return { west: -Math.PI + tile.x * span, north: Math.PI / 2 - tile.y * span, span };
}

export function lunarTileChildren(tile: LunarTile): LunarTile[] {
  const level = tile.level + 1, x = tile.x * 2, y = tile.y * 2;
  return [{ level, x, y }, { level, x: x + 1, y }, { level, x, y: y + 1 }, { level, x: x + 1, y: y + 1 }];
}

export function decodeLunarTile(bytes: Uint8Array, segments: number): Int16Array {
  const side = segments + 3;
  if (bytes.byteLength !== side * side * 2) throw new Error("Invalid lunar terrain tile size");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const heights = new Int16Array(side * side);
  for (let y = 0; y < side; y++) {
    let height = 0;
    for (let x = 0; x < side; x++) {
      const i = y * side + x;
      height += view.getInt16(i * 2, true);
      const value = height + (y > 0 ? heights[i - side] : 0);
      if (value < -12_000 || value > LUNAR_MAX_ELEVATION) throw new Error("Invalid lunar terrain elevation");
      heights[i] = value;
    }
  }
  return heights;
}

const direction = (lon: number, lat: number): LunarVector => [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
const cross = (a: LunarVector, b: LunarVector): LunarVector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const subtract = (a: LunarVector, b: LunarVector): LunarVector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Tile bounds in body coordinates, conservative for horizon and distance tests. */
export function lunarTileRegion(tile: LunarTile) {
  const { west, north, span } = lunarTileBounds(tile);
  const axis = direction(west + span / 2, north - span / 2);
  const angularRadius = Math.min(Math.PI, span / Math.SQRT2);
  return { axis, angularRadius, span };
}

/** Refine visible nearby tiles by geometric sample spacing in screen pixels. */
export function shouldRefineLunarTile(tile: LunarTile, camera: LunarVector, pixelsPerRadian: number, view?: { direction: LunarVector; halfAngle: number }): boolean {
  if (tile.level >= MAX_TERRAIN_LEVEL) return false;
  const range = Math.hypot(...camera);
  if (range <= LUNAR_RADIUS) return false;
  const { axis, angularRadius, span } = lunarTileRegion(tile);
  const dot = (axis[0] * camera[0] + axis[1] * camera[1] + axis[2] * camera[2]) / range;
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  const horizon = Math.acos(Math.min(1, (LUNAR_RADIUS - 12_000) / range));
  if (angle > horizon + angularRadius) return false;
  if (view && angularRadius < Math.PI / 2) {
    // A spherical cap fits inside this conservative sphere. Refine it only if it intersects the view cone.
    const centerDistance = LUNAR_RADIUS * Math.cos(angularRadius);
    const offset: LunarVector = [axis[0] * centerDistance - camera[0], axis[1] * centerDistance - camera[1], axis[2] * centerDistance - camera[2]];
    const distance = Math.hypot(...offset);
    const bound = LUNAR_RADIUS * Math.sin(angularRadius) + LUNAR_MAX_ELEVATION + 24_000;
    if (distance > bound) {
      const toward = (offset[0] * view.direction[0] + offset[1] * view.direction[1] + offset[2] * view.direction[2]) / distance;
      const viewAngle = Math.acos(Math.max(-1, Math.min(1, toward)));
      if (viewAngle > view.halfAngle + Math.asin(bound / distance)) return false;
    }
  }
  const nearestAngle = Math.max(0, angle - angularRadius);
  const distance = Math.max(LUNAR_MIN_CAMERA_ALTITUDE,
    Math.hypot(range - LUNAR_RADIUS, 2 * Math.sqrt(range * LUNAR_RADIUS) * Math.sin(nearestAngle / 2)));
  return LUNAR_RADIUS * span / TERRAIN_SEGMENTS[tile.level] / distance * pixelsPerRadian > 4;
}

export interface LunarMesh {
  positions: Float64Array;
  normals: Float32Array;
  st: Float32Array;
  indices: Uint32Array;
}

/** True-scale positions and slope normals, sampled with a shared one-cell halo. */
export function lunarTileMesh(tile: LunarTile, heights: Int16Array, segments = TERRAIN_SEGMENTS[tile.level]): LunarMesh {
  const side = segments + 1, haloSide = segments + 3;
  if (heights.length !== haloSide ** 2) throw new Error("Invalid lunar tile grid");
  const { west, north, span } = lunarTileBounds(tile);
  const step = span / segments;
  const vertices = side ** 2;
  const perimeter = 4 * segments;
  const positions = new Float64Array((vertices + perimeter) * 3);
  const normals = new Float32Array((vertices + perimeter) * 3);
  const st = new Float32Array((vertices + perimeter) * 2);
  const indices = new Uint32Array(segments ** 2 * 6 + perimeter * 6);
  const sample = (x: number, y: number): LunarVector => {
    const lat = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, north - y * step));
    const r = LUNAR_RADIUS + heights[(y + 1) * haloSide + x + 1];
    const d = direction(west + x * step, lat);
    return [r * d[0], r * d[1], r * d[2]];
  };
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const index = y * side + x;
    const p = sample(x, y);
    positions.set(p, index * 3);
    const slope = cross(subtract(sample(x, y + 1), sample(x, y - 1)), subtract(sample(x + 1, y), sample(x - 1, y)));
    const length = Math.hypot(...slope);
    const n = length > 1e-6 ? slope.map((v) => v / length) : direction(west + x * step, north - y * step);
    normals.set(n, index * 3);
    st.set([(west + x * step + Math.PI) / (2 * Math.PI), (north - y * step + Math.PI / 2) / Math.PI], index * 2);
  }
  let offset = 0;
  for (let y = 0; y < segments; y++) for (let x = 0; x < segments; x++) {
    const a = y * side + x, b = a + 1, c = a + side, d = c + 1;
    indices.set([a, c, b, b, c, d], offset);
    offset += 6;
  }
  // Radial skirts close seams between neighboring levels without changing sample elevations.
  const edge: number[] = [];
  for (let x = 0; x < segments; x++) edge.push(x);
  for (let y = 0; y < segments; y++) edge.push(y * side + segments);
  for (let x = segments; x > 0; x--) edge.push(segments * side + x);
  for (let y = segments; y > 0; y--) edge.push(y * side);
  const skirtDepth = 24_000;
  for (let i = 0; i < perimeter; i++) {
    const a = edge[i], b = edge[(i + 1) % perimeter];
    const c = vertices + i, d = vertices + (i + 1) % perimeter;
    const p = positions.subarray(a * 3, a * 3 + 3);
    const scale = 1 - skirtDepth / Math.hypot(...p);
    positions.set(p.map((v) => v * scale), c * 3);
    normals.set(normals.subarray(a * 3, a * 3 + 3), c * 3);
    st.set(st.subarray(a * 2, a * 2 + 2), c * 2);
    indices.set([a, b, c, b, d, c], offset);
    offset += 6;
  }
  return { positions, normals, st, indices };
}
