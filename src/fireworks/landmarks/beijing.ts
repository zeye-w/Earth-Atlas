import type { Point3 } from "../cityMesh.ts";
import { facadeLook, Shape, type Landmark, type Surface } from "./shape.ts";

type Plan = [number, number][];
type Edge = { at: [number, number]; out: [number, number] };

/** An upright fin standing `proud` of a wall, along a path of points with the wall's outward direction: two sides, a front and closed ends. */
function fin(shape: Shape, path: readonly { p: Point3; out: readonly [number, number] }[], wide: number, proud: number, surface: Surface): void {
  const section = ({ p: [x, y, z], out: [a, b] }: (typeof path)[number]): Point3[] =>
    [[-0.4, -1], [proud, -1], [proud, 1], [-0.4, 1]].map(([d, s]): Point3 => [x + a * d - b * s * wide / 2, y + b * d + a * s * wide / 2, z]);
  for (let i = 0; i + 1 < path.length; i++) {
    const low = section(path[i]), high = section(path[i + 1]);
    for (let k = 0; k < 3; k++) shape.face([low[k], low[k + 1], high[k + 1], high[k]], surface);
  }
  shape.face(section(path.at(-1)!), surface).face(section(path[0]).reverse(), surface);
}

/** The open top of a skin: a rim, its inner side, and a roof `depth` below. */
function openTop(shape: Shape, rim: readonly Point3[], thick: number, depth: number, surface: Surface, roof: Surface): void {
  const inner = rim.map(([x, y, z]): Point3 => { const r = Math.hypot(x, y), k = 1 - thick / r; return [x * k, y * k, z]; }), deck = inner.map(([x, y, z]): Point3 => [x, y, z - depth]);
  shape.loft(rim, inner, surface).loft(inner, deck, surface).face(deck, roof);
}

/** A square of half-width 1 with rounded corners, and places for fins on it. */
function roundedSquare(corner: number, perSide: number, perCorner: number): { outline: Plan; fins: Edge[] } {
  const outline: Plan = [], fins: Edge[] = [], flat = 1 - corner;
  for (let side = 0; side < 4; side++) {
    const c = Math.cos(side * Math.PI / 2), s = Math.sin(side * Math.PI / 2), turn = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
    for (let i = 0; i <= 4; i++) { const a = Math.PI / 2 * i / 4; outline.push(turn(flat + corner * Math.cos(a), flat + corner * Math.sin(a))); }
    for (let i = 0; i < perSide; i++) fins.push({ at: turn(1, flat * (2 * i / (perSide - 1) - 1)), out: turn(1, 0) });
    for (let i = 1; i <= perCorner; i++) { const a = Math.PI / 2 * i / (perCorner + 1); fins.push({ at: turn(flat + corner * Math.cos(a), flat + corner * Math.sin(a)), out: turn(Math.cos(a), Math.sin(a)) }); }
  }
  return { outline, fins };
}

/** The "zun", a ritual wine vessel: wide at the foot, a waist at three quarters, a flared crown. */
const citic: Landmark = {
  name: "CITIC Tower (China Zun)", at: [-22.5, 311], heading: 0, clears: 30, height: 528,
  build(shape) {
    const WAIST = 385, TOP = 528, LOBBY = 17, BELTS = [70, 136, 202, 268, 334, 400, 462];
    const half = (z: number) => z < WAIST ? 27 + 12 * ((WAIST - z) / WAIST) ** 1.75 : 27 + 7.5 * ((z - WAIST) / (TOP - WAIST)) ** 1.6;
    const { outline, fins } = roundedSquare(0.3, 9, 3);
    const ring = (z: number, inset = 0): Point3[] => outline.map(([x, y]) => [x * (half(z) - inset), y * (half(z) - inset), z]);
    shape.look = facadeLook("fins", 3);
    // A tall lobby drawn in behind the feet of the fins.
    shape.loft(ring(0, 4), ring(LOBBY, 4), "glaze").loft(ring(LOBBY, 4), ring(LOBBY), "steel");
    for (const { at: [x, y], out: [a, b] } of fins) {
      const foot = half(0) + 1.5, head = half(LOBBY);
      shape.beam([x * foot, y * foot, 0.15], [x * head + a * 0.2, y * head + b * 0.2, LOBBY + 0.5], 1.3, "steel");
    }
    const levels = [LOBBY];
    for (const belt of [...BELTS, 496]) { const from = levels.at(-1)!; levels.push((from + belt) / 2, belt); if (belt < 490) levels.push(belt + 5); }
    levels.push(510, 522);
    for (let i = 0; i + 1 < levels.length; i++) shape.loft(ring(levels[i]), ring(levels[i + 1]), BELTS.includes(levels[i]) ? "steel" : levels[i] === 496 ? "glaze" : "glass");
    shape.loft(ring(522), ring(TOP), "steel");
    openTop(shape, ring(TOP), 1.6, 9, "steel", "slate");
    const path = (from: number, to: number, { at: [x, y], out }: Edge) => [from, ...levels.filter((z) => z > from && z < to), to].map((z) => ({ p: [x * half(z), y * half(z), z] as Point3, out }));
    for (const edge of fins) { fin(shape, path(LOBBY, 496, edge), 0.8, 0.8, "steel"); fin(shape, path(496, 524, edge), 1.1, 0.9, "lamp"); }
    // Plant and the cradle of the window cleaners on the roof.
    shape.box(34, 30, 518.5, 524, "steel").box(12, 12, 524, 526.5, "granite").box(5, 18, 524, 526, "iron", -13);
  },
};

