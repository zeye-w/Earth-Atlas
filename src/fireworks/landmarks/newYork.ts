import type { Point3 } from "../cityMesh.ts";
import { boxOutline, facadeLook, ringOutline, type Landmark, type Shape, type Surface } from "./shape.ts";

/** Corners given in a landmark's own axes, as metres east and north of the city's centre. */
const mapped = ([x, y]: readonly [number, number], heading: number, corners: readonly (readonly [number, number])[]): [number, number][] => {
  const c = Math.cos(heading * Math.PI / 180), s = Math.sin(heading * Math.PI / 180);
  return corners.map(([a, b]) => [x + a * c + b * s, y - a * s + b * c]);
};
/** A box between two corners. */
const block = (shape: Shape, [x0, x1, y0, y1]: readonly [number, number, number, number], low: number, high: number, surface: Surface, roof: Surface = "granite") =>
  shape.box(x1 - x0, y1 - y0, low, high, surface, (x0 + x1) / 2, (y0 + y1) / 2, { roof });
/** A round bar, open at its ends. */
function tube(shape: Shape, a: Point3, b: Point3, from: number, to: number, sides: number, surface: Surface) {
  const d = b.map((v, i) => v - a[i]), length = Math.hypot(...d), [dx, dy, dz] = d.map((v) => v / length);
  const flat = Math.hypot(dx, dy), ux = flat > 1e-3 ? -dy / flat : 1, uy = flat > 1e-3 ? dx / flat : 0, vx = -dz * uy, vy = dz * ux, vz = dx * uy - dy * ux;
  const ring = (p: Point3, r: number) => Array.from({ length: sides }, (_, i): Point3 => {
    const t = 2 * Math.PI * i / sides, s = r * Math.cos(t), w = r * Math.sin(t);
    return [p[0] + s * ux + w * vx, p[1] + s * uy + w * vy, p[2] + w * vz];
  });
  shape.loft(ring(a, from), ring(b, to), surface);
}
/** Upright ribs on the four sides of a square tower, standing `proud` of its walls. */
function ribs(shape: Shape, half: number, low: number, high: number, places: readonly number[], width: number, proud: number, surface: Surface) {
  for (const p of places) for (const s of [1, -1]) {
    shape.box(width, proud, low, high, surface, p, s * (half + proud / 2));
    shape.box(proud, width, low, high, surface, s * (half + proud / 2), p);
  }
}

/** One World Trade Center: a square that turns by 45 degrees on its way up, in eight tall triangles. */
const oneWorldTrade: Landmark = {
  name: "One World Trade Center", at: [-159.5, 610.8], heading: 27.35, clears: 45, height: 541,
  build(shape) {
    const R = 32.3, LOW = 57, TOP = 417;
    shape.look = facadeLook("fins");
    shape.box(2 * R + 0.6, 2 * R + 0.6, 0, 5, "steel");
    shape.box(2 * R, 2 * R, 5, LOW, "paleGlass", 0, 0, { roof: null });
    // Doors of cable-net glass on each side.
    for (const s of [1, -1]) {
      shape.box(18, 0.8, 0, 17, "glaze", 0, s * (R + 0.4)); shape.box(0.8, 18, 0, 17, "glaze", s * (R + 0.4), 0);
      shape.box(20, 2.4, 17, 18, "steel", 0, s * (R + 1.2), { floor: true }); shape.box(2.4, 20, 17, 18, "steel", s * (R + 1.2), 0, { floor: true });
    }
    shape.look = facadeLook("grid", 1);
    const foot = boxOutline(2 * R, 2 * R).map(([x, y]): Point3 => [x, y, LOW]), head = ringOutline(R, 4, 0, 0, -90).map(([x, y]): Point3 => [x, y, TOP]);
    foot.forEach((a, i) => { const j = (i + 1) % 4; shape.face([a, foot[j], head[i]], "glass").face([foot[j], head[j], head[i]], "glass"); });
    shape.face(head.map(([x, y]): Point3 => [x, y, TOP - 0.1]), "slate");
    // Steel along the eight long edges and round the parapet.
    foot.forEach((a, i) => { shape.beam(a, head[i], 0.8, "white").beam(a, head[(i + 3) % 4], 0.8, "white").beam(head[i], head[(i + 1) % 4], 1.4, "steel").beam(a, foot[(i + 1) % 4], 0.9, "steel"); });
    // The ring of the broadcasting platform, three hoops on posts.
    const hoop = (low: number, high: number, inner: number, outer: number, surface: Surface) => {
      const a = ringOutline(outer, 24), b = ringOutline(inner, 24), at = (o: typeof a, z: number) => o.map(([x, y]): Point3 => [x, y, z]);
      shape.loft(at(a, low), at(a, high), surface).loft(at(a, high), at(b, high), surface).loft(at(b, high), at(b, low), surface).loft(at(b, low), at(a, low), surface);
    };
    for (const z of [420, 425, 430]) hoop(z, z + 1.2, 17.5, 20.5, "white");
    for (const [x, y] of ringOutline(19, 12, 0, 0, 15)) shape.beam([x, y, TOP], [x, y, 431], 0.7, "steel");
    shape.box(20, 20, TOP, 423, "steel", 0, 0, { roof: "slate" });
    // The mast, held by eight cables.
    shape.lathe([[3.4, 423], [3.4, 434], [2.6, 435], [2.6, 456], [2.1, 457], [2.1, 478], [1.6, 479], [1.6, 500], [1.1, 501], [1.1, 520], [0.7, 521], [0.6, 537]], 10, "white");
    for (const [z, r] of [[456, 3.4], [478, 2.9], [500, 2.4], [520, 1.9]] as const) shape.prism(ringOutline(r, 10), z, z + 1.2, "steel", { floor: true });
    shape.lathe([[1, 537], [1, 540], [0.3, 541]], 8, "lamp");
    for (const [x, y] of ringOutline(19, 8, 0, 0, 22.5)) shape.beam([x, y, 431], [x * 0.12, y * 0.12, 478], 0.4, "steel");
  },
};

/** Fort Wood's eleven points, as mapped, in the statue's axes. */
const FORT_WOOD: readonly (readonly [number, number])[] = [[42, -5], [31, 11], [38, 25], [22, 28], [25, 43], [11, 41], [3, 55], [-12, 46], [-24, 53], [-31, 42], [-43, 40], [-41, 27], [-55, 18], [-46, 4], [-55, -9], [-39, -13], [-42, -28], [-27, -26], [-16, -42], [-4, -31], [22, -37], [27, -13]]
  .map(([x, y]) => { const c = Math.cos(146 * Math.PI / 180), s = Math.sin(146 * Math.PI / 180); return [(x + 8) * c - (y - 8) * s, (x + 8) * s + (y - 8) * c] as const; });

