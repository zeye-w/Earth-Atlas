/**
 * What one sees close by on foot, as small meshes without Cesium:
 * vehicles, trees with single branches and leaves, and what stands on a
 * pavement. x to the right, y ahead, z up. Nine numbers a vertex: place,
 * normal, material, and two that the material explains (streetLife.ts).
 */
export const M = { RUBBER: 4, PAINT: 5, GLASS: 6, METAL: 7, HEAD: 8, TAIL: 9, BARK: 10, LEAF: 11, NEEDLE: 12, WOOD: 13, IRON: 14, CLOTH: 15, STONE: 16, BROLLY: 18, PLANT: 19, HUB: 20, BLIND: 21, GRILLE: 22, WALL: 23, RAIL: 24, LAMP: 25, PIT: 27, COVER: 29 } as const;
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

/** Open, its handle's end at the origin. */
export const umbrella = (): Shape => {
  const rim = (r: number, z: number) => Array.from({ length: 9 }, (_, i): Corner => [Math.cos(i * Math.PI / 4) * r, 0.03 + Math.sin(i * Math.PI / 4) * r, z]);
  return new Shape().skin([rim(0.56, 0.50), rim(0.42, 0.63), rim(0.2, 0.71), rim(0.01, 0.74)], M.BROLLY, () => [0, 0], true).bar([0, 0.03, -0.10], [0, 0.03, 0.74], 0.009, 0.009, 5, M.BROLLY);
};

/** One wheel, its middle at the height of its radius; `way`: the side it faces. */
function wheel(shape: Shape, x: number, y: number, r: number, wide: number, way: 1 | -1, SIDES = 20): void {
  const ring = (at: number, radius: number) => Array.from({ length: SIDES + 1 }, (_, i): Corner => { const a = way * i / SIDES * 2 * Math.PI; return [at, y + Math.cos(a) * radius, r + Math.sin(a) * radius]; });
  shape.skin([ring(x - way * wide, r * 0.98), ring(x - way * 0.03, r), ring(x - way * 0.008, r * 0.96), ring(x, r * 0.88), ring(x - way * 0.006, r * 0.73)], M.RUBBER);
  // The rim's edge stands out, its spokes lie deeper.
  shape.skin([ring(x - way * 0.004, r * 0.74), ring(x - way * 0.012, r * 0.69), ring(x - way * 0.045, r * 0.67)], M.METAL).disc(x - way * 0.040, y, r, r * 0.68, way, M.HUB, SIDES);
}

/** At a height between 0 and 1 of a shell: half width, front, rear. */
type Ring = readonly [number, number, number];
/** A bulging body: at every height an outline that is nearly straight along the sides and bowed round the ends. `rings` by share of the height; `rise`: how high it is at a place along it. */
class Shell {
  private readonly rings: ReadonlyArray<readonly [number, ...Ring]>;
  readonly low: number;
  readonly rise: (y: number) => number;
  constructor(rings: ReadonlyArray<readonly [number, ...Ring]>, low: number, rise: (y: number) => number) { this.rings = rings; this.low = low; this.rise = rise; }
  ring(t: number): Ring {
    const { rings } = this; let k = 0;
    while (k + 2 < rings.length && t > rings[k + 1][0]) k++;
    const [a, w, f, r] = rings[k], [b, W, F, R] = rings[k + 1], share = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return [w + (W - w) * share, f + (F - f) * share, r + (R - r) * share];
  }
  /** Place and outward normal; `along` from -1 (rear) to 1 (front), or, at the `ends`, `across` from -1 to 1. */
  at(along: number, side: number, t: number, out = 0): [Corner, Corner] {
    const [w, front, rear] = this.ring(t), half = (front - rear) / 2, q = Math.min(1, Math.abs(along)), x = side * w * Math.cbrt(Math.max(0, 1 - q ** 9)), y = (front + rear) / 2 + along * half, z = this.low + (this.rise(y) - this.low) * t;
    const D = 0.05, [w0, f0, r0] = this.ring(t - D), [w1, f1, r1] = this.ring(t + D), high = Math.max(0.05, (Math.min(1, t + D) - Math.max(0, t - D)) * (this.rise(y) - this.low));
    let nx = 3 * (Math.abs(x) / w) ** 2 / w * Math.sign(side), ny = 9 * q ** 8 / half * Math.sign(along); const size = Math.hypot(nx, ny) || 1; nx /= size; ny /= size;
    const nz = -(Math.abs(nx) * (w1 - w0) + Math.abs(ny) * (along > 0 ? f1 - f0 : r0 - r1)) / high, long = Math.hypot(1, nz), n: Corner = [nx / long, ny / long, nz / long];
    return [[x + n[0] * out, y + n[1] * out, z + n[2] * out], n];
  }
}
/** `along` where the outline is so far (-1 to 1) from the middle, at the front (1) or rear (-1). */
const atEnd = (across: number, end: 1 | -1): [number, number] => [end * (1 - Math.min(1, Math.abs(across)) ** 3) ** (1 / 9), across < 0 ? -1 : 1];
/** All round a shell, from the middle of its front by the right side. `sides`: the places wanted along its sides. */
const round = (sides: readonly number[], fine = true): Array<[number, number]> => {
  const ends = fine ? [0, 0.2, 0.4, 0.58, 0.72, 0.83, 0.91, 0.96] : [0, 0.45, 0.8, 0.95], right: Array<[number, number]> = [...ends.map((x) => atEnd(x || 1e-6, 1)), ...[...sides].sort((a, b) => b - a).map((a): [number, number] => [a, 1]), ...[...ends].reverse().map((x) => atEnd(x || 1e-6, -1))];
  return [...right, ...right.map(([a]): [number, number] => [a, -1]).reverse()];
};

interface Car {
  wide: number; long: number;
  /** Height of the shoulder at places along it, front to rear. */ shoulder: ReadonlyArray<readonly [number, number]>;
  /** Foot of the windscreen, the roof's front and rear, foot of the rear window. */ cabin: readonly [number, number, number, number];
  roof: number; wheels: readonly [number, number]; radius: number;
  /** Behind the front door, and the end of the rear one; between them the glass is interrupted. */ doors: readonly [number, number, number];
  /** No windows behind the front doors. */ panel?: boolean;
}
/** Height at a place from a line of them, front to rear, rounded at its corners. */
const along = (line: ReadonlyArray<readonly [number, number]>) => (y: number): number => {
  const at = (v: number) => { let k = 0; while (k + 2 < line.length && v < line[k + 1][0]) k++; const [a, h] = line[k], [b, H] = line[k + 1], t = Math.min(1, Math.max(0, (v - a) / (b - a))); return h + (H - h) * t; };
  return (at(y - 0.1) + at(y) * 2 + at(y + 0.1)) / 4;
};