/**
 * Two towers leaning towards each other, joined by an L on the ground and one
 * in the air: every outer and inner wall is a plane leaning by six degrees.
 */
const cctv: Landmark = {
  name: "CCTV Headquarters", at: [-216.2, 567.5], heading: 0, clears: [[-300, 480], [-133, 480], [-133, 656], [-300, 656]], height: 234,
  build(shape) {
    const LEAN = Math.tan(6 * Math.PI / 180), BASE = 46, UNDER = 162, X = 79.2, Y = 84, WIDE = 49;
    // Walls by where they stand on the ground and which way they lean: west, inner west, inner east, east; south to north likewise.
    const xs = [[-X, 1], [-X + WIDE, 1], [X - WIDE, -1], [X, -1]], ys = [[-Y, 1], [-Y + WIDE + 3, 1], [Y - WIDE - 3, -1], [Y, -1]];
    // Heights: the upper roof falls from the south-east tower to the north-west one, the lower one from the corner to the towers.
    type Level = readonly [number, number, number];
    const ground: Level = [0, 0, 0], low: Level = [BASE - 6, 0.05, 0.05], under: Level = [UNDER, 0, 0], top: Level = [222, 0.11, -0.11];
    const at = (i: number, j: number, [c, cx, cy]: Level): Point3 => {
      const [x, a] = xs[i], [y, b] = ys[j], z = (c + cx * x + cy * y) / (1 - LEAN * (cx * a + cy * b));
      return [x + a * LEAN * z, y + b * LEAN * z, z];
    };
    shape.look = facadeLook("grid", 10);
    /** A wall between two corners seen from outside (left, right), with its braces. */
    const wall = (left: [number, number], right: [number, number], from: Level, to: Level, dense: number) => {
      const face = [at(...left, from), at(...right, from), at(...right, to), at(...left, to)];
      shape.face(face, "paleGlass");
      braces(shape, face, dense);
    };
    // Each piece: columns i..i+1 and rows j..j+1 of the plan, from one level to another, and which sides are open.
    const NW: [number, number] = [0, 2], SE: [number, number] = [2, 0];
    const piece = ([i, j]: [number, number], from: Level, to: Level, open: string, dense: number) => {
      if (open.includes("s")) wall([i, j], [i + 1, j], from, to, dense);
      if (open.includes("e")) wall([i + 1, j], [i + 1, j + 1], from, to, dense);
      if (open.includes("n")) wall([i + 1, j + 1], [i, j + 1], from, to, dense);
      if (open.includes("w")) wall([i, j + 1], [i, j], from, to, dense);
    };
    const cap = (cells: [number, number][], level: Level, surface: Surface, up: boolean) => {
      for (const [i, j] of cells) { const face = [at(i, j, level), at(i + 1, j, level), at(i + 1, j + 1, level), at(i, j + 1, level)]; shape.face(up ? face : face.reverse(), surface); }
    };
    piece(NW, ground, low, "wns", 2); piece([1, 2], ground, low, "ns", 2); piece([2, 2], ground, low, "ne", 2); piece([2, 1], ground, low, "ew", 2); piece(SE, ground, low, "wse", 2);
    piece(NW, low, under, "wnes", 1); piece(SE, low, under, "wnes", 1);
    piece(NW, under, top, "wne", 2); piece([0, 1], under, top, "we", 2); piece([0, 0], under, top, "ws", 2); piece([1, 0], under, top, "sn", 2); piece(SE, under, top, "sen", 2);
    cap([[1, 2], [2, 2], [2, 1]], low, "granite", true);
    cap([[0, 1], [0, 0], [1, 0]], under, "steel", false);
    cap([[0, 2], [0, 1], [0, 0], [1, 0], [2, 0]], top, "granite", true);
    // Kerbs along the roofs' outer edges.
    const kerb = (level: Level, ...corners: [number, number][]) => shape.cable(corners.map(([i, j]) => at(i, j, level)), 1.4, "steel");
    kerb(top, [0, 0], [3, 0], [3, 1], [1, 1], [1, 3], [0, 3], [0, 0]); kerb(low, [1, 3], [3, 3], [3, 1]); kerb(low, [1, 2], [2, 2], [2, 1]);
    kerb(under, [0, 2], [0, 0], [2, 0]); kerb(under, [1, 2], [1, 1], [2, 1]);
    // Plant on the roofs, and the round panes in the floor of the overhang.
    const deck = (x: number, y: number, wide: number, deep: number, high: number, [c, cx, cy]: Level, surface: Surface) => { const z = c + cx * x + cy * y; shape.box(wide, deep, z - 3, z + high, surface, x, y); };
    deck(-36, -40, 26, 20, 3.5, top, "steel"); deck(-36, 26, 20, 24, 3.5, top, "steel"); deck(33, -38, 22, 18, 3.5, top, "steel"); deck(-34, -10, 12, 22, 2.5, top, "slate"); deck(-6, -40, 14, 12, 2.5, top, "slate");
    deck(8, 53, 34, 14, 3, low, "steel"); deck(50, 53, 18, 18, 3.5, low, "slate"); deck(50, 14, 14, 24, 3, low, "steel");
    for (const [x, y] of [[-45, -30], [-34, -48], [-22, -34]]) shape.face(Array.from({ length: 14 }, (_, i): Point3 => [x + 3 * Math.cos(-i * Math.PI / 7), y + 3 * Math.sin(-i * Math.PI / 7), UNDER - 0.4]), "glaze");
    // The way in, under the overhang's side of both towers.
    shape.box(26, 7, 0, 7, "glaze", 47, -76).box(30, 10, 7, 8, "steel", 47, -77).box(7, 26, 0, 7, "glaze", -72, 50).box(10, 30, 7, 8, "steel", -73, 50);
  },
};

