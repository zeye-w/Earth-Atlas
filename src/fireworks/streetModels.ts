/**
 * What one sees close by on foot, as small meshes without Cesium: people,
 * vehicles, trees with single branches and leaves, and what stands on a
 * pavement. x to the right, y ahead, z up. Nine numbers a vertex: place,
 * normal, material, and two that the material explains (streetLife.ts).
 */
export const M = { JACKET: 0, TROUSERS: 1, SKIN: 2, HAIR: 3, RUBBER: 4, PAINT: 5, GLASS: 6, METAL: 7, HEAD: 8, TAIL: 9, BARK: 10, LEAF: 11, NEEDLE: 12, WOOD: 13, IRON: 14, CLOTH: 15, STONE: 16, BAG: 17, BROLLY: 18, PLANT: 19, HUB: 20, BLIND: 21 } as const;
type Corner = readonly [number, number, number];

export class Shape {
  readonly vertices: number[] = [];
  readonly indices: number[] = [];
  get count(): number { return this.vertices.length / 9; }

  /** Counter-clockwise from outside; `marks` for each corner. */
  face(corners: readonly Corner[], part: number, marks: ReadonlyArray<readonly [number, number]> = []): this {
    const [a, b, c] = corners, u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]), first = this.count;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n) || 1;
    corners.forEach((corner, i) => this.vertices.push(...corner, n[0] / size, n[1] / size, n[2] / size, part, ...(marks[i] ?? marks[0] ?? [0, 0])));
    for (let i = 1; i + 1 < corners.length; i++) this.indices.push(first, first + i, first + i + 1);
    return this;
  }
  box(w: number, e: number, s: number, n: number, low: number, high: number, part: number, mark: readonly [number, number] = [0, 0]): this {
    const m = [mark];
    this.face([[w, s, low], [e, s, low], [e, s, high], [w, s, high]], part, m).face([[e, s, low], [e, n, low], [e, n, high], [e, s, high]], part, m);
    this.face([[e, n, low], [w, n, low], [w, n, high], [e, n, high]], part, m).face([[w, n, low], [w, s, low], [w, s, high], [w, n, high]], part, m);
    return this.face([[w, s, high], [e, s, high], [e, n, high], [w, n, high]], part, m).face([[w, n, low], [e, n, low], [e, s, low], [w, s, low]], part, m);
  }
  /** Rows of equally many points, smoothly shaded; the outside is where (along the row) x (to the next row) points. `mark` from the shares along and across. */
  skin(rows: ReadonlyArray<readonly Corner[]>, part: number, mark: (along: number, across: number) => readonly [number, number] = () => [0, 0], closed = false): this {
    const first = this.count, wide = rows[0].length;
    rows.forEach((row, k) => row.forEach((point, i) => {
      const before = closed ? row[(i - 1 + wide - 1) % (wide - 1)] : row[Math.max(0, i - 1)], after = closed ? row[(i + 1) % (wide - 1)] : row[Math.min(wide - 1, i + 1)], under = rows[Math.max(0, k - 1)][i], over = rows[Math.min(rows.length - 1, k + 1)][i];
      const u = after.map((v, j) => v - before[j]), v = over.map((w, j) => w - under[j]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n) || 1;
      this.vertices.push(...point, n[0] / size, n[1] / size, n[2] / size, part, ...mark(i / (wide - 1), k / (rows.length - 1)));
      if (k + 1 < rows.length && i + 1 < wide) { const a = first + k * wide + i; this.indices.push(a, a + 1, a + wide + 1, a, a + wide + 1, a + wide); }
    }));
    return this;
  }
  /** An upright body of oval rings [x, y, z, half width, half depth], from below. */
  tube(rings: ReadonlyArray<readonly [number, number, number, number, number]>, sides: number, part: number, mark: readonly [number, number] = [0, 0]): this {
    return this.skin(rings.map(([x, y, z, rx, ry]) => Array.from({ length: sides + 1 }, (_, i): Corner => { const a = i / sides * 2 * Math.PI; return [x + Math.cos(a) * rx, y + Math.sin(a) * ry, z]; })), part, () => mark, true);
  }
  /** A round bar between two points. */
  bar(a: Corner, b: Corner, r: number, R: number, sides: number, part: number, mark: readonly [number, number] = [0, 0]): this {
    const d = b.map((v, i) => v - a[i]), long = Math.hypot(...d) || 1, w = d.map((v) => v / long), side = Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    let u = [side[1] * w[2] - side[2] * w[1], side[2] * w[0] - side[0] * w[2], side[0] * w[1] - side[1] * w[0]];
    const size = Math.hypot(...u); u = u.map((v) => v / size);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], ring = (at: Corner, radius: number) => Array.from({ length: sides + 1 }, (_, i): Corner => { const c = Math.cos(i / sides * 2 * Math.PI) * radius, s = Math.sin(i / sides * 2 * Math.PI) * radius; return [at[0] + u[0] * c + v[0] * s, at[1] + u[1] * c + v[1] * s, at[2] + u[2] * c + v[2] * s]; });
    return this.skin([ring(a, r), ring(b, R)], part, () => mark, true);
  }
  /** A disc facing right (1) or left (-1). */
  disc(x: number, y: number, z: number, r: number, way: 1 | -1, part: number, sides = 14): this {
    const first = this.count;
    this.vertices.push(x, y, z, way, 0, 0, part, 0, 0);
    for (let i = 0; i <= sides; i++) { const a = way * i / sides * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); this.vertices.push(x, y + c * r, z + s * r, way, 0, 0, part, c, s); if (i) this.indices.push(first, first + i, first + i + 1); }
    return this;
  }
}