/** A car in metres. Marks of its paint: along the doors (whole numbers at their joints) and metres below the shoulder; 9 on top. */
function vehicle({ wide, long, shoulder, cabin, roof, wheels, radius, doors, panel }: Car, fine: boolean): Shape {
  const shape = new Shape(), half = wide / 2, L = long / 2, LOW = 0.19, line = along(shoulder), [foot, front, back, tail] = cabin;
  const body = new Shell([[0, half * 0.93, L - 0.09, -L + 0.10], [0.14, half * 0.975, L - 0.015, -L + 0.02], [0.36, half * 0.995, L, -L], [0.60, half, L - 0.012, -L + 0.008], [0.74, half * 0.992, L - 0.035, -L + 0.02], [0.80, half * 0.968, L - 0.055, -L + 0.03], [0.93, half * 0.945, L - 0.11, -L + 0.06], [1, half * 0.90, L - 0.17, -L + 0.10]], LOW, line);
  const door = (y: number) => y > doors[1] ? (doors[0] - y) / (doors[0] - doors[1]) : 1 + (doors[1] - y) / (doors[1] - doors[2]);
  // Cut out round the wheels.
  const R = radius + 0.055, arch = (y: number) => Math.max(LOW, ...wheels.map((at) => Math.abs(y - at) < R ? radius + Math.sqrt(R * R - (y - at) ** 2) : 0));
  const stops = [...wheels.flatMap((at) => (fine ? [-1, -0.97, -0.85, -0.65, -0.35, 0, 0.35, 0.65, 0.85, 0.97, 1] : [-1, -0.8, 0, 0.8, 1]).map((v) => at + v * R)), ...doors, foot, tail, 0].filter((y) => Math.abs(y) < L * 0.86).sort((a, b) => b - a).filter((y, i, all) => !i || all[i - 1] - y > 0.012);
  const ring = round(stops.map((y) => y / L), fine), heights = fine ? [0, 0.07, 0.14, 0.25, 0.36, 0.48, 0.60, 0.68, 0.74, 0.80, 0.87, 0.93, 0.97, 1] : [0, 0.14, 0.36, 0.74, 0.80, 0.93, 1];
  const grid = (rows: Array<Array<[Corner, Corner]>>, part: number, mark: (at: Corner, k: number, i: number) => readonly [number, number]) => {
    const first = shape.count, across = rows[0].length;
    rows.forEach((row, k) => row.forEach(([p, n], i) => { shape.vertices.push(...p, ...n, part, ...mark(p, k, i)); if (k + 1 < rows.length && i + 1 < across) { const a = first + k * across + i; shape.indices.push(a, a + 1, a + across + 1, a, a + across + 1, a + across); } }));
  };
  grid(heights.map((t) => ring.map(([a, side]) => {
    const [p, n] = body.at(a, side, t), least = Math.abs(a) < 0.9 ? arch(p[1]) : LOW;
    if (p[2] >= least) return [p, n];
    const lifted = body.at(a, side, (least - LOW) / (line(p[1]) - LOW));
    return [[lifted[0][0] + side * 0.006, lifted[0][1], lifted[0][2]], lifted[1]];
  })), M.PAINT, (p) => [door(p[1]), line(p[1]) - p[2]]);
  // Bonnet, boot and what lies under the glass: over the shoulder's outline, a little domed.
  const [, tip, end] = body.ring(1), across = fine ? [-1, -0.94, -0.8, -0.5, 0, 0.5, 0.8, 0.94, 1] : [-1, -0.7, 0, 0.7, 1], lengthwise = (of: Array<[number, number]>) => of.slice(0, of.length / 2).map(([a]) => a).reverse(), lines = lengthwise(ring);
  const deck = (a: number, u: number): Corner => { const [p] = body.at(a, 1, 1), dome = 0.045 * (1 - Math.abs(a) ** 6); return [p[0] * u, p[1], p[2] + dome * (1 - Math.abs(u) ** 2.6) - 0.014 * Math.exp(-(((Math.abs(u) - 0.62) / 0.05) ** 2)) * (p[1] > foot ? 1 : 0)]; };
  const facing = (p: (a: number, u: number) => Corner) => (a: number, u: number): [Corner, Corner] => {
    const E = 0.004, A = p(Math.min(1, a + E), u), B = p(Math.max(-1, a - E), u), C = p(a, Math.min(1, u + E)), D = p(a, Math.max(-1, u - E)), v = A.map((x, i) => x - B[i]), w = C.map((x, i) => x - D[i]), n = [w[1] * v[2] - w[2] * v[1], w[2] * v[0] - w[0] * v[2], w[0] * v[1] - w[1] * v[0]], size = Math.hypot(...n);
    return [p(a, u), size > 1e-9 && n[2] > 0 ? [n[0] / size, n[1] / size, n[2] / size] : [0, 0, 1]];
  };
  grid(lines.map((a) => across.map((u) => facing(deck)(a, u))), M.PAINT, ([x, y], _, i) => [y > foot ? (y - foot) / (tip - foot) : y < tail ? 2 + (tail - y) / (tail - end) : 1.5, 9 + Math.abs(across[i]) + x * 0]);
  // Dark below, and inside the arches.
  shape.box(-half * 0.84, half * 0.84, wheels[1] - R, wheels[0] + R, 0.17, LOW + 0.05, M.RUBBER).box(-half * 0.6, half * 0.6, -L + 0.22, L - 0.22, 0.18, LOW + 0.05, M.RUBBER);
  for (const way of [-1, 1] as const) for (const y of wheels) {
    const lip = Array.from({ length: 13 }, (_, i) => { const c = Math.cos(i / 12 * Math.PI) * R, z = Math.max(LOW, radius + Math.sin(i / 12 * Math.PI) * R); return [y + c, z, Math.abs(body.at((y + c) / L, way, (z - LOW) / (line(y + c) - LOW))[0][0])]; });
    const row = (inset: number) => lip.map(([v, z, x]): Corner => [way * (x - inset), v, z]);
    shape.skin(way > 0 ? [row(0.28), row(0.0)] : [row(0.0), row(0.28)], M.RUBBER).box(way * (half - 0.27) - 0.02, way * (half - 0.27) + 0.02, y - R, y + R, LOW, radius + R, M.RUBBER);
    wheel(shape, way * (half - 0.022), y, radius, 0.21, way, fine ? 20 : 9);
  }
  // Pillars and roof.
  const belt = Math.min(line(foot), line(tail)) - 0.015, crown = roof - 0.035, w = half * 0.915, W = half * 0.735;
  const house = new Shell([[0, w, foot, tail], [0.55, w * 0.42 + W * 0.58, foot * 0.42 + front * 0.58, tail * 0.42 + back * 0.58], [0.90, W, front, back], [0.965, W * 0.955, front - 0.045, back + 0.045], [1, W * 0.88, front - 0.13, back + 0.13]], belt, () => crown);
  const sides = fine ? [0.93, 0.89, 0.84, 0.78, 0.7, 0.6, 0.4, 0.2, 0, -0.2, -0.4, -0.6, -0.7, -0.78, -0.84, -0.89, -0.93] : [0.9, 0.8, 0.5, 0, -0.5, -0.8, -0.9];
  grid((fine ? [0, 0.15, 0.35, 0.55, 0.75, 0.90, 0.965, 1] : [0, 0.55, 0.90, 1]).map((t) => round(sides, fine).map(([a, side]) => house.at(a, side, t))), M.PAINT, () => [1.5, 9]);
  const lid = (a: number, u: number): Corner => { const [p] = house.at(a, 1, 1); return [p[0] * u, p[1], p[2] + 0.035 * (1 - Math.abs(a) ** 4) * (1 - Math.abs(u) ** 2.4)]; };
  grid(lengthwise(round(sides, fine)).map((a) => across.map((u) => facing(lid)(a, u))), M.PAINT, () => [1.5, 9]);
  // Glass, a hair outside the shell. Marks: across and up each pane, each kind of pane from its own whole number.
  const pane = (spots: Array<[number, number]>, from: number, to: number, kind: number) => {
    const up = [from, 0.35, 0.55, to];
    grid(up.map((t) => spots.map(([a, side]) => house.at(a, side, t, fine ? 0.011 : 0.03))), M.GLASS, (_, k, i) => [kind + i / (spots.length - 1) * 0.999, (up[k] - from) / (to - from)]);
  };
  const share = (y: number) => (y - (foot + tail) / 2) / ((foot - tail) / 2), row = (a: number, b: number, side: number) => Array.from({ length: fine ? 9 : 4 }, (_, i): [number, number] => [a + (b - a) * i / (fine ? 8 : 3), side]);
  const wide_pane = [-0.91, -0.87, -0.83, -0.72, -0.58, -0.4, -0.2, 0.001, 0.2, 0.4, 0.58, 0.72, 0.83, 0.87, 0.91];
  pane([...wide_pane].map((x) => atEnd(x, 1)), 0.03, 0.88, 0);
  if (!panel) pane([...wide_pane].reverse().map((x) => atEnd(x, -1)), roof > 1.6 ? 0.18 : 0.08, 0.86, 1);
  const first = Math.min(0.83, share(foot) - 0.17), pillar = share(doors[1]), last = share(doors[2] + 0.12);
  for (const side of [1, -1] as const) {
    const set: Array<[number, number]> = panel ? [[first, pillar + 0.03]] : [[first, pillar + 0.035], [pillar - 0.035, Math.max(-0.60, last)], ...(Math.max(-0.60, last) > -0.55 ? [[Math.max(-0.60, last) - 0.05, -0.84] as [number, number]] : [[-0.66, -0.86] as [number, number]])];
    for (const [a, b] of set) pane(side > 0 ? row(a, b, 1) : row(b, a, -1), 0.05, 0.86, 2);
    // Handles and mirrors.
    for (const at of [doors[1] + 0.17, ...(panel ? [] : [doors[2] + 0.17])]) { const x = side * Math.abs(body.at(at / L, side, 0.84)[0][0]), z = LOW + (line(at) - LOW) * 0.845; shape.box(x - 0.018, x + 0.018, at - 0.09, at + 0.09, z - 0.013, z + 0.013, M.PAINT, [1.5, 9]); }
    const m = side * (half + 0.045), at = foot - 0.36, z = belt + 0.10;
    shape.tube([[m, at, z - 0.065, 0.05, 0.03], [m, at, z - 0.05, 0.088, 0.052], [m, at, z + 0.04, 0.092, 0.055], [m, at, z + 0.065, 0.06, 0.03], [m, at, z + 0.066, 0.002, 0.002]], 10, M.PAINT, [1.5, 9]).box(m - side * 0.20, m - side * 0.06, at - 0.02, at + 0.02, z - 0.055, z - 0.02, M.RUBBER);
    shape.face(([[m - 0.07, at - 0.056, z - 0.045], [m + 0.07, at - 0.056, z - 0.045], [m + 0.07, at - 0.056, z + 0.04], [m - 0.07, at - 0.056, z + 0.04]] as Corner[]), M.METAL);
  }
  // Lamps, grille and vents lie on the shell too. Marks: across and up.
  const patch = (from: number, to: number, end: 1 | -1, low: number, high: number, part: number, out = 0.008, slant = 0) => {
    const spots = Array.from({ length: 9 }, (_, i) => from + (to - from) * i / 8), order = end > 0 ? spots : [...spots].reverse();
    grid([0, 0.5, 1].map((v) => order.map((x) => { const [a, side] = atEnd(x, end), lean = slant * (Math.abs(x) - Math.min(Math.abs(from), Math.abs(to))); return body.at(a, side, low + (high - low) * v + lean * (1 - v), fine ? out : 0.03); })), part, (_, k, i) => [Math.abs(order[i]), k / 2]);
  };
  patch(0.50, 0.965, 1, 0.70, 0.90, M.HEAD, 0.010, 0.10); patch(-0.965, -0.50, 1, 0.70, 0.90, M.HEAD, 0.010, 0.10);
  patch(0.52, 0.97, -1, 0.68, 0.88, M.TAIL, 0.010); patch(-0.97, -0.52, -1, 0.68, 0.88, M.TAIL, 0.010);
  patch(-0.46, 0.46, 1, 0.62, 0.86, M.GRILLE); patch(-0.70, 0.70, 1, 0.10, 0.34, M.GRILLE); patch(-0.72, 0.72, -1, 0.02, 0.17, M.GRILLE);
  for (const end of [1, -1] as const) {
    const low = end > 0 ? 0.44 : LOW + (line(-L) - LOW) * 0.60, y = end * (L + 0.014), marks: Array<[number, number]> = [[2, 0], [2.999, 0], [2.999, 1], [2, 1]];
    shape.box(-0.265, 0.265, Math.min(y, y - end * 0.05), Math.max(y, y - end * 0.05), low - 0.005, low + 0.115, M.RUBBER).face([[end * 0.26, y + end * 0.004, low], [end * -0.26, y + end * 0.004, low], [end * -0.26, y + end * 0.004, low + 0.11], [end * 0.26, y + end * 0.004, low + 0.11]], M.STONE, marks);
  }
  return shape;
}
/** 1.85 by 4.6 by 1.45 m; `fine`: with all its corners, for close by. */
export const saloon = (fine = true): Shape => vehicle({ wide: 1.85, long: 4.6, roof: 1.45, radius: 0.335, wheels: [1.42, -1.36], cabin: [1.10, 0.32, -0.92, -1.74], doors: [0.86, -0.12, -1.02],
  shoulder: [[2.3, 0.70], [2.0, 0.80], [1.1, 0.94], [-1.6, 1.00], [-2.3, 0.97]] }, fine);