function liberty(shape: Shape) {
  const SIDES = 40, FOOT = 46.9;
  // The robe: rings of [height, half its width, half its depth, middle x, middle y, how deep the folds are].
  const robe = ([z, wide, deep, x, y, fold]: readonly number[]): Point3[] => Array.from({ length: SIDES }, (_, i) => {
    const a = 2 * Math.PI * i / SIDES, r = 1 + fold * ((i % 4 === 0 ? 1 : i % 4 === 2 ? -1 : 0) + 0.5 * Math.sin(3 * a + z * 0.12));
    return [x + wide * r * Math.cos(a), y + deep * r * Math.sin(a), FOOT + z];
  });
  const rings = [[0, 6.1, 5.5, 0, 0, 0.08], [1.5, 5.8, 5.1, 0, 0, 0.08], [5, 5.5, 4.8, 0, 0, 0.09], [9, 5.2, 4.5, 0, 0, 0.09], [14, 4.8, 4.1, 0, 0.1, 0.07], [17.5, 4.4, 3.6, 0, 0.1, 0.05], [20, 4.3, 3.4, 0, 0.1, 0.04], [23, 4.5, 3.5, 0, 0.1, 0.03], [25.5, 4.2, 3.1, 0, 0, 0.02], [27, 3.6, 2.6, 0, 0, 0.02], [27.9, 1.8, 1.7, 0, 0.1, 0], [29.2, 1.35, 1.4, 0, 0.2, 0]].map(robe);
  for (let i = 0; i + 1 < rings.length; i++) shape.loft(rings[i], rings[i + 1], "copper");
   // The mantle: from the left shoulder across the breast, gathered over the left arm and hanging down from it.
  for (let k = 0; k < 6; k++) {
    // Each gather follows the robe's front from the left shoulder (angle 140 degrees) round to the right hip.
    const line = Array.from({ length: 8 }, (_, i): Point3 => { const t = i / 7, a = (146 - 128 * t) * Math.PI / 180, z = 26 - k * 0.35 - (6 + k * 2.1) * t ** 0.9; return [(4.25 + 0.05 * (25 - z)) * Math.cos(a), 0.1 + (3.35 + 0.06 * (25 - z)) * Math.sin(a), FOOT + z]; });
    // Pieces overlap at the bends; the last tapers off.
    for (let i = 0; i < 7; i++) tube(shape, line[i], [0, 1, 2].map((n) => line[i + 1][n] * 1.12 - line[i][n] * 0.12) as unknown as Point3, 0.35 + 0.05 * i, i < 6 ? 0.4 + 0.05 * i : 0.05, 6, "copper");
  }
  for (const [x, y, z] of [[-5.3, 0.6, 5], [-5.4, 1.8, 3.6], [-5.0, 3.0, 4.4], [-4.2, 4.0, 6]] as const) shape.beam([x * 1.02, y, FOOT + 19.4], [x, y, FOOT + z], 1.5, "copper", 0.9);
  // Head, hair, nose and the diadem with its seven rays.
  shape.lathe([[1.0, 28.6], [1.45, 29.6], [1.65, 30.9], [1.6, 32.2], [1.2, 33.3], [0.5, 33.9]].map(([r, z]) => [r, FOOT + z] as const), 14, "copper", 0, 0.3);
  shape.lathe([[0.3, 29.4], [0.95, 29.9], [1.0, 31], [0.4, 31.7]].map(([r, z]) => [r, FOOT + z] as const), 8, "copper", 0, -1.6);
  shape.cable([[0, 1.7, FOOT + 31.6], [0, 2.25, FOOT + 30.6], [0, 1.4, FOOT + 30.3]], 0.4, "copper");
  shape.lathe([[1.75, 31.9], [2.15, 32.6], [2.25, 33.3], [1.7, 33.5]].map(([r, z]) => [r, FOOT + z] as const), 14, "copper", 0, 0.3);
  for (let i = -3; i <= 3; i++) {
    const a = i * 25 * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
    shape.beam([1.8 * s, 0.7 + 0.5 * c, FOOT + 32.5 + 0.9 * c], [5.0 * s, 0.7 + 1.5 * c, FOOT + 32.7 + 3.6 * c], 0.6, "copper", 0.14);
  }
  // The right arm with the torch: sleeve fallen back to the shoulder.
  const shoulder: Point3 = [3.2, 0, FOOT + 25.2], elbow: Point3 = [5.6, 0.5, FOOT + 31], hand: Point3 = [6.2, 0.9, FOOT + 38.2];
  tube(shape, shoulder, elbow, 2.0, 1.45, 10, "copper"); tube(shape, elbow, hand, 1.2, 0.75, 10, "copper");
  shape.lathe([[0.1, -1.5], [1.1, -1.1], [1.5, 0], [1.1, 1.0], [0.2, 1.4]].map(([a, z]) => [a, elbow[2] + z] as const), 10, "copper", elbow[0], elbow[1]);
  shape.beam([4.6, -0.8, FOOT + 29.6], [4.6, -0.9, FOOT + 21], 1.6, "copper", 0.8).beam([5.6, -0.3, FOOT + 30.6], [5.2, -0.4, FOOT + 22.5], 1.4, "copper", 0.6);
  const [tx, ty] = hand;
  shape.lathe([[0.95, 37.6], [1.05, 38.4], [0.8, 39.2]].map(([r, z]) => [r, FOOT + z] as const), 8, "copper", tx, ty);
  shape.lathe([[0.25, 36.4], [0.5, 38], [0.6, 40], [1.0, 40.8], [1.9, 41.3], [1.95, 42.1], [1.75, 42.1], [1.7, 41.6]].map(([r, z]) => [r, FOOT + z] as const), 12, "copper", tx, ty);
  shape.lathe([[0.9, 41.6], [1.35, 42.6], [1.25, 43.6], [0.75, 44.9], [0.1, 46.1]].map(([r, z]) => [r, FOOT + z] as const), 10, "gold", tx, ty);
  // The left arm holds the tablet against her side.
  tube(shape, [-3.4, 0, FOOT + 25.4], [-5.5, 0.7, FOOT + 19.8], 1.8, 1.5, 10, "copper"); shape.lathe([[0.1, -1.5], [1.2, -1.0], [1.6, 0], [1.2, 1.0], [0.2, 1.5]].map(([a, z]) => [a, FOOT + 19.8 + z] as const), 10, "copper", -5.5, 0.7); tube(shape, [-5.6, 0.4, FOOT + 19.6], [-4.4, 4.6, FOOT + 18.9], 1.4, 0.8, 10, "copper");
  const turn = 28 * Math.PI / 180, across: Point3 = [Math.cos(turn), Math.sin(turn), 0], up: Point3 = [-0.22 * Math.sin(turn) - 0.12, 0.10, 0.96], out: Point3 = [across[1] * up[2], -across[0] * up[2], across[0] * up[1] - across[1] * up[0]];
  const corner = (a: number, b: number, c: number): Point3 => [-5.3 + a * across[0] + b * up[0] - c * out[0], 4.0 + a * across[1] + b * up[1] - c * out[1], FOOT + 21.6 + a * across[2] + b * up[2] - c * out[2]];
  const slab = (c: number) => [corner(-2.05, -3.6, c), corner(2.05, -3.6, c), corner(2.05, 3.6, c), corner(-2.05, 3.6, c)], back = slab(-0.4), front = slab(0.4);
  front.reverse();
  shape.loft([...back].reverse(), front, "copper").face(front, "copper").face(back, "copper");
}