/** The slanting tubes on a leaning wall, in the wall's plane; every other one ends where the load is light (`dense` 1). */
function braces(shape: Shape, wall: readonly Point3[], dense: number): void {
  const [a, b, , d] = wall, wide = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / wide, (b[1] - a[1]) / wide];
  const rise = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], along = rise[0] * u[0] + rise[1] * u[1], up = rise.map((v, k) => v - along * (u[k] ?? 0)), high = up[2];
  if (wide < 2 || high < 2) return;
  const slope = up.map((v) => v / high), out = [u[1], -u[0]], flat = Math.hypot(1, slope[0] * out[0] + slope[1] * out[1]), lift = 0.35 / flat;
  // Positions along the wall from the model's origin, and heights: one pattern across neighbouring pieces.
  const start = a[0] * u[0] + a[1] * u[1], corners = wall.map((p): [number, number] => [p[0] * u[0] + p[1] * u[1], p[2]]);
  const place = (s: number, z: number): Point3 => [a[0] + (s - start) * u[0] + slope[0] * (z - a[2]) + out[0] * lift, a[1] + (s - start) * u[1] + slope[1] * (z - a[2]) + out[1] * lift, z];
  const STEP = 9.6, RISE = 1.35, HALF = 0.62;
  for (const way of [1, -1]) {
    const values = corners.map(([s, z]) => s - way * z / RISE), first = Math.ceil(Math.min(...values) / STEP), last = Math.floor(Math.max(...values) / STEP);
    for (let m = first; m <= last; m++) {
      if (dense < 2 && (m * way + 400) % 2) continue;
      // The part of the line s = m · STEP + way · z / RISE inside the wall.
      let from = -1e9, to = 1e9;
      corners.forEach(([s0, z0], i) => {
        const [s1, z1] = corners[(i + 1) % corners.length], dx = s1 - s0, dz = z1 - z0;
        const side = (z: number) => dx * (z - z0) - dz * (m * STEP + way * z / RISE - s0), c = side(0), k = side(1) - c;
        if (Math.abs(k) < 1e-9) { if (c < 0) to = from; } else if (k > 0) from = Math.max(from, -c / k); else to = Math.min(to, -c / k);
      });
      if (to - from < 3) continue;
      const p = (z: number, off: number) => place(m * STEP + way * z / RISE + off, z);
      shape.face([p(from, -HALF), p(from, HALF), p(to, HALF), p(to, -HALF)], "slate");
    }
  }
}