/** 1.9 by 4.6 by 1.68 m. */
export const suv = (fine = true): Shape => vehicle({ wide: 1.9, long: 4.6, roof: 1.68, radius: 0.37, wheels: [1.42, -1.36], cabin: [1.10, 0.40, -1.72, -2.12], doors: [0.88, -0.08, -1.02],
  shoulder: [[2.3, 0.86], [2.0, 0.98], [1.1, 1.08], [-1.6, 1.12], [-2.3, 1.10]] }, fine);
/** 2.0 by 5.4 by 2.3 m. */
export const van = (fine = true): Shape => vehicle({ wide: 2.0, long: 5.4, roof: 2.3, radius: 0.36, wheels: [1.80, -1.62], cabin: [2.10, 1.30, -2.52, -2.62], doors: [1.72, 0.72, -1.0], panel: true,
  shoulder: [[2.7, 0.90], [2.4, 1.06], [2.0, 1.20], [-2.7, 1.24]] }, fine);
/** 2.5 by 11 by 3.1 m. */
export function bus(): Shape {
  const shape = new Shape(), corner = 0.28, ring = (grow: number, z: number): Corner[] => {
    const out: Corner[] = [];
    for (const [x, y, from] of [[1.25 - corner, 5.5 - corner, 0], [-1.25 + corner, 5.5 - corner, 1], [-1.25 + corner, -5.5 + corner, 2], [1.25 - corner, -5.5 + corner, 3]] as const) for (let i = 0; i <= 3; i++) { const a = (from + i / 3) * Math.PI / 2; out.push([x + Math.cos(a) * (corner + grow), y + Math.sin(a) * (corner + grow), z]); }
    return [...out, out[0]];
  };
  shape.skin([ring(-0.03, 0.30), ring(0, 0.42), ring(0, 1.10)], M.PAINT, () => [1.5, 9]).skin([ring(-0.012, 1.10), ring(-0.03, 2.62)], M.GLASS, (along, across) => [4 + along * 26 % 1.0001 * 0.999, across]);
  shape.skin([ring(0, 2.62), ring(0, 2.95), ring(-0.10, 3.07), ring(-0.5, 3.1)], M.PAINT, () => [1.5, 9]).face(ring(-0.5, 3.1).slice(0, -1), M.PAINT, [[1.5, 9]]);
  for (const y of [3.4, -2.6]) for (const way of [-1, 1] as const) { shape.disc(way * 1.254, y, 0.50, 0.56, way, M.RUBBER); wheel(shape, way * 1.268, y, 0.48, 0.3, way); }
  for (const x of [-0.95, 0.95]) shape.box(x - 0.17, x + 0.17, 5.44, 5.52, 0.62, 0.78, M.HEAD).box(x - 0.1, x + 0.1, -5.52, -5.44, 0.75, 1.0, M.TAIL);
  // Destination board, roof unit, mirrors.
  shape.box(-0.85, 0.85, 5.49, 5.515, 2.66, 2.88, M.HEAD, [0.2, 0.5]).box(-0.8, 0.8, -1.6, 1.4, 3.06, 3.24, M.STONE).box(-1.0, 1.0, 5.44, 5.512, 0.34, 0.52, M.GRILLE);
  for (const way of [-1, 1]) shape.box(way * 1.36 - 0.07, way * 1.36 + 0.07, 5.52, 5.62, 1.95, 2.35, M.RUBBER).box(Math.min(way * 1.2, way * 1.36), Math.max(way * 1.2, way * 1.36), 5.5, 5.54, 2.36, 2.40, M.RUBBER);
  return shape;
}