const statueOfLiberty: Landmark = {
  name: "Statue of Liberty", at: [-2810, -2026], heading: 146, clears: 40, height: 93,
  build(shape) {
    // Fort Wood: battered walls with a coping, a paved terrace.
    const ring = (grow: number, z: number) => FORT_WOOD.map(([x, y]): Point3 => [x * grow, y * grow, z]);
    shape.loft(ring(1, 0), ring(0.975, 7.4), "granite").loft(ring(0.99, 7.4), ring(0.99, 8.4), "limestone");
    const low = ring(0.975, 7.4), wide = ring(0.99, 7.4), rim = ring(0.99, 8.4), inner = ring(0.95, 8.4), floor = ring(0.95, 7.2);
    shape.loft(low, wide, "limestone").loft(rim, inner, "limestone").loft(inner, floor, "granite");
    floor.forEach((a, i) => shape.face([[0, 0, 7.2], a, floor[(i + 1) % floor.length]], "limestone"));
    // The foundation, stepped, with stairs up its front and back.
    shape.box(38, 38, 7.2, 10.5, "granite", 0, 0, { top: 0.98 }).box(30, 30, 10.5, 18.6, "granite", 0, 0, { top: 0.93 }).box(29, 29, 18.6, 19.8, "limestone", 0, 0, { floor: true });
    for (let k = 0; k < 6; k++) for (const s of [1, -1]) shape.box(9, 2.2, 7.2, 18 - k * 1.8, "limestone", 0, s * (16 + k * 1.5));
    // Hunt's pedestal: rusticated plinth, tapering shaft, a loggia behind columns on each side, the balcony.
    shape.box(20.4, 20.4, 19.8, 22.4, "granite").box(18.8, 18.8, 22.4, 24.2, "limestone", 0, 0, { top: 0.98 });
    shape.box(17.6, 17.6, 24.2, 40.6, "granite", 0, 0, { top: 0.80 }).box(16.2, 16.2, 40.6, 41.4, "limestone", 0, 0, { floor: true }).box(17.2, 17.2, 41.4, 42.5, "limestone", 0, 0, { floor: true });
    shape.box(12.8, 12.8, 42.5, 45.6, "granite").box(13.8, 13.8, 45.6, 46.9, "limestone", 0, 0, { floor: true });
    const halfAt = (z: number) => 8.8 - 1.76 * (z - 24.2) / 16.4;
    for (let k = 0; k < 9; k++) { const z = 25 + k * 0.95; if (z < 32) shape.box(2 * halfAt(z) + 0.5, 2 * halfAt(z) + 0.5, z, z + 0.55, "granite", 0, 0, { floor: true }); }
    for (let side = 0; side < 4; side++) {
      const a = side * Math.PI / 2, put = (x: number, y: number): [number, number] => [Math.round(Math.cos(a)) * x - Math.round(Math.sin(a)) * y, Math.round(Math.sin(a)) * x + Math.round(Math.cos(a)) * y];
      const piece = (x: number, y: number, w: number, d: number, z0: number, z1: number, surface: Surface) => { const [px, py] = put(x, y); shape.box(side % 2 ? d : w, side % 2 ? w : d, z0, z1, surface, px, py, { floor: true }); };
      piece(0, halfAt(33) - 0.2, 8.6, 0.8, 33, 39.6, "iron");
      for (const x of [-4.3, -1.45, 1.45, 4.3]) piece(x, halfAt(33) + 0.3, 0.9, 1.0, 32.6, 39.6, "limestone");
      piece(0, halfAt(33) + 0.3, 10.4, 1.5, 32, 32.8, "limestone"); piece(0, halfAt(33) + 0.2, 10.4, 1.4, 39.4, 40.6, "limestone");
      for (const x of [-7.6, -3.8, 0, 3.8, 7.6]) piece(x, 8.5, 0.6, 0.5, 42.5, 43.7, "limestone");
      piece(0, 8.5, 17, 0.4, 43.7, 44.1, "limestone");
      piece(0, 10.3, 3.2, 0.6, 19.8, 24.6, "iron");
    }
    liberty(shape);
  },
};

/** A pointed arch over the opening x0 … x1: spandrels up to `top` on both faces, and the underside. */
function pointedArch(shape: Shape, x0: number, x1: number, spring: number, apex: number, top: number, half: number, surface: Surface) {
  const w = x1 - x0, h = apex - spring, r = (w * w / 4 + h * h) / w, m = (x0 + x1) / 2, STEPS = 6, end = Math.atan2(h, r - w / 2);
  const left = Array.from({ length: STEPS + 1 }, (_, i): [number, number] => { const a = end * i / STEPS; return [x0 + r - r * Math.cos(a), spring + r * Math.sin(a)]; });
  const curve = [...left, ...left.slice(0, -1).reverse().map(([x, z]): [number, number] => [2 * m - x, z])];
  for (let i = 0; i + 1 < curve.length; i++) {
    const [ax, az] = curve[i], [bx, bz] = curve[i + 1];
    shape.face([[ax, -half, az], [bx, -half, bz], [bx, -half, top], [ax, -half, top]], surface);
    shape.face([[bx, half, bz], [ax, half, az], [ax, half, top], [bx, half, top]], surface);
    shape.face([[ax, -half, az], [ax, half, az], [bx, half, bz], [bx, -half, bz]], surface);
  }
}

interface Spans { half: number; side: number; high: number; low: number; anchor: number; chord: number; step: number; planes: readonly number[]; metal: Surface; width: number; }
/** Where a cable hangs, `y` metres along the bridge from its middle. */
const cableAt = ({ half, side, high, low, anchor }: Spans, y: number): number => {
  const far = Math.abs(y);
  if (far <= half) return low + (high - low) * (far / half) ** 2;
  const t = (far - half) / side;
  return high + (anchor - high) * t - 40 * t * (1 - t);
};
/** Main cables from anchorage to anchorage and the hangers down to the girders. */
function hang(shape: Shape, spans: Spans) {
  const { half, side, chord, step, planes, metal, width } = spans, points: number[] = [];
  for (let k = 0; k <= 10; k++) points.push(-half - side + side * k / 10);
  for (let k = 1; k <= 20; k++) points.push(-half + half * k / 10);
  for (let k = 1; k <= 10; k++) points.push(half + side * k / 10);
  for (const x of planes) {
    shape.cable(points.map((y): Point3 => [x, y, cableAt(spans, y)]), width, metal);
    for (let y = -Math.floor((half + side - 12) / step) * step; y < half + side - 12; y += step) {
      const z = cableAt(spans, y);
      if (z > chord + 2 && Math.abs(Math.abs(y) - half) > 8) shape.beam([x, y, chord], [x, y, z], 0.32, metal);
    }
  }
}
/** An anchorage astride the road: masonry with a passage through it. */
function anchorage(shape: Shape, y: number, long: number, half: number, wall: number, high: number, surface: Surface) {
  const ROOM = 7;
  for (const s of [1, -1]) {
    shape.box(wall, long, 0, high, surface, s * (half + wall / 2), y);
    shape.box(wall + 1, long + 1, 0, 1.6, surface, s * (half + wall / 2 + 0.5), y);
  }
  shape.box(2 * half, long, ROOM, high, surface, 0, y, { floor: true });
  shape.box(2 * (half + wall) + 1.6, long + 1.6, high, high + 1.2, surface, 0, y, { floor: true });
}