/** China World Trade Center Tower III: a slim shaft whose cut corners widen upwards, under a lantern of tall fins. */
const chinaWorld: Landmark = {
  name: "China World Trade Center Tower III", at: [-695.5, 252.8], heading: 0, clears: 15, height: 330,
  build(shape) {
    const SHAFT = 296, BELTS = [58, 118, 178, 238];
    const half = (z: number) => 27.5 - 6.8 * Math.min(1, z / SHAFT) ** 1.25, cut = (z: number) => 4.5 + 4 * Math.min(1, z / SHAFT);
    const ring = (z: number, grow = 0): Point3[] => {
      const w = half(z) + grow, c = cut(z) + grow * 0.6;
      return ([[w, -w + c], [w, w - c], [w - c, w], [-w + c, w], [-w, w - c], [-w, -w + c], [-w + c, -w], [w - c, -w]] as Plan).map(([x, y]) => [x, y, z]);
    };
    shape.look = facadeLook("fins", 1);
    shape.loft(ring(0, -1.5), ring(13, -1.5), "glaze").loft(ring(13, -1.5), ring(13), "steel");
    const levels = [13];
    for (const belt of [...BELTS, SHAFT]) { const from = levels.at(-1)!; levels.push((from + belt) / 2, belt); if (belt < SHAFT) levels.push(belt + 5); }
    for (let i = 0; i + 1 < levels.length; i++) shape.loft(ring(levels[i]), ring(levels[i + 1]), BELTS.includes(levels[i]) ? "slate" : "glass");
    // Fins run on past the roof; between them the lantern.
    const FINS = 9, side = (z: number, k: number, turn: number, grow = 0): Point3 => {
      const w = half(z) + grow, y = (w - cut(z)) * (2 * k / (FINS - 1) - 1), c = [1, 0, -1, 0][turn], s = [0, 1, 0, -1][turn];
      return [w * c - y * s, w * s + y * c, z];
    };
    for (let turn = 0; turn < 4; turn++) {
      const out = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn] as [number, number], q = Math.SQRT1_2, diagonal: [number, number] = [q * (out[0] - out[1]), q * (out[1] + out[0])];
      for (let k = 0; k < FINS; k++) {
        const edge = k === 0 || k === FINS - 1;
        shape.beam(side(0.1, k, turn, 0.2), side(13.4, k, turn, 0.2), 1.3, "steel");
        fin(shape, levels.map((z) => ({ p: side(z, k, turn), out })), edge ? 1.1 : 0.7, 0.7, "steel");
        const tip = side(edge ? 324 : 330, k, turn, -0.6);
        shape.beam(side(SHAFT - 0.5, k, turn), tip, edge ? 1.2 : 0.9, "steel", 0.6).box(0.55, 0.55, tip[2] - 0.4, tip[2], "steel", tip[0], tip[1]);
      }
      for (const t of [0.33, 0.67]) {
        const mid = (z: number): Point3 => { const a = side(z, FINS - 1, turn), b = side(z, 0, (turn + 1) % 4); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z]; };
        fin(shape, levels.map((z) => ({ p: mid(z), out: diagonal })), 0.6, 0.6, "steel");
        shape.beam(mid(SHAFT - 0.5), mid(321), 0.8, "steel", 0.05);
      }
    }
    shape.face(ring(SHAFT), "granite");
    shape.loft(ring(SHAFT, -3), ring(320, -3.5), "glaze").face(ring(320, -3.5), "slate");
    for (const z of [301, 309, 317]) shape.loft(ring(z, -2.6), ring(z + 1.4, -2.6), "lamp").loft(ring(z + 1.4, -2.6), ring(z + 1.4, -3.6), "lamp").loft(ring(z, -3.6), ring(z, -2.6), "lamp");
    for (const z of [305, 313, 320.5]) { const loop = ring(z, -0.2); shape.cable([...loop, loop[0]], 0.7, "steel"); }
    shape.box(18, 18, 320, 325, "steel").box(3, 9, 325, 327, "iron", 4);
    // A glass roof over the way in.
    shape.box(24, 9, 7, 8, "steel", 0, 31, { floor: true }).columns([-10, 34], [10, 34], 4, 0, 7, 0.5, "steel");
  },
};