const seeded = (seed: number) => { let state = seed >>> 0; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; };

/** Marks of bark: the share of the way round, and in one number a girth for the whole piece (its radius times 2000, 200 more on conifers) and the way up, from -0.05 to 1.9 (streetLife.ts: VS). */
const barkMark = (share: number, radius: number, up: number, conifer = false): [number, number] => [share, Math.round(radius * 2_000) + (conifer ? 200 : 0) + (Math.max(-0.05, Math.min(1.9, up)) + 0.05) / 2];
/** Twigs are too thin for a pattern. */
const TWIG = barkMark(0, 0.001, 0.5);
/** From pairs of height and value, straight between them. */
const measured = (table: ReadonlyArray<readonly [number, number]>, z: number): number => {
  const i = Math.max(1, table.findIndex(([at]) => at >= z)), [a, v] = table[i - 1], [b, w] = table[i];
  return z > table[table.length - 1][0] ? table[table.length - 1][1] : v + (w - v) * Math.max(0, (z - a) / (b - a));
};

const GIRTH = [[0, 0.0235], [0.05, 0.0222], [0.15, 0.0205], [0.25, 0.0190], [0.33, 0.0145], [0.42, 0.0090], [0.60, 0.0030]] as const;
/** A stem with roots that stand out at its foot; `middle` is where its axis runs. Every root has a row of corners along its back. */
function stem(shape: Shape, seed: number, middle: (z: number) => readonly [number, number], girth: ReadonlyArray<readonly [number, number]>, rows: readonly number[], roots: number, between: number, conifer = false): void {
  const random = seeded(seed * 77 + 5), first = random() * 6, backs = Array.from({ length: roots }, (_, i) => ({ turn: first + (i + 0.55 * (random() - 0.5)) / roots * 2 * Math.PI, strong: 0.45 + 0.6 * random() }));
  backs.push({ turn: backs[0].turn + 2 * Math.PI, strong: backs[0].strong });
  const sides = roots * between, lobes = random() * 6, spots = Array.from({ length: sides + 1 }, (_, i) => {
    const k = Math.min(roots - 1, Math.floor(i / between)), t = i / between - k, a = backs[k], b = backs[k + 1];
    // Hollow between two roots, rounded on their backs.
    return { turn: a.turn + (b.turn - a.turn) * t, root: (a.strong * (1 - t) + b.strong * t) * Math.abs(Math.cos(Math.PI * t)) ** 1.6 * (Math.abs(t - 0.5) < 0.01 ? 0 : 1) };
  });
  shape.skin(rows.map((z) => {
    const [x, y] = middle(z), r = measured(girth, z), low = Math.max(0, z), flare = 0.22 * Math.exp(-low / 0.030);
    return spots.map(({ turn, root }): Corner => {
      const uneven = 1 + 0.045 * Math.sin(turn * 2 + lobes + z * 9) + 0.03 * Math.sin(turn * 3 - lobes * 2 - z * 21), out = r * (uneven + flare + root * (0.78 * Math.exp(-low / 0.024) + 0.12 * Math.exp(-low / 0.12)));
      return [x + Math.cos(turn) * out, y + Math.sin(turn) * out, z];
    });
  }), M.BARK, (share, k) => barkMark((spots[Math.round(share * sides)].turn - spots[0].turn) / (2 * Math.PI), girth[1][1], rows[Math.round(k * (rows.length - 1))], conifer), true);
}
/** A bough along points with a radius each, bent smoothly; `up` is the way up to its beginning. */
function bough(shape: Shape, points: readonly Corner[], radii: readonly number[], sides: number, up: number): void {
  let side: number[] = [0, 0, 0], way = up;
  const ways: number[] = [], rows = points.map((point, k) => {
    const before = points[Math.max(0, k - 1)], after = points[Math.min(points.length - 1, k + 1)], d = after.map((v, j) => v - before[j]), long = Math.hypot(...d) || 1, w = d.map((v) => v / long);
    // The first side carried along, so that the bark does not twist.
    if (!k) side = Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const lean = side[0] * w[0] + side[1] * w[1] + side[2] * w[2], u = side.map((v, j) => v - w[j] * lean), size = Math.hypot(...u) || 1;
    side = u.map((v) => v / size);
    const v = [w[1] * side[2] - w[2] * side[1], w[2] * side[0] - w[0] * side[2], w[0] * side[1] - w[1] * side[0]];
    // Trees are about 0.72 times as wide as high.
    if (k) way += Math.hypot((point[0] - points[k - 1][0]) * 0.72, (point[1] - points[k - 1][1]) * 0.72, point[2] - points[k - 1][2]);
    ways.push(way);
    return Array.from({ length: sides + 1 }, (_, i): Corner => { const c = Math.cos(i / sides * 2 * Math.PI) * radii[k], s = Math.sin(i / sides * 2 * Math.PI) * radii[k]; return [point[0] + side[0] * c + v[0] * s, point[1] + side[1] * c + v[1] * s, point[2] + side[2] * c + v[2] * s]; });
  });
  shape.skin(rows, M.BARK, (share, k) => barkMark(share, radii[Math.min(1, radii.length - 1)], ways[Math.round(k * (points.length - 1))]), true);
}

