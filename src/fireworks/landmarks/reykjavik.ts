import type { Point3 } from "../cityMesh.ts";
import { boxOutline, ringOutline, Shape, type Landmark, type Surface } from "./shape.ts";

type Spot = readonly [number, number];
const both = [-1, 1] as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);
const chance = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
/** From pairs of place and value, straight between them. */
const along = (line: readonly Spot[], at: number) => { const i = Math.max(1, line.findIndex(([x]) => x >= at)), [a, u] = line[i - 1], [b, v] = line[i]; return mix(u, v, Math.min(1, Math.max(0, (at - a) / (b - a)))); };

/* --------------------------------------------------------- Hallgrímskirkja */

/** How high the columns stand beside the tower, by their distance from its middle. */
const FLANK: readonly Spot[] = [[5.4, 45], [6.1, 41], [6.8, 37.2], [7.5, 33.4], [8.2, 29.3], [8.9, 25.5], [9.6, 21.4], [10.3, 17.6], [11, 14.6], [11.8, 12.4], [12.6, 10.8], [13.4, 9.4], [14.2, 8.5], [15.2, 7.7], [17, 6.8], [20, 6.1], [26.4, 5.4]];
/** The wings before them, which sweep up to the tower more gently. */
const WING: readonly Spot[] = [[5.2, 14.2], [6.5, 12.6], [8, 11.2], [10, 9.8], [12, 8.7], [14, 7.9], ...FLANK.slice(13)];
/** Half the width of the crown, by height. */
const CROWN: readonly Spot[] = [[53.5, 4.9], [57, 4.8], [60, 4.3], [63, 3.55], [66, 2.65], [69, 1.65], [71.5, 0.7], [72, 0.5]];

/** A window with a pointed head on a wall that faces `out` (-1 or 1) along x or y. */
function lancet(shape: Shape, axis: "x" | "y", out: number, wall: number, middle: number, wide: number, low: number, high: number, surface: Surface): void {
  const spring = high - wide * 1.1, h = wide / 2, line: Spot[] = [[-h, low], [h, low], [h, spring], [h * 0.62, mix(spring, high, 0.6)], [0, high], [-h * 0.62, mix(spring, high, 0.6)], [-h, spring]];
  const points = line.map(([u, z]): Point3 => axis === "y" ? [middle - u * out, wall, z] : [wall, middle + u * out, z]);
  shape.face(points, surface);
}