const HALF_BROOKLYN = 243.2, BROOKLYN: Spans = { half: HALF_BROOKLYN, side: 284, high: 81, low: 7.5, anchor: 14, chord: 5.2, step: 11, planes: [-15.6, -2, 2, 15.6], metal: "steel", width: 0.75 };
/** Brooklyn Bridge. In the scene its roads lie at street level, so the archways reach down to them. */
const brooklynBridge: Landmark = {
  name: "Brooklyn Bridge", at: [1263.3, -202.1], heading: 136.27, height: 84,
  clears: mapped([1263.3, -202.1], 136.27, [[-6, -590], [6, -590], [6, 588], [-6, 588]]),
  build(shape) {
    const IN = 2.7, OUT = 13.7, EDGE = 19.4;
    for (const y of [-HALF_BROOKLYN, HALF_BROOKLYN]) {
      const tower = (part: (one: Shape) => void) => { const from = shape.faces.length; part(shape); for (const face of shape.faces.slice(from)) face.points = face.points.map(([a, b, c]): Point3 => [a, b + y, c]); };
      tower((one) => {
        // Three piers that step in on their way up.
        for (const [low, high, deep, out] of [[0, 5, 19, 1.6], [5, 30, 17, 0.9], [30, 50, 15.8, 0.4], [50, 70, 14.6, 0]] as const) {
          one.box(2 * IN, deep, low, high, "granite");
          for (const s of [1, -1]) one.box(EDGE + out - OUT, deep, low, high, "granite", s * (EDGE + out + OUT) / 2);
          if (high < 60) {
            one.box(2 * IN + 0.5, deep + 0.8, high - 1, high, "limestone", 0, 0, { floor: true });
            for (const s of [1, -1]) one.box(EDGE + out + 0.65 - OUT, deep + 0.8, high - 1, high, "limestone", s * (EDGE + out + 0.15 + OUT) / 2, 0, { floor: true });
          }
        }
        for (const [a, b] of [[-OUT, -IN], [IN, OUT]] as const) {
          pointedArch(one, a, b, 51, 67, 70, 7.3, "granite");
          // A moulding round each arch.
          const m = (a + b) / 2;
          for (const s of [1, -1]) one.cable([[a, s * 7.4, 51], [a + 0.9, s * 7.4, 57], [a + 2.7, s * 7.4, 62], [m, s * 7.4, 67.3], [b - 2.7, s * 7.4, 62], [b - 0.9, s * 7.4, 57], [b, s * 7.4, 51]], 0.8, "limestone");
        }
        // Buttresses, the head and its cornices.
        for (const s of [1, -1]) for (const x of [0, 16.6, -16.6]) one.box(3, 1.3, 5, 76, "granite", x, s * 7.9).box(3, 1.4, 5, 30, "granite", x, s * 8.9);
        one.box(2 * EDGE, 14.6, 70, 77.2, "granite").box(2 * EDGE + 1.6, 16.4, 77.2, 78.4, "limestone", 0, 0, { floor: true }).box(2 * EDGE - 0.6, 14, 78.4, 81.4, "granite").box(2 * EDGE + 2.4, 17.2, 81.4, 82.8, "limestone", 0, 0, { floor: true }).box(2 * EDGE, 14.4, 82.8, 84, "granite");
        for (const s of [1, -1]) for (const x of [-8.2, 8.2]) one.box(9, 0.5, 71.6, 75.8, "limestone", x, s * 7.5, { floor: true });
      });
    }
    hang(shape, BROOKLYN);
    const { side, planes, chord } = BROOKLYN, end = HALF_BROOKLYN + side;
    // Stays fan out from the tower heads: what tells this bridge from any other.
    for (const x of planes) for (const y of [-HALF_BROOKLYN, HALF_BROOKLYN]) for (const s of [1, -1]) for (let k = 1; k <= 9; k++) shape.beam([x, y + s * 5, 80 - k * 0.5], [x, y + s * (8 + k * 13.5), chord], 0.3, "steel");
    // Girders at hand-rail height all the way; their lattice only where no street passes below.
    const FROM = -HALF_BROOKLYN - 112, TO = HALF_BROOKLYN + 84, PANEL = 11.2;
    for (const x of planes) shape.box(0.6, 2 * end, chord - 0.5, chord + 0.1, "iron", x, 0, { floor: true });
    for (const x of [-15.6, 15.6]) for (let y = FROM, k = 0; y + PANEL <= TO; y += PANEL, k++) {
      if (Math.abs(Math.abs(y + PANEL / 2) - HALF_BROOKLYN) < 13) continue;
      shape.beam([x, y, 0], [x, y, chord], 0.4, "iron");
      shape.beam([x, y, k % 2 ? 0.2 : chord], [x, y + PANEL, k % 2 ? chord : 0.2], 0.35, "iron");
    }
    for (const x of [-15.6, 15.6]) shape.box(1.2, TO - FROM, 0, 0.3, "iron", x, (FROM + TO) / 2);
    // The boarded promenade above the traffic, between the inner cables.
    for (const [a, b] of [[-end + 30, -HALF_BROOKLYN - 9.5], [-HALF_BROOKLYN + 9.5, HALF_BROOKLYN - 9.5], [HALF_BROOKLYN + 9.5, end - 30]]) shape.box(3.4, b - a, chord - 0.3, chord, "limestone", 0, (a + b) / 2, { floor: true });
    anchorage(shape, -end - 30, 62, 14.6, 5, 13, "granite"); anchorage(shape, end + 34, 72, 14.6, 5, 14, "granite");
  },
};

