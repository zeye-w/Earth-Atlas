/**
 * What stands on the flat roofs of the 3D city: parapets, plant rooms, rows of
 * air conditioners, masts with a red light and, in New York, water tanks.
 * Illustrative (the map knows nothing of it), and the same every time.
 */
export type Point3 = readonly [number, number, number];
export type FittingKind = "metal" | "wood" | "beacon";
export interface RoofFace { points: Point3[]; kind: FittingKind }
/** `rings`: outline counter-clockwise, courtyards clockwise, metres. */
export interface Roof { rings: readonly (readonly number[])[]; top: number; base: number; area: number; glass: boolean; masonry: boolean; seed: number; tanks: boolean; /** Chimney stacks rather than plant rooms. */ chimneys?: boolean }

const PARAPET_M = 1, PARAPET_FROM_M = 12, INSET_M = 0.3;
/** On smaller roofs and round intricate outlines one hardly sees it, and there are tens of thousands. */
const PARAPET_AREA = 220, PARAPET_EDGES = 36;

/** Whether a point is on the roof: in the outline and in no courtyard. */
export function onRoof(rings: Roof["rings"], x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if (ring[i + 1] > y !== ring[j + 1] > y && x < (ring[j] - ring[i]) * (y - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) inside = !inside;
    }
  }
  return inside;
}

/** A ring drawn in by INSET_M, so that a low wall on it never lies in the wall of the house next door; null where it is too cramped. */
export function drawnIn(ring: readonly number[], rings: Roof["rings"], inset = INSET_M): number[] | null {
  const out: number[] = [], count = ring.length;
  for (let i = 0; i < count; i += 2) {
    const p = (i + count - 2) % count, n = (i + 2) % count;
    const ax = ring[i] - ring[p], ay = ring[i + 1] - ring[p + 1], bx = ring[n] - ring[i], by = ring[n + 1] - ring[i + 1];
    const a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
    if (a < 0.3 || b < 0.3) return null;
    // The roof lies to the left of every edge.
    const nx = -ay / a - by / b, ny = ax / a + bx / b, scale = 2 * inset / Math.max(0.5, nx * nx + ny * ny);
    const x = ring[i] + nx * scale, y = ring[i + 1] + ny * scale;
    if (!onRoof(rings, x, y)) return null;
    out.push(x, y);
  }
  return out;
}