/** Expressionist concrete after columns of basalt: a tower with a stepped crown, flanks that sweep down to low curved wings, a plain Gothic nave and a round choir. */
const hallgrimskirkja: Landmark = {
  name: "Hallgrímskirkja", at: [296.5, -452.3], heading: 328.2, height: 74.5,
  clears: [[263, -462], [310, -428], [324, -440], [336, -500], [326, -508], [312, -506]],
  build(shape) {
    const HALF = 4.7, WALL: Surface = "marble";
    const column = (x: number, y: number, low: number, high: number, radius: number, turn = 0) => shape.prism(ringOutline(radius, 6, x, y, turn), low, high, WALL);
    // The tower: smooth faces between ribbed corners.
    shape.box(2 * HALF, 2 * HALF, 0, 53.5, WALL);
    for (const x of both) for (const y of both) for (const [dx, dy] of [[0, 0], [0.85, 0], [0, 0.85]]) column(x * (HALF - dx), y * (HALF - dy), 0, 49.4 - (dx + dy) * 0.8, 0.5);
    for (const out of both) for (const axis of ["x", "y"] as const) {
      const wall = out * (HALF + 0.06), nave = axis === "y" && out < 0;
      // Clocks on all four sides, small windows below them.
      const dial = (radius: number, off: number, surface: Surface) => {
        const ring = ringOutline(radius, 20).map(([u, v]): Point3 => axis === "y" ? [-u * out, wall + out * off, 45 + v] : [wall + out * off, u * out, 45 + v]);
        shape.face(ring, surface);
      };
      dial(1.5, 0, "iron"); dial(1.3, 0.05, "white");
      const hand = (u: number, v: number, wide: number) => { const at = (a: number, b: number): Point3 => axis === "y" ? [a, wall + out * 0.12, 45 + b] : [wall + out * 0.12, a, 45 + b]; shape.beam(at(0, 0), at(u, v), wide, "iron"); };
      hand(0.5, 0.6, 0.2); hand(-0.3, 1.05, 0.14);
      for (const z of [40.4, 35.6, 30.8, 26, 21.2]) if (!nave || z > 28) lancet(shape, axis, out, wall, 0, 0.55, z, z + 1.7, "iron");
      // The belfry stands open between its ribs.
      for (const [u, wide, high] of [[-2.7, 1.15, 53.2], [0, 1.35, 54.6], [2.7, 1.15, 53.2]]) {
        lancet(shape, axis, out, out * (HALF + 0.42), u, wide, 49.6, high, "iron");
      }
      for (const u of [-4.1, -1.35, 1.35, 4.1]) for (const d of [-0.42, 0.42]) { const v = u + d, r = 0.42; if (axis === "y") column(v, out * (HALF + 0.05), 48.4, 55.6, r); else column(out * (HALF + 0.05), v, 48.4, 55.6, r, 30); }
    }
    // The crown: rings of columns, each a step higher and further in, set over the gaps of the last.
    const TIERS = 11, from = 53.4, rise = (72 - from) / TIERS;
    for (const i of steps(TIERS)) {
      const z = from + i * rise, half = along(CROWN, z + rise * 0.6), count = Math.max(1, Math.round(2 * half / 1.12)), pitch = 2 * half / count, high = z + rise * 1.25;
      shape.box(2 * half, 2 * half, z - 0.6, z + rise, WALL);
      for (const side of steps(4)) for (const k of steps(count)) {
        const u = -half + (k + 0.5) * pitch, c = Math.cos(side * Math.PI / 2), s = Math.sin(side * Math.PI / 2), out = half + 0.04;
        shape.prism(ringOutline(pitch * 0.46, 6, out * c - u * s, out * s + u * c, side * 90 + 30), z - 0.9, high, WALL, { floor: true });
      }
    }
    shape.beam([0, 0, 71.6], [0, 0, 74.5], 0.24, "white").beam([-0.75, 0, 73.6], [0.75, 0, 73.6], 0.22, "white");
    // The portal, tall and pointed, with its door.
    lancet(shape, "y", 1, HALF + 0.08, 0, 3.4, 0, 14.4, "granite");
    lancet(shape, "y", 1, HALF + 0.12, 0, 2.3, 4.4, 13.2, "iron");
    shape.box(2.2, 0.3, 0, 3.6, "copper", 0, HALF + 0.12);

    // Flanks: steep fins at the back of the tower, lower wings with slate roofs before them, bowed forward at the ends.
    const front = (x: number) => 4.4 + 3.3 * Math.max(0, (x - 5) / 21) ** 1.6, REAR = -4.9;
    for (const side of both) {
      for (const [x, high] of FLANK.slice(0, 9)) for (const y of [-4.35, -3.45, -2.55]) column(side * x, y, 0, high - (y > -3 ? 0.9 : 0), 0.5);
      const PITCH = 0.86, count = Math.round((26 - 5.2) / PITCH);
      for (const i of steps(count)) {
        const x = 5.2 + (i + 0.5) * PITCH, high = along(WING, x), next = along(WING, x + PITCH), y = front(x);
        column(side * x, y, 0, high, 0.5);
        column(side * x, REAR, 0, high, 0.5);
        const a = side * (x - PITCH / 2), b = side * (x + PITCH / 2), ya = front(x - PITCH / 2), yb = front(x + PITCH / 2);
        const low: Point3[] = [[a, REAR, 0], [b, REAR, 0], [b, yb, 0], [a, ya, 0]], top: Point3[] = [[a, REAR, high - 0.5], [b, REAR, next - 0.5], [b, yb, next - 0.5], [a, ya, high - 0.5]];
        if (side < 0) { low.reverse(); top.reverse(); }
        shape.loft(low, top, WALL).face([top[0], top[1], top[2]], "slate").face([top[0], top[2], top[3]], "slate");
      }
      const deep = front(26) - REAR;
      for (const k of steps(15)) column(side * 26, REAR + deep * (k + 0.5) / 15, 0, along(WING, 26), 0.5, 30);
    }

    // The nave: steep dark roof, slender windows between buttresses that lean on it.
    const NEAR = -HALF, FAR = -46.6, long = NEAR - FAR, my = (NEAR + FAR) / 2, W = 8.2;
    shape.box(2 * W, long, 0, 18, WALL, 0, my, { roof: null }).gable(2 * W, long, 18, 27, "slate", "y", 0, my, WALL);
    shape.box(20.2, long, 0, 4.5, WALL, 0, my, { roof: "granite" });
    const BAYS = 11, bay = long / BAYS;
    for (const side of both) {
      for (const i of steps(BAYS + 1)) {
        const y = NEAR - 0.4 - i * (long - 0.8) / BAYS, t = 0.42, x = (v: number) => side * v;
        // A pier with a sloping back.
        const low: Point3[] = [[x(W), y - t, 0], [x(10.5), y - t, 0], [x(10.5), y + t, 0], [x(W), y + t, 0]], high: Point3[] = [[x(W), y - t, 19.2], [x(W + 0.75), y - t, 19.2], [x(W + 0.75), y + t, 19.2], [x(W), y + t, 19.2]];
        if (side < 0) { low.reverse(); high.reverse(); }
        const middle = low.map(([px, py]): Point3 => [Math.abs(px) > W + 0.1 ? x(W + 1.15) : px, py, 9]);
        shape.loft(low, middle, WALL).loft(middle, high, WALL).face(high, WALL);
      }
      for (const i of steps(BAYS)) lancet(shape, "x", side, side * (W + 0.06), NEAR - (i + 0.5) * bay, 1.25, 6.2, 16.4, "glaze");
      shape.box(0.5, long, 17.7, 18.4, WALL, side * (W + 0.15), my);
    }

    // The choir: a ribbed drum under a pointed white dome.
    const Y = -52;
    shape.prism(ringOutline(8.7, 20, 0, Y), 0, 4.5, WALL, { roof: "granite" });
    shape.prism(ringOutline(6.1, 20, 0, Y), 4.5, 19, WALL);
    for (const i of steps(20)) { const a = 2 * Math.PI * (i + 0.5) / 20; column(6.05 * Math.cos(a), Y + 6.05 * Math.sin(a), 4.5, 19.8, 0.36); }
    for (const i of steps(20)) {
      const a = 2 * Math.PI * i / 20 + Math.PI; if (Math.sin(a) > 0.2) continue;
      const c = Math.cos(a), s = Math.sin(a), at = (u: number, z: number): Point3 => [6.14 * c - u * s, Y + 6.14 * s + u * c, z];
      shape.face([at(-0.4, 6.5), at(0.4, 6.5), at(0.4, 15.6), at(0, 16.8), at(-0.4, 15.6)], "glaze");
    }
    shape.lathe([[5.9, 19], [5.75, 21.5], [5.1, 24.4], [3.9, 27.2], [2.2, 29.8], [0.9, 31.3], [0.02, 32.4]], 20, "white", 0, Y);
  },
};