const HALF_MANHATTAN = 222.8, MANHATTAN: Spans = { half: HALF_MANHATTAN, side: 221, high: 95, low: 11, anchor: 17, chord: 7.4, step: 11.14, planes: [-17.6, -6.2, 6.2, 17.6], metal: "slate", width: 0.9 };
const manhattanBridge: Landmark = {
  name: "Manhattan Bridge", at: [1762.3, -58.9], heading: 157.1, height: 102,
  // Towers and anchorages; a hair's breadth joins them, past the building under the western side span.
  clears: mapped([1762.3, -58.9], 157.1, [[-24, -505], [24, -505], [24, -440], [14, -440], [14, 440], [24, 440], [24, 505], [-24, 505], [-24, 440], [13.9, 440], [13.9, 240], [-14, 240], [-14, -240], [13.9, -240], [13.9, -440], [-24, -440]]),
  build(shape) {
    const OUTER = 17.6, INNER = 6.2, { side, planes, chord } = MANHATTAN, end = HALF_MANHATTAN + side, LEVELS = [10, 26, 42, 58, 74, 86];
    for (const y of [-HALF_MANHATTAN, HALF_MANHATTAN]) {
      for (const s of [1, -1]) {
        shape.box(3.4, 11, 0, 2, "granite", s * (OUTER + 0.4), y);
        shape.box(2.4, 7.4, 2, 94, "slate", s * OUTER, y, { top: 0.82 }).box(2, 6.6, 10, 94, "slate", s * INNER, y, { top: 0.86 });
        // Crossed braces between the outer and inner posts, on both faces.
        for (const face of [-2.4, 2.4]) for (let k = 0; k + 1 < LEVELS.length; k++) {
          const a = s * (OUTER - 1), b = s * (INNER + 1), [low, high] = [LEVELS[k], LEVELS[k + 1]];
          shape.beam([a, y + face, low], [b, y + face, high], 0.7, "slate").beam([b, y + face, low], [a, y + face, high], 0.7, "slate").beam([a, y + face, high], [b, y + face, high], 0.9, "slate");
        }
        // Brackets make the arch over the middle bay, and small ones over the outer.
        for (const face of [-2.2, 2.2]) {
          shape.cable([[s * (INNER - 0.9), y + face, 74], [s * 4.3, y + face, 80], [s * 2.4, y + face, 83.6], [0, y + face, 85]], 0.9, "slate");
          shape.beam([s * (INNER - 0.9), y + face, 16], [s * 2.5, y + face, 11], 0.7, "slate");
        }
      }
      shape.box(2 * OUTER + 1, 5.4, 7.4, 10.4, "slate", 0, y, { floor: true });
      // The head: a deep girder, cornices, and a globe over each post.
      shape.box(2 * OUTER + 2, 5.2, 85.5, 91, "slate", 0, y, { floor: true }).box(2 * OUTER + 5, 8.4, 91, 92.2, "steel", 0, y, { floor: true }).box(2 * OUTER + 3, 6.6, 92.2, 94.4, "slate", 0, y).box(2 * OUTER + 5.4, 9, 94.4, 95.4, "steel", 0, y, { floor: true });
      for (const s of [1, -1]) for (let k = 0; k < 9; k++) shape.box(1.6, 0.5, 86.6, 90, "steel", -15.2 + k * 3.8, y + s * 2.8, { floor: true });
      for (const x of planes) {
        shape.box(2.6, 3.4, 95.4, 97.4, "slate", x, y);
        shape.lathe([[0.7, 97.4], [1.5, 98.1], [1.9, 99.3], [1.5, 100.5], [0.5, 101.2], [0.1, 102]], 8, "copper", x, y);
      }
    }
    hang(shape, MANHATTAN);
    // The upper deck's girders and floor beams run above the traffic; lattice between the levels over the water.
    const PANEL = 11.14, FROM = -HALF_MANHATTAN - 8 * PANEL + 3, TO = HALF_MANHATTAN + 12 * PANEL;
    for (const x of planes) shape.box(0.8, 2 * end, chord - 0.8, chord + 0.2, "slate", x, 0, { floor: true });
    for (let y = -end + PANEL; y < end; y += 2 * PANEL) if (Math.abs(Math.abs(y) - HALF_MANHATTAN) > 5) shape.box(2 * OUTER, 0.6, chord - 1.2, chord - 0.3, "slate", 0, y, { floor: true });
    for (const x of [-OUTER, OUTER]) {
      for (let y = FROM, k = 0; y + PANEL <= TO; y += PANEL, k++) {
        if (Math.abs(Math.abs(y + PANEL / 2) - HALF_MANHATTAN) < 9.6) continue;
        shape.beam([x, y, 0], [x, y, chord], 0.45, "slate").beam([x, y, k % 2 ? 0.2 : chord], [x, y + PANEL, k % 2 ? chord : 0.2], 0.4, "slate");
      }
      shape.box(1.2, TO - FROM, 0, 0.3, "slate", x, (FROM + TO) / 2);
    }
    anchorage(shape, -end - 28, 58, 16.6, 6, 16, "granite"); anchorage(shape, end + 29, 58, 16.6, 6, 17, "granite");
    // Colonnades on the anchorages.
    for (const y of [-end - 28, end + 29]) for (const s of [1, -1]) {
      shape.columns([s * 20.6, y - 24], [s * 20.6, y + 24], 9, 17, 23, 0.9, "limestone", 6);
      shape.box(4, 54, 23, 24.6, "limestone", s * 20.6, y, { floor: true });
    }
  },
};

/** A pinnacle: a small shaft with a pointed cap. */
const pinnacle = (shape: Shape, x: number, y: number, low: number, high: number, width: number, surface: Surface, cap: Surface = surface) => {
  const neck = low + (high - low) * 0.45;
  shape.box(width, width, low, neck, surface, x, y, { roof: null }).box(width * 1.25, width * 1.25, neck, high, cap, x, y, { top: 0.02, floor: true });
};