/** Limbs, told apart by the first mark; the second is 1 below knee or elbow. The shader swings them. */
const BODY = 0, LEFT_LEG = 1, RIGHT_LEG = 2, LEFT_ARM = 3, RIGHT_ARM = 4;
/** 1.75 m tall. */
export function person(): Shape {
  const shape = new Shape();
  // Hips to shoulders, in a jacket that hangs a little over the trousers.
  shape.tube([[0, 0, 0.79, 0.172, 0.122], [0, 0, 0.84, 0.184, 0.132], [0, 0, 0.98, 0.160, 0.112], [0, 0.005, 1.10, 0.152, 0.106], [0, 0.01, 1.26, 0.182, 0.122], [0, 0.0, 1.38, 0.192, 0.112], [0, -0.005, 1.445, 0.150, 0.086], [0, -0.005, 1.475, 0.070, 0.062]], 12, M.JACKET, [BODY, 0]);
  shape.tube([[0, 0, 1.45, 0.056, 0.056], [0, 0.012, 1.54, 0.052, 0.054]], 8, M.SKIN);
  const head = (grow: number, from: number, part: number, shift: number) => shape.tube(Array.from({ length: 8 }, (_, k): [number, number, number, number, number] => { const t = (from + (1 - from) * k / 7) * Math.PI; return [0, 0.018 + shift, 1.635 - Math.cos(t) * 0.122 * grow, Math.max(0.001, Math.sin(t) * 0.080 * grow), Math.max(0.001, Math.sin(t) * 0.098 * grow)]; }), 11, part);
  head(1, 0.06, M.SKIN, 0);
  head(1.09, 0.50, M.HAIR, -0.014);
  // Hair behind, and the nose, so that a face has a front.
  shape.tube([[0, -0.052, 1.52, 0.060, 0.040], [0, -0.050, 1.60, 0.078, 0.052], [0, -0.030, 1.68, 0.080, 0.070]], 9, M.HAIR).box(-0.011, 0.011, 0.105, 0.128, 1.605, 1.640, M.SKIN);
  for (const side of [-1, 1]) {
    const leg = side < 0 ? LEFT_LEG : RIGHT_LEG, arm = side < 0 ? LEFT_ARM : RIGHT_ARM, x = side * 0.085, a = side * 0.215;
    shape.tube([[x, 0, 0.47, 0.058, 0.064], [x, 0, 0.62, 0.070, 0.078], [x * 0.9, 0, 0.90, 0.076, 0.090]], 9, M.TROUSERS, [leg, 0]);
    shape.tube([[x, -0.005, 0.07, 0.044, 0.050], [x, -0.012, 0.30, 0.055, 0.062], [x, 0, 0.50, 0.058, 0.064]], 9, M.TROUSERS, [leg, 1]);
    shape.tube([[x, 0.045, 0.0, 0.043, 0.128], [x, 0.045, 0.035, 0.046, 0.130], [x, 0.018, 0.085, 0.040, 0.085], [x, 0, 0.115, 0.036, 0.045]], 9, M.RUBBER, [leg, 1]);
    shape.tube([[a, 0, 1.12, 0.041, 0.045], [a, 0, 1.27, 0.047, 0.052], [a * 0.95, 0, 1.40, 0.054, 0.058], [a * 0.84, 0, 1.442, 0.034, 0.044], [a * 0.72, 0, 1.456, 0.001, 0.001]], 8, M.JACKET, [arm, 0]);
    shape.tube([[a, 0, 0.87, 0.030, 0.034], [a, 0, 1.0, 0.037, 0.041], [a, 0, 1.13, 0.041, 0.045]], 8, M.JACKET, [arm, 1]);
    shape.tube([[a, 0.01, 0.765, 0.012, 0.026], [a, 0.008, 0.82, 0.022, 0.040], [a, 0, 0.88, 0.024, 0.028]], 7, M.SKIN, [arm, 1]);
  }
  // A shoulder bag, for some; an umbrella, for all in the rain.
  shape.box(0.19, 0.27, -0.13, 0.13, 0.82, 1.03, M.BAG).bar([0.23, 0, 1.03], [0.06, 0, 1.43], 0.009, 0.009, 4, M.BAG);
  const rim = (r: number, z: number) => Array.from({ length: 9 }, (_, i): Corner => [0.16 + Math.cos(i * Math.PI / 4) * r, 0.16 + Math.sin(i * Math.PI / 4) * r, z]);
  return shape.skin([rim(0.56, 1.86), rim(0.42, 1.99), rim(0.2, 2.07), rim(0.01, 2.10)], M.BROLLY, () => [0, 0], true).bar([0.16, 0.16, 1.10], [0.16, 0.16, 2.1], 0.009, 0.009, 4, M.BROLLY);
}