/** The statue of Leif Eriksson before the church. The plan does not hold it: its place on the axis is an estimate. */
const leif: Landmark = {
  name: "Leif Eriksson", at: [266, -403.5], heading: 328.2, clears: 1, height: 9,
  build(shape) {
    shape.box(8, 9, 0, 0.5, "granite");
    // The plinth narrows upwards like a ship's stem.
    shape.box(4.6, 5.6, 0.5, 2.2, "granite", 0, 0, { top: 0.72 }).box(3.3, 4, 2.2, 5.4, "granite", 0, 0, { top: 0.55 });
    shape.lathe([[0.75, 5.4], [0.7, 6.4], [0.55, 7.2], [0.62, 8], [0.2, 8.35]], 8, "copper").lathe([[0.12, 8.3], [0.26, 8.55], [0.24, 8.8], [0.05, 9]], 8, "copper");
    shape.beam([-0.55, 0.1, 7.9], [-0.85, 0.5, 6.6], 0.26, "copper").beam([0.55, 0, 7.9], [0.8, 0.45, 7], 0.26, "copper").beam([0.85, 0.5, 5.4], [0.85, 0.5, 7.7], 0.12, "copper");
  },
};

/* -------------------------------------------------------------------- Harpa */

/** A wall of interlocking six-sided panes in rows, each folded outwards to a point of its own. `corners`: lower left, lower right, upper right, upper left, seen from outside. */
function honeycomb(shape: Shape, corners: readonly Point3[], wide: number, tall: number, fold: number, seed: number): void {
  const [a, b, c, d] = corners, length = (p: Point3, q: Point3) => Math.hypot(...q.map((v, i) => v - p[i]));
  const across = Math.max(1, Math.round(length(a, b) / wide)) * 2, rows = Math.max(1, Math.round((length(a, d) + length(b, c)) / 2 / tall));
  const part = (i: 0 | 1 | 2, u: number, v: number) => mix(mix(a[i], b[i], u), mix(d[i], c[i], u), v), at = (u: number, v: number): Point3 => [part(0, u, v), part(1, u, v), part(2, u, v)];
  const e = b.map((v, i) => v - a[i]), f = d.map((v, i) => v - a[i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], size = Math.hypot(...n);
  // Corners are shared by neighbours, so that shifting them leaves no gaps.
  const corner = (row: number, k: number): Point3 => {
    const edge = row === 0 || row === rows, side = k === 0 || k === across, shift = (n: number) => chance(k + n * 57 + seed, row * 3 + n) - 0.5;
    return at((k + (side ? 0 : shift(1) * 0.5)) / across, edge ? row / rows : (row + ((k + row) % 2 ? 0.17 : -0.17) + shift(2) * 0.16) / rows);
  };
  for (const row of steps(rows)) for (let k = row % 2 - 1; k < across; k += 2) {
    // The lower edge dips in the middle of a pane, the upper one rises.
    const inside = [k, k + 1, k + 2].filter((j) => j >= 0 && j <= across), ring = [...inside.map((j) => corner(row, j)), ...[...inside].reverse().map((j) => corner(row + 1, j))];
    const middle = [0, 1, 2].map((i) => ring.reduce((sum, p) => sum + p[i], 0) / ring.length + n[i] / size * fold), lean = (chance(k + seed, row) - 0.5) * 0.9 * fold / 0.7, dye = chance(k * 7 + seed, row * 5 + 2);
    const tip: Point3 = [middle[0] + e[0] / length(a, b) * lean, middle[1] + e[1] / length(a, b) * lean, middle[2]];
    const surface: Surface = dye < 0.04 ? "lamp" : dye < 0.07 ? "copper" : dye < 0.45 ? "iron" : dye < 0.78 ? "slate" : "glaze";
    ring.forEach((p, i) => shape.face([p, ring[(i + 1) % ring.length], tip], surface));
  }
}

/** Two bodies of dark glass pushed against each other, wider at the top than at the foot. The south side is built of folded "quasi-bricks". */
const harpa: Landmark = {
  name: "Harpa", at: [10, 490], heading: 0, height: 43,
  clears: [[-52, 455], [70, 440], [70, 540], [-52, 540]],
  build(shape) {
    const body = (foot: readonly Spot[], head: readonly Spot[], low: number, top: (x: number, y: number) => number, fine: readonly number[], seed: number) => {
      const place = ([x, y]: Spot, z: number): Point3 => [x - 10, y - 490, z];
      foot.forEach((p, i) => {
        const j = (i + 1) % foot.length, small = fine.includes(i);
        honeycomb(shape, [place(p, low), place(foot[j], low), place(head[j], top(...head[j])), place(head[i], top(...head[i]))], small ? 3.1 : 5.2, small ? 2.5 : 3.2, small ? 0.75 : 0.28, seed + i * 13);
      });
      shape.face(head.map((p) => place(p, top(...p))), "steel").face(foot.map((p) => place(p, low)).reverse(), "iron");
    };
    // The great hall to the east, highest at its south-west corner; its upper storeys lean out over the forecourt.
    body([[15.5, 451], [57.5, 462], [50, 530.5], [15.5, 525.5]], [[15.5, 447], [63, 459.5], [51.5, 532], [15.5, 526.5]], 4, (x, y) => 43 - (x - 15.5) * 0.07 - (y - 447) * 0.03, [0], 3);
    // The lower wing over the entrance.
    body([[-31, 465], [15.5, 467.5], [15.5, 526.5], [4.5, 532], [-46.5, 509.5]], [[-35, 461.5], [15.5, 464.5], [15.5, 526.5], [4.5, 533.5], [-50.5, 509.5]], 4.2, (x, y) => 22.5 + (x - 15.5) * 0.055 - (y - 464.5) * 0.02, [0, 4], 71);
    // Set back below: clear glass, and the lit foyer behind it.
    const base = (outline: readonly Spot[], high: number) => shape.prism(outline.map(([x, y]): [number, number] => [x - 10, y - 490]), 0, high, "glaze", { roof: null });
    base([[17, 453], [56.5, 464], [49.5, 529.5], [17, 525]], 4);
    base([[-29.5, 466.5], [17, 469], [17, 526], [4.5, 530.5], [-44.5, 509]], 4.2);
    for (const i of steps(9)) shape.beam([-37 + i * 5, -23.6 + i * 0.27, 0], [-37 + i * 5, -23.6 + i * 0.27, 4.2], 0.35, "steel");
    // Plant above the stage, between both roofs.
    shape.box(9, 16, 19, 28, "granite", 1, 14, { roof: "slate" });
  },
};

/* ------------------------------------------------------------------- Perlan */

/** Six tanks of hot water in a ring, and a glass dome that rests on them. */
const perlan: Landmark = {
  name: "Perlan", at: [680.7, -1867.7], heading: 0, clears: 34, height: 27.3,
  build(shape) {
    const TANK = 11.8, OUT = 28, HIGH = 12.6, R = 18.5, SIDES = 36;
    for (const i of steps(6)) {
      const a = i * Math.PI / 3, x = OUT * Math.cos(a), y = OUT * Math.sin(a);
      shape.prism(ringOutline(TANK, 32, x, y), 0, HIGH, "white", { roof: "granite" });
      // Seams of the cladding.
      for (const z of [3.1, 6.2, 9.3, HIGH]) shape.prism(ringOutline(TANK + 0.07, 32, x, y), z - 0.09, z + (z === HIGH ? 0.25 : 0.09), "steel", { floor: true, roof: z === HIGH ? null : "steel" });
      // Glass between the tanks, for the winter garden.
      const b = a + Math.PI / 6, c = Math.cos(b), s = Math.sin(b), at = (d: number, u: number, z: number): Point3 => [d * c - u * s, d * s + u * c, z];
      shape.face([at(23.5, -6, 0), at(23.5, 6, 0), at(23.5, 6, HIGH - 1), at(23.5, -6, HIGH - 1)], "glaze");
      for (const u of [-2.4, 0, 2.4]) shape.beam(at(23.6, u, 0), at(23.6, u, HIGH - 1), 0.3, "steel");
    }
    // The deck, with a railing.
    shape.prism(ringOutline(26, SIDES), HIGH - 1, HIGH + 0.4, "granite", { floor: true });
    const rail = ringOutline(25.7, SIDES).map(([x, y]): Point3 => [x, y, HIGH + 1.5]);
    shape.cable([...rail, rail[0]], 0.12, "steel");
    for (const [x, y] of rail) shape.beam([x, y, HIGH + 0.4], [x, y, HIGH + 1.5], 0.1, "steel");
    // Panes between ribs; lamps shine through some of them.
    const FOOT = HIGH + 0.4, RISE = 13, RINGS = 8, ring = (k: number, grow = 0) => { const t = k / RINGS * Math.PI / 2 * 0.96; return ringOutline((R + grow) * Math.cos(t), SIDES).map(([x, y]): Point3 => [x, y, FOOT + (RISE + grow) * Math.sin(t)]); };
    for (const k of steps(RINGS)) {
      const low = ring(k), high = ring(k + 1);
      low.forEach((p, i) => { const j = (i + 1) % SIDES; shape.face([p, low[j], high[j], high[i]], chance(i, k) < 0.05 ? "lamp" : "glaze"); });
      if (k) { const line = ring(k, 0.05); shape.cable([...line, line[0]], 0.22, "steel"); }
    }
    for (let i = 0; i < SIDES; i += 2) shape.cable(steps(RINGS + 1).map((k) => ring(k, 0.05)[i]), i % 6 ? 0.26 : 0.6, "steel");
    shape.lathe([[2.6, FOOT + RISE - 0.5], [2.4, FOOT + RISE + 0.5], [0.9, FOOT + RISE + 1.3]], 16, "steel");
  },
};

/* -------------------------------------------------------------- Sun Voyager */

/** Sólfar: the bones of a ship in polished steel. That it looks to the north is known, its exact heading is an estimate. */
const sunVoyager: Landmark = {
  name: "Sun Voyager", at: [520, 180], heading: 20, clears: 1, height: 9,
  build(shape) {
    const S: Surface = "steel", bar = (points: readonly Point3[], from: number, to = from) => points.slice(1).forEach((p, i) => shape.beam(points[i], p, mix(from, to, i / (points.length - 1)), S, mix(from, to, (i + 1) / (points.length - 1))));
    shape.prism(ringOutline(8.8, 40), 0, 0.25, "slate");
    // The keel rises to both ends; the gunwales swing out from it.
    const keel: Point3[] = [[0, -5.2, 2.6], [0, -4, 1.7], [0, -2, 1.25], [0, 0, 1.15], [0, 2, 1.25], [0, 4, 1.7], [0, 5.2, 2.6]];
    bar(keel, 0.62);
    bar([[0, -5.2, 2.6], [0, -6, 3.8], [0, -7, 4.9]], 0.55, 0.4); bar([[0, 5.2, 2.6], [0, 5.9, 3.8], [0, 6.4, 5]], 0.55, 0.4);
    for (const side of both) bar([[0, -6.3, 4.1], [side * 0.9, -5, 3.2], [side * 1.7, -3, 2.45], [side * 2, 0, 2.15], [side * 1.7, 3, 2.45], [side * 0.8, 5, 3.4], [0, 6.2, 4.6]], 0.3);
    // The stern splits into three, the stem into antlers.
    for (const [x, z] of [[-0.6, 6], [0, 6.5], [0.6, 5.7]]) bar([[0, -7, 4.9], [x * 0.7, -8, (4.9 + z) / 2 + 0.2], [x, -9.1, z]], 0.32, 0.2);
    for (const [x, y, z] of [[-0.7, 7.2, 6.7], [0, 8, 6.9], [0.7, 8.7, 6.6]]) bar([[0, 6.4, 5], [x * 0.8, mix(6.4, y, 0.7), 5.9], [x, y, z]], 0.28, 0.16);
    // A mast at each end, notched like driftwood.
    bar([[0, -5, 2.9], [0, -5.2, 5], [0, -5.4, 8.8]], 0.44, 0.26); bar([[0, -5.2, 5.6], [0, -4.5, 6.2], [0, -4.4, 6.7]], 0.26, 0.2);
    bar([[0, 5.3, 2.9], [0, 5.7, 5], [0, 5.8, 9]], 0.4, 0.2); bar([[0, 5.7, 5.4], [0, 5.1, 5.9]], 0.22, 0.16);
    for (const i of steps(5)) {
      const y = -3.2 + i * 1.6;
      // The crew: a stem and three arms each.
      bar([[0, y, 1.2], [0, y, 3.4]], 0.4, 0.28);
      for (const x of both) bar([[0, y, 3.3], [x * 0.55, y, 3.6], [x * 0.78, y, 4.1], [x * 0.8, y, 4.75]], 0.24, 0.17);
      bar([[0, y, 3.3], [0, y, 4.8]], 0.2);
      // Ribs that arch down to the ground, like oars.
      for (const x of both) bar([[0, y, 1.5], [x * 1.4, y - 0.1, 1.75], [x * 2.6, y - 0.35, 1.35], [x * 3.5, y - 0.7, 0.3]], 0.36, 0.22);
    }
    for (const y of [-2.4, 2.4]) shape.box(0.6, 0.9, 0.2, 1.2, S, 0, y);
  },
};

export const reykjavik: readonly Landmark[] = [hallgrimskirkja, leif, harpa, perlan, sunVoyager];