/** The Woolworth Building: cream terracotta, a tower flush with Broadway over a U-shaped block, copper crown. */
const woolworth: Landmark = {
  name: "Woolworth Building", at: [262.8, 542.8], heading: 122.5, height: 241,
  clears: mapped([262.8, 542.8], 122.5, [[-23, -44], [23, -44], [23, 16], [-23, 16]]),
  build(shape) {
    shape.look = facadeLook("grid");
    block(shape, [-22.6, 22.6, -15, 15.2], 0, 14, "limestone");
    block(shape, [-22, 22, -14.6, 14.8], 14, 114, "stoneWindows");
    for (const s of [1, -1]) {
      const [a, b] = s > 0 ? [6, 22] : [-22, -6];
      block(shape, [a, b, -43, -14.6], 0, 114, "stoneWindows");
      // Copper roofs over the wings, steep, with a gable to the street.
      shape.box(15.4, 27, 115.4, 123, "copper", s * 14, -28.4, { top: 0.62 });
      block(shape, [a - 0.5, b + 0.5, -43.5, -14.6], 114, 115.4, "marble");
      shape.box(7.4, 26, 115.4, 124, "copper", s * 18.3, 0, { top: 0.55 });
      for (const y of [-43, -33.6, -24.2]) pinnacle(shape, s * 22, y, 112, 122, 1.4, "marble", "copper");
      for (const x of [22, 15.6]) pinnacle(shape, s * x, 14.8, 112, 124, 1.5, "marble", "copper");
      for (let y = -41; y <= 13; y += 5.4) shape.box(0.7, 1.1, 14, 114, "marble", s * 22.35, y);
      for (const x of [21.4, 17.8]) shape.box(1.1, 0.7, 14, 114, "marble", s * x, 15.15);
    }
    block(shape, [-22.7, 22.7, -14.6, 15.4], 114, 115.4, "marble");
    // Broadway entrance, three storeys high, and the shop bays beside it.
    shape.prism([[-3, 15.2], [3, 15.2], [3, 15.7], [-3, 15.7]], 0, 8, "iron", { roof: null }); shape.face([[3, 15.7, 8], [-3, 15.7, 8], [-1.8, 15.7, 10.6], [0, 15.7, 11.6], [1.8, 15.7, 10.6]], "iron");
    for (const x of [-19, -14.4, -9.8, 9.8, 14.4, 19]) shape.box(3.2, 0.5, 1, 11, "iron", x, 15.45);
    // The tower.
    const tower = (half: number, cut: number): [number, number][] => [[-half + cut, -half], [half - cut, -half], [half, -half + cut], [half, half - cut], [half - cut, half], [-half + cut, half], [-half, half - cut], [-half, -half + cut]];
    shape.prism(tower(15.3, 3.4), 14, 166, "stoneWindows", { roof: "marble" }).prism(tower(15.9, 3.6), 166, 168, "marble", { floor: true });
    shape.prism(tower(12.7, 3), 168, 190, "stoneWindows", { roof: "marble" }).prism(tower(13.3, 3.2), 190, 192, "marble", { floor: true });
    ribs(shape, 15.3, 15, 166, [-10.8, -5.4, 0, 5.4, 10.8], 1.1, 0.7, "marble"); ribs(shape, 12.7, 168, 190, [-8.6, -4.3, 0, 4.3, 8.6], 0.9, 0.6, "marble");
    for (const z of [58, 100, 140]) shape.prism(tower(15.75, 3.55), z, z + 1.4, "limestone", { floor: true });
    for (const s of [1, -1]) for (const p of [-10.8, -5.4, 0, 5.4, 10.8]) { pinnacle(shape, p, s * 15.3, 168, 175, 1.2, "marble"); pinnacle(shape, s * 15.3, p, 168, 175, 1.2, "marble"); }
    // Four turrets round the crown.
    for (const [x, y] of boxOutline(19, 19)) {
      shape.prism(ringOutline(2.5, 8, x, y, 22.5), 168, 206, "marble", { roof: null }).prism(ringOutline(2.9, 8, x, y, 22.5), 206, 207.2, "limestone", { floor: true });
      shape.lathe([[2.5, 207.2], [1.1, 212], [0.2, 217]], 8, "copper", x, y, 22.5);
    }
    shape.prism(ringOutline(10.4, 8, 0, 0, 22.5), 192, 208, "stoneWindows", { roof: "marble" }).prism(ringOutline(11, 8, 0, 0, 22.5), 208, 209.2, "marble", { floor: true });
    for (const [x, y] of ringOutline(10.6, 8, 0, 0, 22.5)) pinnacle(shape, x, y, 192, 214, 1.2, "marble");
    // The copper pyramid with two rows of dormers, its lantern and gilded tip.
    shape.lathe([[10, 209.2], [9.2, 211], [3.4, 229], [3.4, 230]], 8, "copper", 0, 0, 22.5);
    for (const [z, count] of [[212.5, 8], [220, 8]] as const) { const r = (9.2 - 5.8 * (z - 211) / 18) * 0.92; for (const [x, y] of ringOutline(r, count)) shape.box(1.5, 1.5, z - 0.6, z + 1.6, "marble", x, y).box(1.9, 1.9, z + 1.6, z + 3.4, "copper", x, y, { top: 0.05, floor: true }); }
    shape.prism(ringOutline(2.3, 8, 0, 0, 22.5), 230, 234, "iron", { roof: null });
    for (const [x, y] of ringOutline(2.7, 8, 0, 0, 22.5)) shape.box(0.6, 0.6, 230, 234, "copper", x, y);
    shape.prism(ringOutline(3.4, 8, 0, 0, 22.5), 233.8, 234.2, "copper", { floor: true }).lathe([[3.2, 234.2], [2.6, 235], [0.8, 238], [0.4, 239], [0.1, 241]], 8, "copper", 0, 0, 22.5);
  },
};

/** 8 Spruce Street: steel that hangs like cloth. */
const spruceStreet: Landmark = {
  name: "8 Spruce Street", at: [478, 377], heading: -39, height: 265,
  clears: mapped([478, 377], -39, [[-26, -37], [34, -23], [34, 27], [-26, 28]]),
  build(shape) {
    shape.look = facadeLook("bands");
    shape.prism([[-24, -34.5], [31.5, -20], [31.5, 24], [-24, 25.6]], 0, 26, "brickWindows", { roof: "granite" }).prism([[-24.3, -35], [31.9, -20.4], [31.9, 24.4], [-24.3, 26]], 26, 27.2, "brick", { floor: true });
    shape.look = facadeLook("grid", 2);
    // The T-shaped tower steps in twice on its way up: outlines as two bars, [along y], [along x].
    const stages: [number, number, [number, number, number, number], [number, number, number, number]][] = [
      [27.2, 92, [-17, 3, -27, 25], [3, 27, -7, 12]], [92, 180, [-17, 3, -20, 23], [3, 25.5, -7, 11.5]], [180, 262, [-17, 3, -16, 21], [3, 23, -7, 11]],
    ];
    for (const [low, high, a, b] of stages) {
      block(shape, a, low, high, "paleGlass", "steel"); block(shape, b, low, high, "paleGlass", "steel");
      // Folds: steel ridges whose depth swells and fades with height, each a little out of step with the next.
      const outline: [number, number][] = [[a[0], a[2]], [a[1], a[2]], [a[1], b[2]], [b[1], b[2]], [b[1], b[3]], [a[1], b[3]], [a[1], a[3]], [a[0], a[3]]];
      const rows = Math.round((high - low) / 11);
      let around = 0;
      outline.forEach(([ax, ay], i) => {
        const [bx, by] = outline[(i + 1) % outline.length], long = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / long, uy = (by - ay) / long, count = Math.max(2, Math.round(long / 3.8));
        // The two flat faces of the real tower are to the south.
        const flat = i === 0;
        for (let k = 0; k < count; k++) {
          const s = long * (k + 0.5) / count, u = around + s, at = (row: number): Point3[] => {
            const z = low + (high - low) * row / rows, swell = flat ? 0.45 : 0.45 + 1.15 * Math.max(0, Math.sin(z * 0.042 + u * 0.23) * 0.6 + Math.sin(z * 0.021 - u * 0.11 + 1.3) * 0.6), lean = flat ? 0 : 0.5 * Math.sin(z * 0.05 + u * 0.3), w = 0.95;
            const p = (along: number, out: number): Point3 => [ax + ux * along + uy * out, ay + uy * along - ux * out, z];
            return [p(s - w, 0.02), p(s + lean, swell), p(s + w, 0.02)];
          };
          for (let row = 0; row < rows; row++) {
            const [l0, l1, l2] = at(row), [h0, h1, h2] = at(row + 1);
            shape.face([l0, l1, h1], "steel").face([l0, h1, h0], "steel").face([l1, l2, h2], "steel").face([l1, h2, h1], "steel");
          }
          const cap = at(rows); shape.face([cap[0], cap[1], cap[2]], "steel");
        }
        around += long;
      });
    }
    block(shape, [-14, 0, -12, 17], 262, 265, "steel", "slate"); block(shape, [3, 18, -4, 8], 262, 264, "steel", "slate");
  },
};