/** One wheel, its middle at the height of its radius; `way`: the side it faces. */
function wheel(shape: Shape, x: number, y: number, r: number, wide: number, way: 1 | -1): void {
  const SIDES = 16, ring = (at: number, radius: number) => Array.from({ length: SIDES + 1 }, (_, i): Corner => { const a = way * i / SIDES * 2 * Math.PI; return [at, y + Math.cos(a) * radius, r + Math.sin(a) * radius]; });
  shape.skin([ring(x - way * wide, r), ring(x - way * 0.02, r), ring(x, r * 0.93), ring(x, r * 0.66)], M.RUBBER).disc(x - way * 0.012, y, r, r * 0.67, way, M.HUB);
}

/** Half a cross-section to a whole one, right to left over the top. */
const mirrored = (half: readonly Corner[]): Corner[] => [...half, ...[...half].reverse().slice(1).map(([x, y, z]): Corner => [-x, y, z])];

interface Coach { wide: number; long: number; /** y, half width, height of the bonnet or deck. */ hull: ReadonlyArray<readonly [number, number, number]>; /** Windscreen's foot, roof's front and back, rear window's foot. */ cabin: readonly [number, number, number, number]; belt: number; roof: number; wheels: readonly [number, number]; radius: number }

/** A car or van in metres. */
function vehicle({ wide, long, hull, cabin, belt, roof, wheels, radius }: Coach): Shape {
  const shape = new Shape(), half = wide / 2;
  const section = ([y, w, top]: readonly [number, number, number]): Corner[] => mirrored([[w * 0.93, y, 0.21], [w * 0.99, y, 0.34], [w, y, Math.min(0.55, top - 0.1)], [w * 0.985, y, top - 0.07], [w * 0.94, y, top - 0.015], [w * 0.72, y, top + 0.012], [0, y, top + 0.028]]);
  const rows = hull.map(section);
  shape.skin(rows, M.PAINT, (along, across) => [along, across]);
  for (const [row, way] of [[rows[0], 1], [rows.at(-1)!, -1]] as const) shape.face(way > 0 ? row : [...row].reverse(), M.PAINT);
  shape.face([[-half * 0.92, -long / 2 + 0.1, 0.2], [half * 0.92, -long / 2 + 0.1, 0.2], [half * 0.92, long / 2 - 0.1, 0.2], [-half * 0.92, long / 2 - 0.1, 0.2]].reverse() as unknown as Corner[], M.RUBBER);
  // Glass all round between belt and roof; the pillars are painted on by the shader.
  const [foot, front, back, tail] = cabin, low = half * 0.90, high = half * 0.70, z = belt - 0.03, crown = roof - 0.05;
  shape.face([[low * 0.96, foot, z], [-low * 0.96, foot, z], [-high * 0.97, front, crown], [high * 0.97, front, crown]], M.GLASS, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  shape.face([[-low * 0.96, tail, z], [low * 0.96, tail, z], [high * 0.97, back, crown], [-high * 0.97, back, crown]], M.GLASS, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  for (const way of [-1, 1]) {
    const side: Corner[] = [[way * low, tail, z], [way * low, foot, z], [way * high, front, crown], [way * high, back, crown]], marks: [number, number][] = [[2, 0], [3, 0], [2 + (front - tail) / (foot - tail), 1], [2 + (back - tail) / (foot - tail), 1]];
    shape.face(way > 0 ? side : [...side].reverse(), M.GLASS, way > 0 ? marks : [...marks].reverse());
  }
  const lid = [front + 0.03, front - 0.12, (front + back) / 2, back + 0.12, back - 0.03].map((y, i) => mirrored([[high * 1.015, y, crown - 0.015], [high * 0.97, y, crown + (i % 4 ? 0.025 : 0)], [high * 0.6, y, roof - (i % 4 ? 0.006 : 0.03)], [0, y, roof + (i % 4 ? 0.006 : -0.025)]]));
  shape.skin(lid, M.PAINT, () => [0.5, 2]);
  const nose = long / 2, face = hull[1][2] - 0.13;
  for (const way of [-1, 1] as const) {
    for (const y of wheels) { shape.disc(way * (half + 0.004), y, radius + 0.02, radius + 0.055, way, M.RUBBER); wheel(shape, way * (half + 0.018), y, radius, 0.2, way); }
    shape.box(way * half * 0.70 - 0.17, way * half * 0.70 + 0.17, nose - 0.13, nose - 0.012, face - 0.05, face + 0.05, M.HEAD);
    shape.box(way * half * 0.72 - 0.15, way * half * 0.72 + 0.15, -nose + 0.012, -nose + 0.12, hull.at(-2)![2] - 0.22, hull.at(-2)![2] - 0.10, M.TAIL);
    shape.box(way * (half + 0.06) - 0.08, way * (half + 0.06) + 0.08, foot - 0.28, foot - 0.17, belt - 0.02, belt + 0.10, M.PAINT, [0.5, 2]);
  }
  shape.box(-half * 0.42, half * 0.42, nose - 0.05, nose + 0.006, face - 0.13, face + 0.02, M.IRON).box(-0.26, 0.26, nose - 0.01, nose + 0.018, 0.33, 0.43, M.STONE).box(-0.26, 0.26, -nose - 0.018, -nose + 0.02, 0.50, 0.60, M.STONE);
  return shape;
}
/** 1.85 by 4.5 by 1.45 m. */
export const saloon = (): Shape => vehicle({ wide: 1.85, long: 4.5, belt: 0.96, roof: 1.45, radius: 0.325, wheels: [1.38, -1.35], cabin: [1.02, 0.22, -1.02, -1.80],
  hull: [[2.25, 0.62, 0.62], [2.16, 0.80, 0.70], [1.92, 0.89, 0.77], [1.2, 0.925, 0.90], [0.85, 0.925, 0.95], [-0.9, 0.925, 0.97], [-1.75, 0.92, 0.985], [-2.08, 0.89, 0.96], [-2.2, 0.82, 0.90], [-2.25, 0.70, 0.62]] });
/** 2.0 by 5.4 by 2.3 m. */
export const van = (): Shape => vehicle({ wide: 2.0, long: 5.4, belt: 1.22, roof: 2.3, radius: 0.36, wheels: [1.75, -1.65], cabin: [2.02, 1.15, -2.45, -2.62],
  hull: [[2.7, 0.76, 0.72], [2.62, 0.92, 0.86], [2.40, 0.99, 1.02], [1.95, 1.0, 1.20], [0, 1.0, 1.24], [-2.4, 1.0, 1.24], [-2.62, 0.97, 1.23], [-2.7, 0.90, 0.9]] });
/** 2.5 by 11 by 3.1 m. */
export function bus(): Shape {
  const shape = new Shape(), corner = 0.28, ring = (grow: number, z: number): Corner[] => {
    const out: Corner[] = [];
    for (const [x, y, from] of [[1.25 - corner, 5.5 - corner, 0], [-1.25 + corner, 5.5 - corner, 1], [-1.25 + corner, -5.5 + corner, 2], [1.25 - corner, -5.5 + corner, 3]] as const) for (let i = 0; i <= 3; i++) { const a = (from + i / 3) * Math.PI / 2; out.push([x + Math.cos(a) * (corner + grow), y + Math.sin(a) * (corner + grow), z]); }
    return [...out, out[0]];
  };
  shape.skin([ring(-0.03, 0.30), ring(0, 0.42), ring(0, 1.10)], M.PAINT, () => [0.5, 2]).skin([ring(-0.012, 1.10), ring(-0.03, 2.62)], M.GLASS, (along, across) => [4 + along * 26 % 1.0001 * 0.999, across]);
  shape.skin([ring(0, 2.62), ring(0, 2.95), ring(-0.10, 3.07), ring(-0.5, 3.1)], M.PAINT, () => [0.5, 2]).face(ring(-0.5, 3.1).slice(0, -1), M.PAINT, [[0.5, 2]]);
  for (const y of [3.4, -2.6]) for (const way of [-1, 1] as const) { shape.disc(way * 1.254, y, 0.50, 0.56, way, M.RUBBER); wheel(shape, way * 1.268, y, 0.48, 0.3, way); }
  for (const x of [-0.95, 0.95]) shape.box(x - 0.17, x + 0.17, 5.44, 5.52, 0.62, 0.78, M.HEAD).box(x - 0.1, x + 0.1, -5.52, -5.44, 0.75, 1.0, M.TAIL);
  return shape;
}

const seeded = (seed: number) => { let state = seed >>> 0; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; };

/** A broad tree, 1 wide and 1 high: stem, boughs, twigs, and sprays of leaves in clumps. Marks of a spray: its corner; the shader cuts the leaves. */
export function leafyTree(seed: number, sprays = 560, simple = false): Shape {
  const shape = new Shape(), random = seeded(seed), around = (r: number) => (random() * 2 - 1) * r;
  const lean = around(0.02);
  shape.tube([[0, 0, -0.02, 0.040, 0.044], [0, 0, 0.03, 0.026, 0.028], [lean * 0.5, 0, 0.20, 0.021, 0.022], [lean, 0, 0.40, 0.016, 0.017]], 9, M.BARK);
  const clumps: Corner[] = [];
  const BOUGHS = 9;
  for (let i = 0; i < BOUGHS; i++) {
    const turn = (i + 0.5 * random()) / BOUGHS * 2 * Math.PI * 2.4, up = i / (BOUGHS - 1), reach = 0.34 * Math.sin(Math.PI * (0.28 + 0.62 * up)) + 0.02, from: Corner = [lean * (0.6 + up * 0.4), 0, 0.24 + 0.17 * up], to: Corner = [Math.cos(turn) * reach, Math.sin(turn) * reach, 0.48 + 0.36 * up + around(0.03)];
    const mid: Corner = [from[0] + (to[0] - from[0]) * 0.5, from[1] + (to[1] - from[1]) * 0.5, from[2] + (to[2] - from[2]) * 0.62];
    shape.bar(from, mid, 0.0115, 0.008, 5, M.BARK).bar(mid, to, 0.008, 0.004, 4, M.BARK);
    clumps.push(to, [mid[0] * 1.25 + around(0.05), mid[1] * 1.25 + around(0.05), mid[2] + 0.06]);
    for (let k = 0; k < (simple ? 0 : 7); k++) {
      const t = 0.25 + 0.75 * random(), base = t < 0.5 ? from.map((v, j) => v + (mid[j] - v) * t * 2) : mid.map((v, j) => v + (to[j] - v) * (t * 2 - 1)), end: Corner = [base[0] + around(0.13) + Math.cos(turn) * 0.05, base[1] + around(0.13) + Math.sin(turn) * 0.05, base[2] + 0.03 + random() * 0.10];
      shape.bar(base as unknown as Corner, end, 0.0034, 0.0015, 3, M.BARK);
      for (let j = 0; j < 2; j++) shape.bar(end, [end[0] + around(0.06), end[1] + around(0.06), end[2] + random() * 0.06], 0.0016, 0.0008, 3, M.BARK);
    }
  }
  clumps.push([lean, 0, 0.88], [0.05, 0.05, 0.78], [-0.08, 0.03, 0.70]);
  for (let i = 0; i < sprays; i++) {
    const [cx, cy, cz] = clumps[i % clumps.length], a = random() * 2 * Math.PI, b = Math.acos(1 - 2 * random()), r = 0.15 * Math.cbrt(0.25 + 0.75 * random());
    const out = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)], x = cx + out[0] * r, y = cy + out[1] * r, z = cz + out[2] * r * 0.8;
    // Two directions across the spray, tilted at random but rather level than upright.
    const turn = random() * 2 * Math.PI, tilt = around(0.9), size = (0.066 + 0.034 * random()) * (simple ? 2.1 : 1), u = [Math.cos(turn) * size, Math.sin(turn) * size, 0], v = [-Math.sin(turn) * Math.cos(tilt) * size, Math.cos(turn) * Math.cos(tilt) * size, Math.sin(tilt) * size];
    // Lit as part of its clump and of the whole crown.
    const n = [out[0] * 0.6 + x * 1.6, out[1] * 0.6 + y * 1.6, out[2] * 0.6 + (z - 0.58) * 1.6 + 0.12], long = Math.hypot(...n) || 1, first = shape.count, kind = Math.floor(random() * 31) * 2;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) shape.vertices.push(x + u[0] * p + v[0] * q, y + u[1] * p + v[1] * q, z + v[2] * q, n[0] / long, n[1] / long, n[2] / long, M.LEAF, kind + (p + 1) / 2 * 0.999, (q + 1) / 2);
    shape.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return shape;
}