export function roofFittings(roof: Roof): RoofFace[] {
  const { rings, top, base, area, seed } = roof, [outer] = rings, faces: RoofFace[] = [], height = top - base;
  if (area < 60 || top < 8) return faces;
  let state = (Math.imul(seed + 11, 2654435761) ^ 0x5bd1e995) >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return (state >>> 8) / 16777216; };

  if (!roof.chimneys && top >= PARAPET_FROM_M && height > 3 && area >= PARAPET_AREA) {
    for (const ring of rings) {
      const line = ring.length <= PARAPET_EDGES * 2 ? drawnIn(ring, rings) : null;
      if (!line) continue;
      for (let i = 0; i < line.length; i += 2) {
        const j = (i + 2) % line.length;
        const wall: Point3[] = [[line[i], line[i + 1], top], [line[j], line[j + 1], top], [line[j], line[j + 1], top + PARAPET_M], [line[i], line[i + 1], top + PARAPET_M]];
        faces.push({ points: wall, kind: "metal" }, { points: [...wall].reverse(), kind: "metal" });
      }
    }
  }

  // Everything else is lined up with the longest edge.
  let ux = 1, uy = 0, longest = 0;
  for (let i = 0; i < outer.length; i += 2) {
    const j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], length = Math.hypot(dx, dy);
    if (length > longest) { longest = length; ux = dx / length; uy = dy / length; }
  }
  let low = Infinity, high = -Infinity, near = Infinity, far = -Infinity;
  for (let i = 0; i < outer.length; i += 2) {
    const a = outer[i] * ux + outer[i + 1] * uy, b = outer[i + 1] * ux - outer[i] * uy;
    low = Math.min(low, a); high = Math.max(high, a); near = Math.min(near, b); far = Math.max(far, b);
  }
  const at = (a: number, b: number, z: number): Point3 => [a * ux - b * uy, a * uy + b * ux, z];
  const taken: [number, number, number, number][] = [];
  /** Room for a rectangle (half sides `p`, `q`) around a, b, with a walkway along the edge. */
  const free = (a: number, b: number, p: number, q: number, margin: number): boolean => {
    if (taken.some(([ta, tb, tp, tq]) => Math.abs(a - ta) < p + tp && Math.abs(b - tb) < q + tq)) return false;
    const wide = p + margin, deep = q + margin;
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const [x, y] = at(a + i * wide, b + j * deep, 0); if (!onRoof(rings, x, y)) return false; }
    // Nor may a corner of the outline or a courtyard reach into it.
    return !rings.some((ring) => { for (let i = 0; i < ring.length; i += 2) if (Math.abs(ring[i] * ux + ring[i + 1] * uy - a) < wide && Math.abs(ring[i + 1] * ux - ring[i] * uy - b) < deep) return true; return false; });
  };
  const box = (a: number, b: number, p: number, q: number, from: number, to: number, kind: FittingKind) => {
    const c = [[a - p, b - q], [a + p, b - q], [a + p, b + q], [a - p, b + q]];
    for (let i = 0; i < 4; i++) { const [s, t] = c[i], [v, w] = c[(i + 1) % 4]; faces.push({ kind, points: [at(s, t, from), at(v, w, from), at(v, w, to), at(s, t, to)] }); }
    faces.push({ kind, points: c.map(([s, t]) => at(s, t, to)) });
  };
  /** A free place, or null after a few tries. */
  const place = (p: number, q: number, margin: number, tries: number, middle = 1): [number, number] | null => {
    for (let i = 0; i < tries; i++) {
      const a = (low + high) / 2 + (random() - 0.5) * (high - low) * middle, b = (near + far) / 2 + (random() - 0.5) * (far - near) * middle;
      if (free(a, b, p, q, margin)) return [a, b];
    }
    return null;
  };

  const size = Math.sqrt(area);
  if (roof.chimneys) {
    // Stacks across the house. The row of pots is one narrow block: there are tens of thousands of stacks, and memory counts.
    for (let k = 0, count = Math.min(4, 1 + Math.floor(size / 10)); k < count; k++) {
      const deep = Math.min(2.6, size * 0.16), spot = place(0.38, deep, 0.25, 8, 0.95);
      if (!spot) continue;
      const rise = 1.5 + random() * 0.9;
      box(...spot, 0.38, deep, top, top + rise, "metal");
      box(...spot, 0.13, deep - 0.25, top + rise, top + rise + 0.55, "wood");
      taken.push([...spot, 1.2, deep + 0.5]);
    }
    return faces;
  }
  // Lift and stairs.
  const p = Math.min(9, Math.max(1.4, size * (0.13 + 0.07 * random()))), q = Math.min(6, Math.max(1.2, size * (0.09 + 0.05 * random())));
  const room = place(p, q, 0.9, 10, 0.6);
  if (room) {
    const rise = top >= 60 ? 4.2 + 2 * random() : 2.6 + 0.8 * random();
    box(...room, p, q, top, top + rise, "metal");
    taken.push([...room, p + 0.6, q + 0.6]);
    if (roof.glass && top >= 120 && height > 20) {
      const mast = 10 + 14 * random();
      box(...room, 0.2, 0.2, top + rise, top + rise + mast, "metal");
      box(...room, 0.35, 0.35, top + rise + mast, top + rise + mast + 0.7, "beacon");
    }
  }
  if (roof.tanks && roof.masonry && top >= 20 && top <= 90 && area < 2_500 && random() < 0.6) {
    const r = 1.7 + 0.5 * random(), spot = place(r, r, 0.6, 10);
    if (spot) {
      const [a, b] = spot, legs = top + 3, rim = legs + 3.6, ring = Array.from({ length: 8 }, (_, i) => { const turn = (i + 0.5) * Math.PI / 4; return [a + r * Math.cos(turn), b + r * Math.sin(turn)]; });
      for (const i of [-1, 1]) for (const j of [-1, 1]) box(a + i * r * 0.6, b + j * r * 0.6, 0.12, 0.12, top, legs, "metal");
      ring.forEach(([s, t], i) => {
        const [v, w] = ring[(i + 1) % 8];
        faces.push({ kind: "wood", points: [at(s, t, legs), at(v, w, legs), at(v, w, rim), at(s, t, rim)] }, { kind: "wood", points: [at(s, t, rim), at(v, w, rim), at(a, b, rim + 1.4)] });
      });
      taken.push([a, b, r + 0.5, r + 0.5]);
    }
  }
  if (area >= (roof.glass ? 140 : 260)) {
    // A row or two of units.
    const large = area > 900, half = large ? 1.5 : 0.9, step = half * 2 + 0.9, rows = area > 1_600 ? 2 : 1;
    for (let row = 0; row < rows; row++) {
      const count = Math.min(large ? 6 : 4, 1 + Math.floor(size / 9)), start = place(half, half * 0.75, 0.9, 6);
      if (!start) continue;
      for (let i = 0; i < count; i++) {
        const a = start[0] + i * step;
        if (i && !free(a, start[1], half, half * 0.75, 0.9)) break;
        box(a, start[1], half, half * 0.75, top, top + (large ? 1.9 : 1.2), "metal");
        taken.push([a, start[1], half, half * 0.75]);
      }
    }
  }
  return faces;
}