/** 40 Wall Street: setbacks of pale brick, a green pyramid and its spire. */
const wallStreet: Landmark = {
  name: "40 Wall Street", at: [136, -59.4], heading: 218, height: 283,
  clears: mapped([136, -59.4], 218, [[37, -31], [37, -5], [26, -5], [26, 31], [-25, 31], [-25, -31]]),
  build(shape) {
    shape.look = facadeLook("grid");
    // Setbacks as mapped, from Wall Street (front) to Pine Street: [x0, x1, y0, y1], height.
    const masses: [[number, number, number, number], number][] = [
      [[-23.5, -8.5, 23, 30], 58], [[-23.5, -9.5, 23, 27.5], 64], [[-22, -10.5, 23, 26], 70], [[6, 22, 23, 30], 58], [[7, 22, 23, 27.5], 64], [[8, 20, 23, 26], 70], [[-9, 6, 23, 29.6], 30],
      [[-23.5, 21.6, 7, 23], 90], [[-20.6, 18.8, 7, 17.6], 123], [[-18, 19, -14.6, 16.4], 130],
      [[-18, 47, -20, -7], 90], [[-17.6, 46.8, -23, -20], 75], [[-17.2, 46.6, -26, -23], 60], [[13, 46.4, -30, -26], 40], [[-17, -4, -30, -26], 40], [[-4, 13, -29.6, -26], 30], [[19, 46.4, -16, -7.2], 100], [[-8, 15, -19.4, -14], 112],
    ];
    for (const [plan, top] of masses) block(shape, plan, 0, top, "stoneWindows", "granite");
    for (const [[x0, x1, y0, y1], top] of masses) if (top >= 58) shape.box(x1 - x0 + 0.5, y1 - y0 + 0.5, top - 0.9, top + 0.5, "limestone", (x0 + x1) / 2, (y0 + y1) / 2, { floor: true });
    // The bank's front: a tall colonnade on Wall Street.
    block(shape, [-23.8, 22.3, 29.7, 30.6], 0, 2, "granite"); block(shape, [-23.8, 22.3, 29.7, 30.7], 13, 15, "limestone");
    for (let k = 0; k < 9; k++) shape.box(1.5, 1, 2, 13, "limestone", -22.4 + k * 5.4, 30.3);
    // The shaft.
    shape.box(28.6, 28.6, 130, 206, "stoneWindows").box(29.4, 29.4, 206, 207.4, "limestone", 0, 0, { floor: true });
    shape.box(26.6, 26.6, 207.4, 221, "stoneWindows").box(27.4, 27.4, 221, 222.2, "limestone", 0, 0, { floor: true }).box(24.6, 24.6, 222.2, 229, "stoneWindows").box(25.6, 25.6, 229, 230.2, "limestone", 0, 0, { floor: true });
    ribs(shape, 14.3, 130, 206, [-13.2, -8, -2.7, 2.7, 8, 13.2], 1.3, 0.5, "limestone"); ribs(shape, 13.3, 207.4, 221, [-12.4, -4.2, 4.2, 12.4], 1.2, 0.4, "limestone");
    for (const [x, y] of boxOutline(24.6, 24.6)) pinnacle(shape, x, y, 230, 238, 2.2, "limestone", "copper");
    // The pyramid of copper with stone dormers, the lantern and the spire with its ball.
    shape.box(23.4, 23.4, 230.2, 233, "copper", 0, 0, { top: 0.94, roof: null }).box(22, 22, 233, 260, "copper", 0, 0, { top: 0.23 });
    for (const [z, places] of [[234, [-6, 0, 6]], [242.5, [-3, 3]], [250, [0]]] as const) for (const p of places) for (const s of [1, -1]) {
      const r = 11 - 8.47 * (z - 233) / 27 - 0.7;
      shape.box(2, 2.2, z - 1, z + 2.4, "limestone", p, s * r).box(2.4, 2.6, z + 2.4, z + 4.4, "copper", p, s * r, { top: 0.05, floor: true });
      shape.box(2.2, 2, z - 1, z + 2.4, "limestone", s * r, p).box(2.6, 2.4, z + 2.4, z + 4.4, "copper", s * r, p, { top: 0.05, floor: true });
    }
    shape.box(6.4, 6.4, 260, 261, "copper", 0, 0, { floor: true }).prism(ringOutline(2, 8), 261, 265, "iron", { roof: null });
    for (const [x, y] of ringOutline(2.5, 8)) shape.box(0.6, 0.6, 261, 265, "copper", x, y);
    shape.prism(ringOutline(3.2, 8), 264.8, 265.2, "copper", { floor: true }).lathe([[3, 265.2], [2.4, 266.4], [0.9, 271], [0.7, 276], [0.5, 277]], 8, "copper").lathe([[0.4, 277], [1.0, 277.8], [0.4, 278.8], [0.25, 279], [0.12, 283]], 8, "gold");
  },
};