/** A spruce, 1 wide and 1 high: whorls of drooping boughs. Marks: across a bough and along it. */
export function spruce(seed: number, TIERS = 21): Shape {
  const shape = new Shape(), random = seeded(seed);
  shape.tube([[0, 0, -0.01, 0.040, 0.040], [0, 0, 0.12, 0.028, 0.028], [0, 0, 0.98, 0.003, 0.003]], 8, M.BARK);
  for (let k = 0; k < TIERS; k++) {
    const up = k / (TIERS - 1), reach = 0.49 * (1 - up) ** 0.85 + 0.018, count = Math.round(6 + 5 * (1 - up)), z0 = 0.13 + 0.85 * up;
    for (let i = 0; i < count; i++) {
      const turn = (i + 0.5 * (k % 2) + 0.4 * (random() - 0.5)) / count * 2 * Math.PI, long = reach * (0.82 + 0.3 * random()), cos = Math.cos(turn), sin = Math.sin(turn), wide = Math.min(0.13, long * 0.42), kind = Math.floor(random() * 31) * 2;
      shape.skin([0, 0.35, 0.7, 1].map((t) => [-1, 0, 1].map((side): Corner => [cos * long * t - sin * wide * side, sin * long * t + cos * wide * side, z0 + 0.03 - 0.085 * t * (1 - up * 0.6) + 0.035 * t * t * t - Math.abs(side) * 0.016])), M.NEEDLE, (across, along) => [kind + across * 0.999, along]);
    }
  }
  return shape;
}