/** After a cong, the ritual jade tube, square outside and round within: tiers of glass that lean out, each stepping back over the last, blocks at the corners, and the round core on top. */
const taikang: Landmark = {
  name: "Taikang Group Tower", at: [101.8, 137], heading: 0, clears: 15, height: 220,
  build(shape) {
    const LOBBY = 14, EAVES = 206, TIERS = 10, TIER = (EAVES - LOBBY) / TIERS, HX = 26, HY = 30, NOTCH = 5.4;
    // Half the size at a height, as a share of that at the top.
    const size = (z: number) => 0.92 + 0.07 * z / EAVES;
    /** The square with a shallow bay down the middle of each side. */
    const corner = (sx: number, sy: number, k: number, z: number): Point3[] => {
      const x0 = NOTCH, x1 = HX * k, y0 = NOTCH, y1 = HY * k, loop: Plan = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      return (sx * sy > 0 ? loop : loop.reverse()).map(([x, y]) => [sx * x, sy * y, z]);
    };
    const core = (k: number, z: number): Point3[] => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Plan).map(([x, y]) => [x * (HX * k - 2.4), y * (HY * k - 2.4), z]);
    shape.look = facadeLook("bands", 1);
    shape.loft(core(0.9, 0), core(0.9, LOBBY), "glaze").loft(core(0.92, LOBBY), core(1, EAVES), "glass").face(core(1, EAVES), "slate");
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      for (const [x, y] of [[HX * 0.9, HY * 0.9], [HX * 0.9, 9], [8, HY * 0.9]]) shape.box(2, 2, 0, LOBBY, "steel", sx * x, sy * y, { roof: null });
      shape.face(corner(sx, sy, size(LOBBY), LOBBY).reverse(), "steel");
      for (let i = 0; i < TIERS; i++) {
        const low = LOBBY + i * TIER, high = low + TIER, lip = high - 2.6, k = size(low), wide = size(high) + 0.022;
        const at = (z: number) => k + (wide - k) * (z - low) / (lip - low);
        shape.loft(corner(sx, sy, k, low), corner(sx, sy, wide, lip), "paleGlass");
        // Level grooves between the tiers and thin ledges across them.
        shape.loft(corner(sx, sy, wide, lip), corner(sx, sy, wide, lip + 1), "white").face(corner(sx, sy, wide, lip + 1), "steel").loft(corner(sx, sy, k - 0.012, lip + 1), corner(sx, sy, size(high), high), "slate");
        for (const t of [0.25, 0.5, 0.75]) { const z = low + (lip - low) * t; shape.loft(corner(sx, sy, at(z), z), corner(sx, sy, at(z) + 0.012, z + 0.7), "steel").face(corner(sx, sy, at(z) + 0.012, z + 0.7), "steel"); }
      }
      shape.face(corner(sx, sy, size(EAVES), EAVES), "slate");
    }
    // Bars across the bays, a strip of light at every tier.
    for (let i = 1; i <= TIERS; i++) for (const [x, y, w, d] of [[0, 1, 2 * NOTCH, 1.2], [0, -1, 2 * NOTCH, 1.2], [1, 0, 1.2, 2 * NOTCH], [-1, 0, 1.2, 2 * NOTCH]]) {
      const z = LOBBY + i * TIER, k = size(z); shape.box(w, d, z - 2.6, z - 1.4, "lamp", x * (HX * k - 1.9), y * (HY * k - 1.9), { floor: true });
    }
    // The round core.
    shape.lathe([[21.5, EAVES], [21.5, 208]], 32, "steel").lathe([[20.6, 208], [21.4, 216.5]], 32, "paleGlass").lathe([[21.8, 216.5], [21.8, 218], [19.8, 218], [19.8, 216]], 32, "white").lathe([[20.9, 208], [21, 209]], 32, "lamp");
    shape.box(17, 13, 217, 220, "steel");
  },
};