/** 70 Pine Street: a block that climbs in steps to a slender tower, pale stone at the top, a glass lantern and a steel spire. */
const pineStreet: Landmark = {
  name: "70 Pine Street", at: [305.8, -118], heading: 37, height: 290,
  clears: mapped([305.8, -118], 37, [[-46, -20], [37, -20], [37, 23], [-46, 23]]),
  build(shape) {
    shape.look = facadeLook("grid", 2);
    // Setbacks of the block: [x0, x1, y0, y1, from, to].
    const blocks: readonly (readonly [number, number, number, number, number, number])[] = [
      [-43, 35, -18, 20, 0, 45], [-42.5, 32, -16, 18, 45, 60], [-42, 30, -14, 15.5, 60, 70], [-42, 27, -12, 13, 70, 80], [-42, 25, -9, 10.5, 80, 90], [-42, 22, -7, 8.5, 90, 100], [-42, 21, -5, 6, 100, 112],
      [-19, 20, -8.5, 9.5, 80, 210], [-20, 21, -4, 4.4, 100, 220], [-12, 13.4, -12, 12, 80, 224], [-16, 17, -6.4, 7, 200, 234], [-17, 18, -4.4, 5.4, 200, 238], [-3.4, 4, -13, 13, 60, 238], [-11.4, 12, -10, 10, 200, 242],
    ];
    blocks.forEach(([x0, x1, y0, y1, low, high], i) => {
      block(shape, [x0, x1, y0, y1], low, high - 1.4, "stoneWindows");
      block(shape, [x0 - 0.3, x1 + 0.3, y0 - 0.3, y1 + 0.3], high - 1.4, high, i > 9 ? "marble" : "limestone");
      // Upright piers, run past each edge.
      const wide = Math.max(2, Math.round((x1 - x0) / 5)), deep = Math.max(1, Math.round((y1 - y0) / 5));
      if (i < 7) {
        for (let k = 0; k <= wide; k++) for (const y of [y0 - 0.2, y1 + 0.2]) shape.box(0.9, 0.5, low, high + 0.8, "limestone", x0 + 0.5 + (x1 - x0 - 1) * k / wide, y);
        for (let k = 0; k <= deep; k++) shape.box(0.5, 0.9, low, high + 0.8, "limestone", x1 + 0.2, y0 + 0.5 + (y1 - y0 - 1) * k / deep);
      }
    });
    for (const s of [1, -1]) {
      for (const [x, y, high] of [[-11.4, 12, 225.5], [-6, 12, 225.5], [6.8, 12, 225.5], [12.8, 12, 225.5], [-18.4, 9, 211.5], [19.4, 9, 211.5], [-2.8, 13, 239.5], [0.3, 13, 239.5], [3.4, 13, 239.5]]) shape.box(0.9, 0.5, 80, high, "limestone", x, s * (y + 0.2) + (y === 9 && s > 0 ? 0.5 : 0));
      for (const y of [-3.4, 0.2, 3.8]) shape.box(0.5, 0.9, 112, 221.5, "limestone", s > 0 ? 21.2 : -20.2, y);
      for (const x of [-9, -5, 5.6, 9.6]) shape.box(1, 0.6, 224, 244, "marble", x, s * 10.2);
      for (const y of [-7, 7]) shape.box(0.6, 1, 234, 244, "marble", s > 0 ? 12.2 : -11.6, y);
    }
    // The crown: white stone in shrinking eight-sided steps, then the observatory of glass and the needle.
    const tier = (half: number, deep: number, cut: number, low: number, high: number, surface: Surface) => shape.prism([[-half + cut, -deep], [half - cut, -deep], [half, -deep + cut], [half, deep - cut], [half - cut, deep], [-half + cut, deep], [-half, deep - cut], [-half, -deep + cut]].map(([x, y]) => [x + 0.4, y] as const), low, high, surface, { floor: true });
    tier(8.6, 7.4, 2, 242, 249, "stoneWindows"); tier(9, 7.8, 2.1, 249, 250.2, "marble"); tier(6.8, 6, 1.8, 250.2, 255, "marble"); tier(5.4, 4.9, 1.6, 255, 258.4, "marble");
    for (const [x, y] of ringOutline(6.6, 8, 0.4, 0, 22.5)) shape.box(0.9, 0.9, 250.2, 257.6, "marble", x, y, { top: 0.6 });
    tier(3.8, 3.8, 1.3, 258.4, 264.4, "glaze"); tier(4.2, 4.2, 1.4, 264.4, 265.2, "steel");
    for (const [x, y] of ringOutline(4.05, 8, 0.4, 0, 22.5)) shape.box(0.4, 0.4, 258.4, 264.8, "steel", x, y);
    shape.lathe([[3.4, 265.2], [2.6, 267.4], [1.7, 268.4], [1.5, 272], [1.7, 272.2], [1.1, 273.4], [0.7, 285], [0.9, 285.4], [0.9, 286.4], [0.3, 287], [0.1, 290]], 8, "steel", 0.4, 0, 22.5);
    shape.box(1.5, 1.5, 270.4, 271.6, "lamp", 0.4, 0, { floor: true });
    // The doorways on both streets, tall and framed in stone.
    for (const s of [1, -1]) { const y = s > 0 ? 20.4 : -18.4; shape.box(8, 0.6, 0, 13, "limestone", 0.3, y).box(3.6, 0.8, 0, 9.6, "iron", 0.3, y + s * 0.1); }
  },
};

/** The Oculus: white ribs on either side of a long skylight, each running on upwards and out into a wing. */
const oculus: Landmark = {
  name: "Oculus", at: [-10, 449], heading: 38, clears: 12, height: 48,
  build(shape) {
    const LONG = 54, COUNT = 27, at = (i: number) => (i / COUNT * 2 - 1) * (LONG - 2);
    shape.prism(Array.from({ length: 28 }, (_, i): [number, number] => { const a = 2 * Math.PI * i / 28; return [(LONG + 1.4) * Math.cos(a), 17.6 * Math.sin(a)]; }), 0, 0.7, "marble");
    /** A rib from its foot over the hall to the skylight, `x` metres from the middle. */
    const inner = (x: number, side: number): Point3[] => {
      const swell = Math.sqrt(1 - (x / LONG) ** 2), foot = 16.4 * swell, top = 9 + 20 * swell ** 1.3;
      return [0, 0.22, 0.45, 0.66, 0.84, 1].map((t): Point3 => { const a = t * Math.PI / 2; return [x, side * (1.4 + (foot - 1.4) * Math.cos(a) ** 0.9), 0.7 + (top - 0.7) * Math.sin(a) ** 0.95]; });
    };
    /** The same rib's wing: it leaves the hall below the top and sweeps out, longest in the middle. */
    const wing = (x: number, side: number): Point3[] => {
      const swell = Math.sqrt(1 - (x / LONG) ** 2), foot = 16.4 * swell, top = 9 + 20 * swell ** 1.3, reach = 5 + 21 * swell, rise = 4 + 14.6 * swell;
      return [0, 0.3, 0.62, 1].map((t): Point3 => [x * (1 + 0.1 * t), side * (1.4 + foot * 0.24 + reach * t), top - 1.2 + (rise + 0.6) * t ** 0.85]);
    };
    for (const side of [1, -1]) for (let i = 0; i <= COUNT; i++) {
      const x = at(i), rib = inner(x, side), out = wing(x, side);
      shape.cable(rib, 1.05, "white");
      out.forEach((p, k) => { if (k + 1 < out.length) shape.beam(p, out[k + 1], 1.1 - 0.28 * k, "white", 0.82 - 0.28 * k); });
      // The wing's root rests on the rib below.
      shape.beam(rib[3], out[1], 0.6, "white", 0.4);
      if (i === COUNT) continue;
      const next = inner(at(i + 1), side);
      for (let k = 0; k + 1 < rib.length; k++) {
        const quad = side > 0 ? [next[k], rib[k], rib[k + 1], next[k + 1]] : [rib[k], next[k], next[k + 1], rib[k + 1]];
        shape.face([quad[0], quad[1], quad[2]], "glaze").face([quad[0], quad[2], quad[3]], "glaze");
      }
      shape.beam(rib[5], next[5], 0.9, "white").beam(out[0], wing(at(i + 1), side)[0], 0.8, "white");
    }
    // The skylight along the spine.
    for (let i = 0; i < COUNT; i++) { const [a, b] = [inner(at(i), 1)[5], inner(at(i + 1), 1)[5]]; shape.face([[a[0], -a[1], a[2]], [b[0], -b[1], b[2]], b, a], "glaze"); }
    // Portals at both ends.
    for (const s of [1, -1]) { shape.box(3, 6.4, 0, 9.4, "white", s * (LONG - 1.6), 0, { top: 0.6 }).box(3.4, 3.6, 0.7, 5, "iron", s * (LONG - 1.5), 0); }
  },
};

export const newYork: readonly Landmark[] = [oneWorldTrade, statueOfLiberty, brooklynBridge, manhattanBridge, woolworth, spruceStreet, wallStreet, pineStreet, oculus];