/** In metres, all standing at the origin and facing ahead. */
export const bench = (): Shape => {
  const shape = new Shape();
  for (const y of [-0.17, -0.05, 0.07, 0.19]) shape.box(-0.85, 0.85, y - 0.045, y + 0.045, 0.43, 0.465, M.WOOD);
  for (const z of [0.56, 0.68, 0.80]) shape.box(-0.85, 0.85, -0.27 - (z - 0.5) * 0.25, -0.235 - (z - 0.5) * 0.25, z, z + 0.085, M.WOOD);
  for (const x of [-0.68, 0.68]) shape.box(x - 0.03, x + 0.03, -0.22, -0.16, 0, 0.44, M.IRON).box(x - 0.03, x + 0.03, 0.16, 0.22, 0, 0.44, M.IRON).box(x - 0.03, x + 0.03, -0.24, 0.22, 0.39, 0.43, M.IRON).bar([x, -0.2, 0.42], [x, -0.34, 0.90], 0.022, 0.022, 5, M.IRON).box(x - 0.03, x + 0.03, -0.25, 0.20, 0.62, 0.65, M.IRON);
  return shape;
};
export const bin = (): Shape => new Shape().tube([[0, 0, 0.06, 0.20, 0.20], [0, 0, 0.12, 0.225, 0.225], [0, 0, 0.82, 0.245, 0.245], [0, 0, 0.86, 0.262, 0.262], [0, 0, 0.92, 0.255, 0.255], [0, 0, 1.0, 0.10, 0.10], [0, 0, 1.01, 0.001, 0.001]], 14, M.IRON).tube([[0, 0, 0, 0.13, 0.13], [0, 0, 0.08, 0.13, 0.13]], 10, M.IRON);
export const bollard = (): Shape => new Shape().tube([[0, 0, 0, 0.085, 0.085], [0, 0, 0.06, 0.085, 0.085], [0, 0, 0.08, 0.055, 0.055], [0, 0, 0.78, 0.050, 0.050], [0, 0, 0.80, 0.066, 0.066], [0, 0, 0.86, 0.066, 0.066], [0, 0, 0.93, 0.040, 0.040], [0, 0, 0.95, 0.001, 0.001]], 12, M.IRON);
/** 1 long, along y. */
export const kerb = (): Shape => new Shape().face([[-0.13, -0.5, 0.115], [0.13, -0.5, 0.115], [0.13, 0.5, 0.115], [-0.13, 0.5, 0.115]], M.STONE, [[1, 0], [1, 0], [1, 1], [1, 1]]).face([[0.13, -0.5, -0.02], [0.15, 0.5, -0.02], [0.13, 0.5, 0.115], [0.13, -0.5, 0.115]], M.STONE, [[1, 0], [1, 1], [1, 1], [1, 0]]).face([[-0.13, 0.5, -0.02], [-0.13, -0.5, -0.02], [-0.13, -0.5, 0.115], [-0.13, 0.5, 0.115]], M.STONE, [[1, 1], [1, 0], [1, 0], [1, 1]]);
/** Hangs on a wall behind it: 1 wide, in metres otherwise. Marks: across the stripes. */
export const awning = (): Shape => {
  const shape = new Shape(), out = 1.35, high = 3.30, low = 2.62;
  shape.face([[-0.5, out, low], [-0.5, 0, high], [0.5, 0, high], [0.5, out, low]].reverse() as unknown as Corner[], M.CLOTH, [[1, 0], [1, 1], [0, 1], [0, 0]]).face([[0.5, out, low - 0.20], [-0.5, out, low - 0.20], [-0.5, out, low], [0.5, out, low]], M.CLOTH, [[1, 2], [0, 2], [0, 1.2], [1, 1.2]]);
  return shape.face([[-0.5, out, low - 0.004], [0.5, out, low - 0.004], [0.5, 0, high - 0.004], [-0.5, 0, high - 0.004]].reverse() as unknown as Corner[], M.CLOTH, [[0, 3], [1, 3], [1, 3], [0, 3]]);
};
/** A round table with two chairs. */
export const cafe = (): Shape => {
  const shape = new Shape().tube([[0, 0, 0.71, 0.33, 0.33], [0, 0, 0.735, 0.33, 0.33], [0, 0, 0.736, 0.001, 0.001]], 16, M.STONE).tube([[0, 0, 0, 0.17, 0.17], [0, 0, 0.03, 0.16, 0.16], [0, 0, 0.05, 0.03, 0.03], [0, 0, 0.71, 0.03, 0.03]], 8, M.IRON);
  for (const way of [-1, 1]) {
    const x = way * 0.68;
    shape.box(x - 0.2, x + 0.2, -0.2, 0.2, 0.44, 0.47, M.BLIND);
    for (const [dx, dy] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) shape.bar([x + dx, dy, 0], [x + dx * 0.95, dy * 0.95, 0.45], 0.014, 0.014, 4, M.IRON);
    const back = x + way * 0.2;
    for (const y of [-0.17, 0.17]) shape.bar([back, y, 0.45], [back + way * 0.05, y, 0.86], 0.014, 0.014, 4, M.IRON);
    shape.box(back + way * 0.03 - 0.015, back + way * 0.03 + 0.015, -0.18, 0.18, 0.66, 0.86, M.BLIND);
  }
  return shape;
};
/** Two bicycles on their stands. */
export const bicycles = (): Shape => {
  const shape = new Shape();
  for (const x of [-0.32, 0.32]) {
    for (const y of [-0.52, 0.52]) { const ring = (at: number, r: number) => Array.from({ length: 17 }, (_, i): Corner => { const a = i / 16 * 2 * Math.PI; return [x + at, y + Math.cos(a) * r, 0.34 + Math.sin(a) * r]; }); shape.skin([ring(-0.02, 0.33), ring(0.02, 0.33), ring(0.02, 0.30), ring(-0.02, 0.30), ring(-0.02, 0.33)], M.RUBBER); }
    const p: Corner[] = [[x, -0.52, 0.34], [x, -0.08, 0.30], [x, -0.2, 0.78], [x, 0.36, 0.80], [x, 0.52, 0.34], [x, 0.33, 0.95]];
    for (const [a, b] of [[0, 1], [0, 2], [1, 2], [2, 3], [1, 3], [3, 4], [3, 5]]) shape.bar(p[a], p[b], 0.017, 0.017, 5, M.PAINT, [0.5, 2]);
    shape.bar([x - 0.24, 0.30, 0.98], [x + 0.24, 0.30, 0.98], 0.012, 0.012, 5, M.RUBBER).box(x - 0.06, x + 0.06, -0.34, -0.10, 0.84, 0.89, M.RUBBER);
  }
  return shape;
};
/** A box of evergreens before a door. */
export const planter = (): Shape => {
  const shape = new Shape().box(-0.45, 0.45, -0.22, 0.22, 0, 0.5, M.BLIND);
  const random = seeded(5);
  for (let i = 0; i < 46; i++) { const x = (random() * 2 - 1) * 0.42, y = (random() * 2 - 1) * 0.2, a = random() * 6.28, z = 0.5 + random() * 0.42, r = 0.13; const first = shape.count; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) shape.vertices.push(x + Math.cos(a) * r * p, y + Math.sin(a) * r * p, z + r * q, x * 1.2, y * 2, 0.8, M.PLANT, i * 2 + (p + 1) / 2 * 0.999, (q + 1) / 2); shape.indices.push(first, first + 1, first + 2, first, first + 2, first + 3); }
  return shape;
};
/** What darkens the ground under and beside a thing: 1 wide and 1 long; the shader draws it out along the sun. */
export const patch = (): Shape => new Shape().face([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], 0, [[-1, -1], [1, -1], [1, 1], [-1, 1]]);