/** Three square towers on two long halls: the middle one ends in a lantern of glass behind a lattice, the pair behind it in open frames. */
const yintai: Landmark = {
  name: "Beijing Yintai Centre", at: [-638, -279.3], heading: 0, height: 250,
  clears: [[-722, -340], [-548, -340], [-548, -328], [-612, -326], [-612, -272], [-646, -272], [-646, -326], [-722, -328]],
  build(shape) {
    /** A shaft with cut-in corners, its walls a grid of stone bars: `bays` to a side. */
    const shaft = (half: number, top: number, bays: number, storey: number): Shape => {
      const tower = new Shape(), CUT = 2.4, inner = half - CUT;
      tower.look = facadeLook("grid", 4);
      tower.box(2 * inner, 2 * inner, 0, top, "glass", 0, 0, { roof: "slate" });
      for (let turn = 0; turn < 4; turn++) {
        const side = new Shape(), W = 2 * (half - CUT - 0.6); side.look = tower.look;
        side.box(W, CUT, 12, top, "glass", 0, inner + CUT / 2 - 0.3, { floor: true, roof: "granite" }).box(W, CUT - 1.4, 0, 12, "glaze", 0, inner + (CUT - 1.4) / 2, { roof: null });
        for (let i = 0; i <= bays; i++) side.box(i % 2 ? 0.7 : 1.2, 0.9, 0, top, "limestone", W * (i / bays - 0.5), half - 0.25);
        for (let z = 12; z < top - 2; z += storey) side.box(W, 0.6, z, z + 1.1, "limestone", 0, half - 0.2, { floor: true });
        tower.add(side, 0, 0, 0, turn * 90);
      }
      return tower;
    };
    shape.add(shaft(19, 208, 8, 8.4));
    // The lantern: a collar, a glowing box, the lattice before it, a flat lid.
    shape.box(35, 35, 208, 212, "slate").box(39.6, 39.6, 212, 213.6, "limestone", 0, 0, { floor: true }).box(32, 32, 213.6, 243, "lamp", 0, 0, { roof: "slate" });
    for (let turn = 0; turn < 4; turn++) {
      const side = new Shape();
      for (let i = 0; i <= 6; i++) side.box(i % 3 ? 0.7 : 1.5, i % 3 ? 0.7 : 1.5, 213.6, 244, "iron", 36 * (i / 6 - 0.5), 18);
      for (let z = 218.6; z < 243; z += 5) side.box(36, 0.7, z, z + 0.8, "iron", 0, 18, { floor: true });
      for (const i of [0, 1, 2, 3, 4, 5]) side.box(3, 0.4, 226, 231, "gold", 36 * ((i + 0.5) / 6 - 0.5), 17.8, { floor: true });
      shape.add(side, 0, 0, 0, turn * 90);
    }
    shape.box(39.6, 39.6, 244, 245.6, "limestone", 0, 0, { floor: true }).box(30, 30, 245.6, 248, "slate").box(14, 14, 248, 250, "steel");
    for (const x of [-77.5, 83.5]) {
      const pair = shaft(21, 174, 8, 7.4);
      // Open frames round the roof.
      pair.box(30, 30, 174, 180, "slate").box(18, 18, 180, 183, "steel");
      for (let turn = 0; turn < 4; turn++) {
        const side = new Shape();
        for (let i = 0; i < 6; i++) side.box(1.3, 1.3, 174, 184.4, "limestone", 40 * (i / 5 - 0.5), 20);
        side.box(41.6, 1.6, 184.4, 186, "limestone", 0, 20, { floor: true }).box(39, 0.5, 175, 176, "lamp", 0, 19.4);
        pair.add(side, 0, 0, 0, turn * 90);
      }
      shape.add(pair, x, -55.5);
    }
    // The halls between them, with roofs of glass.
    for (const [x0, x1, y0, y1] of [[-54.5, -20, -19.5, 19], [20, 91.5, -19.5, 19], [-56, 62, -76, -34.5]]) {
      const x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = x1 - x0, d = y1 - y0;
      shape.look = facadeLook("grid", 1);
      shape.box(w, d, 0, 24, "stoneWindows", x, y, { roof: null }).box(w + 0.8, d + 0.8, 24, 25.4, "limestone", x, y, { floor: true, roof: "granite" }).box(w + 0.6, d + 0.6, 6, 7, "limestone", x, y, { floor: true });
      shape.gable(w * 0.7, d * 0.4, 25.4, 29, "glaze", "x", x, y, "steel");
    }
    shape.box(26, 9, 7, 8, "steel", 0, 24, { floor: true }).columns([-11, 27], [11, 27], 4, 0, 7, 0.5, "steel");
  },
};

export const beijing: readonly Landmark[] = [citic, cctv, chinaWorld, taikang, yintai];