/** A broad tree, 1 wide and 1 high: stem, boughs, twigs, and sprays of leaves in clumps. Marks of a spray: its corner; the shader cuts the leaves. */
export function leafyTree(seed: number, sprays = 560, simple = false): Shape {
  const shape = new Shape(), random = seeded(seed), around = (r: number) => (random() * 2 - 1) * r;
  const lean = around(0.02), sway = seed % 7;
  // It leans a little and bends on its way up; the crown stays where it is.
  const middle = (z: number): [number, number] => { const free = Math.min(1, Math.max(0, z) / 0.25); return [lean * Math.min(1, z / 0.40) + 0.0065 * free * Math.sin(z * 13 + sway), 0.0075 * free * Math.sin(z * 11 + sway * 2)]; };
  if (simple) stem(shape, seed, middle, GIRTH, [-0.015, 0.02, 0.07, 0.25, 0.42, 0.60], 4, 2);
  else stem(shape, seed, middle, GIRTH, [-0.015, 0.007, 0.022, 0.045, 0.085, 0.15, 0.24, 0.32, 0.42, 0.60], 4, 4);
  const clumps: Corner[] = [];
  const BOUGHS = 9;
  for (let i = 0; i < BOUGHS; i++) {
    const turn = (i + 0.5 * random()) / BOUGHS * 2 * Math.PI * 2.4, up = i / (BOUGHS - 1), reach = 0.34 * Math.sin(Math.PI * (0.28 + 0.62 * up)) + 0.02, from: Corner = [lean * (0.6 + up * 0.4), 0, 0.24 + 0.17 * up], to: Corner = [Math.cos(turn) * reach, Math.sin(turn) * reach, 0.48 + 0.36 * up + around(0.03)];
    const mid: Corner = [from[0] + (to[0] - from[0]) * 0.5, from[1] + (to[1] - from[1]) * 0.5, from[2] + (to[2] - from[2]) * 0.62];
    // It parts from the stem steeply, thicker where it leaves, and bends outwards.
    const thick = Math.min(0.0125, measured(GIRTH, from[2]) * 0.8), [ax, ay] = middle(from[2] - 0.045), [bx, by] = middle(from[2]), out = measured(GIRTH, from[2]) * 0.9;
    const root: Corner = [ax, ay, from[2] - 0.045], fork: Corner = [bx + Math.cos(turn) * out, by + Math.sin(turn) * out, from[2] + 0.004], bend: Corner = [fork[0] + (mid[0] - fork[0]) * 0.44, fork[1] + (mid[1] - fork[1]) * 0.44, fork[2] + (mid[2] - fork[2]) * 0.52];
    if (simple) bough(shape, [root, mid, to], [thick, 0.008, 0.0035], 4, root[2]); else bough(shape, [root, fork, bend, mid, to], [thick * 1.15, thick, thick * 0.84, 0.0078, 0.0032], 6, root[2]);
    clumps.push(to, [mid[0] * 1.25 + around(0.05), mid[1] * 1.25 + around(0.05), mid[2] + 0.06]);
    for (let k = 0; k < (simple ? 0 : 7); k++) {
      const t = 0.25 + 0.75 * random(), base = t < 0.5 ? bend.map((v, j) => v + (mid[j] - v) * t * 2) : mid.map((v, j) => v + (to[j] - v) * (t * 2 - 1)), end: Corner = [base[0] + around(0.13) + Math.cos(turn) * 0.05, base[1] + around(0.13) + Math.sin(turn) * 0.05, base[2] + 0.03 + random() * 0.10];
      shape.bar(base as unknown as Corner, end, 0.0034, 0.0015, 3, M.BARK, TWIG);
      for (let j = 0; j < 2; j++) shape.bar(end, [end[0] + around(0.06), end[1] + around(0.06), end[2] + random() * 0.06], 0.0016, 0.0008, 3, M.BARK, TWIG);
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
  const girth = [[0, 0.034], [0.05, 0.031], [0.12, 0.028], [0.98, 0.003]] as const, near = TIERS > 12;
  stem(shape, seed, (z) => [0.004 * Math.sin(z * 9), 0.004 * Math.sin(z * 7 + 1)], girth, near ? [-0.03, 0.004, 0.018, 0.04, 0.12, 0.4, 0.98] : [-0.03, 0.03, 0.98], near ? 5 : 4, near ? 3 : 2, true);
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
/** Along the top of a wall behind it, 1 wide: the profile steps out and up. */
export const cornice = (): Shape => {
  const shape = new Shape(), line: ReadonlyArray<readonly [number, number]> = [[0, -0.62], [0.07, -0.60], [0.07, -0.42], [0.20, -0.34], [0.34, -0.28], [0.34, -0.06], [0.38, -0.04], [0.38, 0.05], [-0.1, 0.07]];
  for (let i = 0; i + 1 < line.length; i++) { const [a, z] = line[i], [b, Z] = line[i + 1]; shape.face([[0.5, a, z], [-0.5, a, z], [-0.5, b, Z], [0.5, b, Z]], M.WALL); }
  for (const way of [-1, 1]) { const end = line.map(([y, z]): Corner => [way * 0.5, y, z]); shape.face(way > 0 ? [...end].reverse() : end, M.WALL); }
  return shape;
};
/** On a wall behind it, 1 wide: a slab and iron railings. */
export const balcony = (): Shape => {
  const shape = new Shape().box(-0.5, 0.5, 0, 0.72, -0.16, 0, M.WALL), top = 0.98;
  shape.face([[0.5, 0.69, 0], [-0.5, 0.69, 0], [-0.5, 0.69, top], [0.5, 0.69, top]], M.RAIL, [[0, 0], [1, 0], [1, 1], [0, 1]]).box(-0.5, 0.5, 0.665, 0.715, top, top + 0.045, M.IRON);
  for (const way of [-1, 1]) shape.face([[way * 0.497, 0, 0], [way * 0.497, 0.69, 0], [way * 0.497, 0.69, top], [way * 0.497, 0, top]], M.RAIL, [[0, 0], [0.28, 0], [0.28, 1], [0, 1]]).box(way * 0.497 - 0.012, way * 0.497 + 0.012, 0, 0.7, top, top + 0.045, M.IRON);
  for (const x of [-0.4, 0.4]) shape.box(x - 0.05, x + 0.05, 0, 0.45, -0.36, -0.16, M.WALL);
  return shape;
};
/** The outdoor half of an air conditioner, on brackets. */
export const unit = (): Shape => {
  const shape = new Shape().box(-0.41, 0.41, 0.10, 0.40, 0, 0.56, M.STONE), ring = (r: number, y: number) => Array.from({ length: 17 }, (_, i): Corner => { const a = i / 16 * 2 * Math.PI; return [0.10 - Math.cos(a) * r, y, 0.28 + Math.sin(a) * r]; });
  shape.skin([ring(0.235, 0.402), ring(0.215, 0.412)], M.RUBBER);
  for (let k = 0; k < 4; k++) shape.skin([ring(0.05 + k * 0.05, 0.406), ring(0.03 + k * 0.05, 0.409)], M.RUBBER);
  for (const x of [-0.3, 0.3]) shape.box(x - 0.02, x + 0.02, 0, 0.40, -0.05, 0, M.IRON);
  return shape.bar([-0.36, 0.14, 0.1], [-0.46, 0.03, -0.7], 0.022, 0.022, 5, M.STONE);
};
/** A round iron cover in the road, and a grate in the gutter. Marks: across and along, a grate's from 2 on. */
export const cover = (): Shape => {
  const shape = new Shape(), rim = Array.from({ length: 28 }, (_, i): Corner => { const a = i / 28 * 2 * Math.PI; return [Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.014]; });
  return shape.face(rim, M.COVER, rim.map(([x, y]): [number, number] => [x / 0.36, y / 0.36]));
};
export const drain = (): Shape => new Shape().face([[-0.19, -0.30, 0.012], [0.19, -0.30, 0.012], [0.19, 0.30, 0.012], [-0.19, 0.30, 0.012]], M.COVER, [[2, 0], [3, 0], [3, 1], [2, 1]]);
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
/** A round bar along a line of [y, z, radius], bent only in the plane ahead. */
function bend(shape: Shape, line: ReadonlyArray<readonly [number, number, number]>, sides: number, part: number): Shape {
  return shape.skin(line.map(([y, z, r], k) => {
    const [a, b] = line[Math.max(0, k - 1)], [c, d] = line[Math.min(line.length - 1, k + 1)], long = Math.hypot(c - a, d - b) || 1, ahead = (c - a) / long, up = (d - b) / long;
    return Array.from({ length: sides + 1 }, (_, i): Corner => { const t = i / sides * 2 * Math.PI, v = Math.sin(t) * r; return [Math.cos(t) * r, y + up * v, z - ahead * v]; });
  }), part, () => [0, 0], true);
}
/** Rings round the upright axis at `y`: [height, radius]. */
const turned = (line: ReadonlyArray<readonly [number, number]>, y = 0) => line.map(([z, r]) => [0, y, z, r, r] as const);

/** Street lamps: post, arm and light stand where the far ones do (cityStreets.ts), the light at (0, 2.05, 8.36). Marks of the glass: -1 to 1 both ways, from 3 to 4 and 0 to 1 a bowl over small lenses. */
export const modernLamp = (): Shape => {
  const shape = new Shape().box(-0.19, 0.19, -0.19, 0.19, 0, 0.028, M.METAL);
  for (const x of [-0.145, 0.145]) for (const y of [-0.145, 0.145]) shape.tube([[x, y, 0.028, 0.024, 0.024], [x, y, 0.055, 0.024, 0.024], [x, y, 0.056, 0.011, 0.011], [x, y, 0.085, 0.011, 0.011], [x, y, 0.086, 0.001, 0.001]], 6, M.IRON);
  // A wide foot, a shoulder, and the slim pole.
  shape.tube(turned([[0.028, 0.118], [0.05, 0.116], [0.075, 0.100]]), 16, M.METAL).tube(turned([[0.07, 0.098], [1.5, 0.094]]), 16, M.METAL).tube(turned([[1.5, 0.094], [1.53, 0.091], [1.60, 0.077]]), 16, M.METAL);
  const R = 0.72, foot = 7.82, line: Array<[number, number, number]> = [[0, 1.60, 0.076], [0, 4.6, 0.064], [0, foot, 0.050]];
  for (let i = 1; i <= 8; i++) { const t = i / 8 * Math.PI / 2; line.push([R * (1 - Math.cos(t)), foot + R * Math.sin(t), 0.050 - 0.010 * i / 8]); }
  bend(shape, [...line, [1.62, 8.555, 0.034]], 12, M.METAL).tube(turned([[7.70, 0.052], [7.71, 0.062], [7.80, 0.062], [7.81, 0.050]]), 12, M.METAL);
  // The hatch, towards the pavement: a dark joint, the lid in it, its lock.
  const lid = (half: number, low: number, high: number, r: number, part: number) => shape.skin([low, high].map((z) => Array.from({ length: 6 }, (_, i): Corner => { const t = -Math.PI / 2 + half * (i / 2.5 - 1); return [Math.cos(t) * r, Math.sin(t) * r, z]; })), part);
  lid(0.62, 0.50, 1.02, 0.0995, M.RUBBER); lid(0.55, 0.507, 1.013, 0.1025, M.METAL); shape.bar([0, -0.100, 0.94], [0, -0.108, 0.94], 0.012, 0.010, 6, M.IRON);
  // The head: flat below, a low hump above, fins over the lights.
  const ring = (y: number, half: number, low: number, high: number) => Array.from({ length: 17 }, (_, i): Corner => { const t = i / 16 * 2 * Math.PI, s = Math.sin(t), c = Math.cos(t); return [Math.sign(s) * Math.abs(s) ** 0.6 * half, y, c > 0 ? low + 0.02 + (high - low - 0.02) * c ** 0.8 : low + 0.02 - 0.02 * Math.abs(c) ** 0.4]; });
  shape.skin([ring(1.46, 0.002, 8.555, 8.557), ring(1.46, 0.042, 8.505, 8.60), ring(1.62, 0.052, 8.47, 8.605), ring(1.74, 0.115, 8.415, 8.60), ring(1.84, 0.150, 8.395, 8.585), ring(2.10, 0.158, 8.390, 8.555), ring(2.34, 0.150, 8.392, 8.515), ring(2.44, 0.122, 8.398, 8.485), ring(2.475, 0.070, 8.41, 8.46), ring(2.476, 0.002, 8.43, 8.435)], M.METAL, () => [0, 0], true);
  for (let i = -2; i <= 2; i++) shape.box(i * 0.036 - 0.004, i * 0.036 + 0.004, 1.86, 2.16, 8.50, 8.580 - Math.abs(i) * 0.012, M.METAL);
  // Its glass, a shallow bowl that is seen from along the street too, and the photocell on top.
  const bowl = [[8.325, 0.004], [8.333, 0.55], [8.352, 0.86], [8.392, 1]] as const, spot = (along: number, k: number) => [Math.cos(along * 2 * Math.PI) * k, Math.sin(along * 2 * Math.PI) * k] as const;
  shape.skin(bowl.map(([z, k]) => Array.from({ length: 17 }, (_, i): Corner => { const [x, y] = spot(i / 16, k); return [x * 0.118, 2.07 + y * 0.25, z]; })), M.LAMP, (along, across) => { const [x, y] = spot(along, bowl[Math.round(across * 3)][1]); return [3.5 + x / 2, 0.5 + y / 2]; }, true);
  shape.tube([[0, 2.07, 8.374, 0.119, 0.251], [0, 2.07, 8.372, 0.132, 0.264], [0, 2.07, 8.40, 0.134, 0.266]], 16, M.RUBBER);
  return shape.tube([[0, 1.74, 8.59, 0.034, 0.034], [0, 1.74, 8.645, 0.032, 0.032], [0, 1.74, 8.655, 0.001, 0.001]], 8, M.IRON);
};
/** Cast iron, for Paris and London: a plinth, a fluted shaft with rings, a scrolled bracket and a six-sided lantern. */
export const classicLamp = (): Shape => {
  const shape = new Shape(), SIDES = 36;
  // Eight-sided foot, then mouldings.
  for (const [low, high, r, R] of [[0, 0.10, 0.225, 0.225], [0.10, 0.14, 0.225, 0.190], [0.14, 0.66, 0.185, 0.165], [0.66, 0.70, 0.165, 0.195], [0.70, 0.74, 0.195, 0.195], [0.74, 0.80, 0.195, 0.135]]) for (let i = 0; i < 8; i++) {
    const [a, b] = [i - 0.5, i + 0.5].map((v) => v * Math.PI / 4), at = (t: number, k: number, z: number): Corner => [Math.cos(t) * k, Math.sin(t) * k, z];
    shape.face([at(a, r, low), at(b, r, low), at(b, R, high), at(a, R, high)], M.IRON);
  }
  const bead = (z: number, r: number, out: number, high: number) => shape.tube(turned([-1, -0.6, 0.6, 1].map((v) => [z + v * high / 2, r + out * Math.sqrt(1 - v * v)] as const)), 10, M.IRON);
  // Twelve grooves, two points deep and one on the edge between them.
  const fluted = (z: number, r: number): Corner[] => Array.from({ length: SIDES + 1 }, (_, i) => { const t = i / SIDES * 2 * Math.PI, k = i % 3 ? r * 0.86 : r; return [Math.cos(t) * k, Math.sin(t) * k, z]; });
  shape.skin([fluted(0.88, 0.112), fluted(2.55, 0.094)], M.IRON, () => [0, 0], true).skin([fluted(2.80, 0.084), fluted(7.55, 0.054)], M.IRON, () => [0, 0], true);
  shape.tube(turned([[0.78, 0.14], [0.90, 0.106]]), 14, M.IRON); bead(0.84, 0.125, 0.030, 0.07);
  shape.tube(turned([[2.53, 0.094], [2.57, 0.112], [2.70, 0.100], [2.82, 0.082]]), 14, M.IRON); bead(2.60, 0.105, 0.030, 0.07);
  // Capital, the stub that bears the bracket, and its finial.
  shape.tube(turned([[7.52, 0.054], [7.60, 0.062], [7.70, 0.088], [7.73, 0.088], [7.74, 0.050], [8.72, 0.044], [8.76, 0.066], [8.79, 0.066], [8.82, 0.030], [8.88, 0.046], [8.94, 0.030], [9.03, 0.001]]), 10, M.IRON); bead(7.56, 0.056, 0.018, 0.04);
  // The arm bows over to the lantern; under it a scroll.
  const arm: Array<[number, number, number]> = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [2.05 * t, 8.62 + 0.36 * Math.sin(Math.PI * t * 0.80) - 0.03 * t, 0.032 - 0.010 * t]; });
  bend(shape, arm, 6, M.IRON);
  const curl = (y: number, z: number, from: number, turns: number, r: number, end: number, way: 1 | -1, STEPS = 14): Array<[number, number, number]> => Array.from({ length: STEPS + 1 }, (_, i) => { const t = i / STEPS, a = from + way * turns * 2 * Math.PI * t, k = r * (1 - 0.80 * t); return [y + Math.cos(a) * k, z + Math.sin(a) * k, 0.018 - (0.018 - end) * t]; });
  bend(shape, [[0.03, 7.85, 0.020], [0.20, 7.92, 0.020], [0.36, 8.05, 0.019], [0.49, 8.19, 0.018], ...curl(0.38, 8.54, -0.75, 1.35, 0.30, 0.010, 1)], 5, M.IRON);
  bend(shape, curl(1.02, 8.80, 2.4, 1.2, 0.150, 0.008, 1, 12), 4, M.IRON);
  // The lantern: six panes, wider above, held by bars; an iron cap over it.
  const Y = 2.05, corner = (i: number, r: number, z: number): Corner => { const t = (i + 0.5) * Math.PI / 3; return [Math.cos(t) * r, Y + Math.sin(t) * r, z]; }, LOW = 8.08, HIGH = 8.58, r = 0.135, R = 0.215;
  for (let i = 0; i < 6; i++) shape.face([corner(i, r, LOW), corner(i + 1, r, LOW), corner(i + 1, R, HIGH), corner(i, R, HIGH)], M.LAMP, [[-1, -1], [1, -1], [1, 1], [-1, 1]]).bar(corner(i, r + 0.004, LOW), corner(i, R + 0.004, HIGH), 0.011, 0.011, 4, M.IRON);
  const six = (line: ReadonlyArray<readonly [number, number]>) => { for (let k = 0; k + 1 < line.length; k++) for (let i = 0; i < 6; i++) { const [z, a] = line[k], [Z, b] = line[k + 1]; shape.face([corner(i, a, z), corner(i + 1, a, z), corner(i + 1, b, Z), corner(i, b, Z)], M.IRON); } };
  six([[HIGH - 0.02, R + 0.008], [HIGH - 0.01, R + 0.040], [HIGH + 0.025, R + 0.040], [HIGH + 0.085, 0.150], [HIGH + 0.16, 0.095], [HIGH + 0.165, 0.108], [HIGH + 0.20, 0.108], [HIGH + 0.25, 0.030]]);
  six([[LOW - 0.075, 0.030], [LOW - 0.03, 0.100], [LOW - 0.02, r + 0.020], [LOW + 0.015, r + 0.018], [LOW + 0.018, r]]);
  shape.tube([[0, Y, LOW - 0.155, 0.001, 0.001], [0, Y, LOW - 0.13, 0.024, 0.024], [0, Y, LOW - 0.10, 0.024, 0.024], [0, Y, LOW - 0.07, 0.014, 0.014]], 8, M.IRON);
  // Hung from the arm's end, with a small finial over it.
  return shape.tube(turned([[HIGH + 0.23, 0.030], [8.90, 0.024], [8.94, 0.040], [8.97, 0.030], [9.03, 0.001]], Y), 8, M.IRON);
};
/** What darkens the ground under and beside a thing: 1 wide and 1 long; the shader draws it out along the sun. */
export const patch = (): Shape => new Shape().face([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], 0, [[-1, -1], [1, -1], [1, 1], [-1, 1]]);
/** What a tree in a pavement stands in: a frame of stone, inside it an iron grate or bare earth, 1.3 m across. Marks: metres from the middle, and 4 more ahead on the frame. */
export const pit = (): Shape => {
  const shape = new Shape(), R = 0.65, r = 0.54, HIGH = 0.045, LOW = 0.022;
  const slab = (corners: readonly Corner[], more: number) => shape.face(corners, M.PIT, corners.map(([x, y]) => [x, y + more]));
  for (let k = 0; k < 4; k++) {
    const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k], at = (x: number, y: number, z: number): Corner => [x * c - y * s, x * s + y * c, z];
    slab([at(-R, -R, HIGH), at(R, -R, HIGH), at(r, -r, HIGH), at(-r, -r, HIGH)], 4);
    slab([at(-R, -R, -0.02), at(R, -R, -0.02), at(R, -R, HIGH), at(-R, -R, HIGH)], 4);
    slab([at(r, -r, LOW), at(-r, -r, LOW), at(-r, -r, HIGH), at(r, -r, HIGH)], 4);
  }
  return slab([[-r, -r, LOW], [r, -r, LOW], [r, r, LOW], [-r, r, LOW]], 0);
};
