import type { Point3 } from "../cityMesh.ts";
import { boxOutline, facadeLook, ringOutline, Shape, type Landmark, type Surface } from "./shape.ts";

const both = [-1, 1] as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);

/* --------------------------------------------------------------- Opera House */

/** All the shells are cut from one sphere of this radius, metres. */
const SPHERE = 75;
interface Vault { foot: Point3; rear: readonly [y: number, z: number]; peak: readonly [y: number, z: number] }

/** A pair of shells leaning on each other: ribs fan out from the foot on either side to a ridge that rises from `rear` to `peak`, over the glass of its mouth. */
function vault(shape: Shape, { foot, rear, peak }: Vault): void {
  // The sphere through the foot, the rear and the peak of the right-hand shell, its middle within.
  const a = foot, b: Point3 = [0, ...rear], c: Point3 = [0, ...peak], ab = b.map((v, i) => v - a[i]), ac = c.map((v, i) => v - a[i]);
  const cross = (u: number[], v: number[]) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], dot = (u: readonly number[], v: readonly number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const n = cross(ab, ac), nn = dot(n, n), p = cross(n, ab), q = cross(ac, n), flat = a.map((v, i) => v + (dot(ac, ac) * p[i] + dot(ab, ab) * q[i]) / (2 * nn));
  const reach = Math.sqrt(Math.max(0, SPHERE ** 2 - a.reduce((s, v, i) => s + (v - flat[i]) ** 2, 0)) / nn), inward = n[0] * Math.sign(foot[0]) > 0 ? -1 : 1;
  const middle = flat.map((v, i) => v + inward * n[i] * reach);
  // The ridge runs in the plane between both shells.
  const angle = ([y, z]: readonly [number, number]) => Math.atan2(z - middle[2], y - middle[1]), radius = Math.sqrt(SPHERE ** 2 - middle[0] ** 2);
  const from = angle(rear); let to = angle(peak); if (to - from > Math.PI) to -= 2 * Math.PI; if (from - to > Math.PI) to += 2 * Math.PI;
  const RIBS = 10, CUTS = 9;
  const rib = (t: number): Point3[] => {
    const g = mix(from, to, t), top = [0, middle[1] + radius * Math.cos(g), middle[2] + radius * Math.sin(g)], u = a.map((v, i) => v - middle[i]), v = top.map((w, i) => w - middle[i]), turn = Math.acos(Math.min(1, dot(u, v) / SPHERE ** 2));
    return steps(CUTS + 1).map((i): Point3 => { const s = i / CUTS, k = Math.sin((1 - s) * turn) / Math.sin(turn), l = Math.sin(s * turn) / Math.sin(turn); return [middle[0] + k * u[0] + l * v[0], middle[1] + k * u[1] + l * v[1], middle[2] + k * u[2] + l * v[2]]; });
  };
  const ribs = steps(RIBS + 1).map((i) => rib(i / RIBS)), ahead = Math.sign(peak[0] - rear[0]);
  const outward = (points: Point3[]) => { const m = cross(points[1].map((v, i) => v - points[0][i]), points[2].map((v, i) => v - points[0][i])); return dot(m, points[0].map((v, i) => v - middle[i])) > 0 ? points : [...points].reverse(); };
  for (const side of both) {
    const turned = (points: Point3[]) => side > 0 ? points : points.map(([x, y, z]): Point3 => [-x, y, z]).reverse();
    for (let i = 0; i < RIBS; i++) for (let k = 0; k < CUTS; k++) {
      const [w, x, y, z] = [ribs[i][k], ribs[i + 1][k], ribs[i + 1][k + 1], ribs[i][k + 1]];
      for (const tile of k ? [[w, x, y], [w, y, z]] : [[w, y, z]]) { const out = turned(outward(tile)); shape.face(out, "white").face([...out].reverse(), "limestone"); }
    }
    // The thick edge round the mouth.
    shape.cable(turned(ribs[RIBS]), 1.1, "marble");
  }
  // Glass across the mouth, set back a little.
  const rim = ribs[RIBS].map(([x, y, z]): Point3 => [Math.abs(x) * 0.97, y - ahead * 2.2, z - 0.4]);
  for (let k = 0; k < CUTS; k++) {
    const [x, y, z] = rim[k], [x1, y1, z1] = rim[k + 1], pane: Point3[] = [[-x, y, z], [x, y, z], [x1, y1, z1], [-x1, y1, z1]];
    shape.sheet(ahead > 0 ? pane.reverse() : pane, "glaze");
    if (k && k < 7) shape.beam([-x, y + ahead * 0.2, z], [x, y + ahead * 0.2, z], 0.45, "iron");
  }
  for (const t of [-0.6, -0.3, 0, 0.3, 0.6]) shape.cable(rim.slice(0, 7).map(([x, y, z]): Point3 => [x * t, y + ahead * 0.2, z]), 0.4, "iron");
}

/** A hall along the y axis: one vault to the south over the foyer, three to the harbour, each lower than the last. */
function hall(size: number): Shape {
  const shape = new Shape(), at = (y: number, z: number) => [y * size, z * size] as const, foot = (x: number, y: number): Point3 => [x * size, y * size, 0];
  vault(shape, { foot: foot(19.5, -1), rear: at(16, 14), peak: at(-38, 34) });
  vault(shape, { foot: foot(24.5, 25), rear: at(-6, 11), peak: at(43, 57) });
  vault(shape, { foot: foot(26, 44), rear: at(20, 14), peak: at(65, 45) });
  vault(shape, { foot: foot(25, 64), rear: at(42, 13), peak: at(85, 31) });
  // Side shells close the gap between the two that stand back to back, and walls the rest.
  for (const side of both) {
    const tri: Point3[] = [[side * 19.5 * size, -1 * size, 0], [side * 24.5 * size, 25 * size, 0], [side * 5 * size, 7 * size, 19 * size]];
    shape.sheet(tri, "white");
  }
  return shape.box(33 * size, 82 * size, 0, 9 * size, "limestone", 0, 30 * size, { roof: "granite" });
}

const operaHouse: Landmark = {
  name: "Sydney Opera House", at: [385, 330], heading: 0, height: 67,
  clears: [[322, 246], [360, 246], [410, 280], [458, 330], [462, 395], [405, 422], [335, 420], [322, 300]],
  build(shape) {
    const PODIUM = 10, local = ([x, y]: readonly [number, number]): [number, number] => [x - 385, y - 330];
    const platform = ([[334, 292], [412, 288], [440, 330], [452, 372], [438, 392], [398, 414], [344, 412], [337, 360]] as const).map(local);
    const wider = (by: number) => { const mx = 10, my = 27; return platform.map(([x, y]): [number, number] => { const far = Math.hypot(x - mx, y - my); return [mx + (x - mx) * (1 + by / far), my + (y - my) * (1 + by / far)]; }); };
    shape.prism(platform, 0, PODIUM, "limestone", { roof: "granite" }).prism(wider(0.5), 4.6, 6.4, "iron", { floor: true }).prism(wider(0.8), PODIUM - 1.1, PODIUM, "limestone", { roof: null, floor: true });
    // The broad steps up from the forecourt.
    for (const i of steps(12)) shape.box(60, 34 - i * 2.7, i * PODIUM / 12, (i + 1) * PODIUM / 12, i % 2 ? "limestone" : "granite", 385 - 385 + 0.5, -38 - (34 - i * 2.7) / 2 + 0, { roof: "limestone" });
    shape.add(new Shape().box(27, 44, 0, PODIUM * 0.7, "limestone", 0, -5, { roof: "granite" }), 342 - 385, 279 - 330, 0, -13);
    shape.add(hall(1), 368 - 385, 321 - 330, PODIUM, -1.9).add(hall(0.8), 407 - 385, 319 - 330, PODIUM, -24.2);
    // The restaurant: two small vaults back to back.
    const small = new Shape();
    vault(small, { foot: [11, -3, 0], rear: [7, 7], peak: [-26, 15] });
    vault(small, { foot: [11, 6, 0], rear: [-4, 6], peak: [17, 13] });
    shape.add(small, 342 - 385, 280 - 330, PODIUM * 0.7, -13);
  },
};

/* ------------------------------------------------------------- Harbour Bridge */

/** In the scene its road lies at street level, as those of New York's bridges do: what shows is what stands above the deck. */
const harbourBridge: Landmark = {
  name: "Sydney Harbour Bridge", at: [-30, 856], heading: 27.5, height: 82,
  clears: [[-210, 610], [-165, 560], [-112, 590], [150, 1100], [105, 1150], [58, 1125]],
  build(shape) {
    const HALF = 251.5, PANELS = 28, PLANE = 15;
    const y = (i: number) => (i / PANELS * 2 - 1) * HALF, upper = (i: number) => 82 - 66 * (y(i) / HALF) ** 2, lower = (i: number) => 64 - 107 * (y(i) / HALF) ** 2;
    /** Only what is above the road. */
    const bar = (a: Point3, b: Point3, wide: number, surface: Surface) => {
      if (a[2] < 1 && b[2] < 1) return;
      const cut = (p: Point3, q: Point3): Point3 => { if (p[2] >= 1) return p; const t = (1 - p[2]) / (q[2] - p[2]); return [mix(p[0], q[0], t), mix(p[1], q[1], t), 1]; };
      shape.beam(cut(a, b), cut(b, a), wide, surface);
    };
    for (const x of [-PLANE, PLANE]) for (let i = 0; i <= PANELS; i++) {
      const top: Point3 = [x, y(i), upper(i)], low: Point3 = [x, y(i), lower(i)];
      bar(low, top, 1.1, "steel");
      if (low[2] > 3) bar([x, y(i), 1], low, 0.55, "steel");
      if (i === PANELS) continue;
      const next: Point3 = [x, y(i + 1), upper(i + 1)], under: Point3 = [x, y(i + 1), lower(i + 1)];
      bar(top, next, 2, "iron"); bar(low, under, 2.2, "iron");
      if (i < PANELS / 2) bar(top, under, 1, "steel"); else bar(low, next, 1, "steel");
    }
    for (let i = 0; i <= PANELS; i++) {
      for (const high of [upper, lower]) {
        if (high(i) < 9) continue;
        shape.beam([-PLANE, y(i), high(i)], [PLANE, y(i), high(i)], 0.9, "steel");
        if (i < PANELS && high(i + 1) >= 9) shape.beam([-PLANE, y(i), high(i)], [PLANE, y(i + 1), high(i + 1)], 0.5, "steel").beam([PLANE, y(i), high(i)], [-PLANE, y(i + 1), high(i + 1)], 0.5, "steel");
      }
    }
    // Both flags on the crown, the aircraft light between them.
    for (const x of [-PLANE, PLANE]) shape.beam([x, 0, 82], [x, 0, 83.4], 0.4, "white");
    // Parapets, and lamps along them.
    for (const x of [-24.4, 24.4]) {
      shape.box(0.9, 2 * 296, 0, 1.4, "steel", x, 0);
      for (let i = -9; i <= 9; i++) shape.beam([x, i * 29, 1.4], [x, i * 29, 8], 0.35, "steel").box(0.9, 0.9, 8, 8.7, "lamp", x, i * 29, { floor: true });
    }
    // Pylons of grey granite in pairs, tapering a little, with an open top storey.
    for (const end of both) for (const x of [-20.4, 20.4]) {
      const at = end * 282.6;
      shape.box(12, 27, 0, 6, "granite", x, at).box(10.4, 25, 6, 26, "granite", x, at, { top: 0.94 }).box(11, 25, 26, 27.4, "limestone", x, at, { floor: true });
      shape.box(9.2, 21.6, 27.4, 33.6, "granite", x, at, { top: 0.97 }).box(10, 22.4, 33.6, 34.8, "limestone", x, at, { floor: true }).box(7.6, 18, 34.8, 37, "granite", x, at, { top: 0.9 });
      for (const side of both) {
        for (const d of [-6.4, 0, 6.4]) shape.box(0.5, 2.6, 28.2, 32.4, "iron", x + side * 4.55, at + d);
        shape.box(0.5, 3.4, 8, 22, "iron", x + side * 5.05, at);
        shape.box(3, 0.5, 28.2, 32.4, "iron", x, at + side * 10.7);
      }
    }
  },
};

/* -------------------------------------------------------------------- towers */

/** A golden turret on a slender shaft, held by a net of cables. */
const sydneyTower: Landmark = {
  name: "Sydney Tower", at: [-190, -1164.5], heading: 0, height: 309,
  clears: [[-191.6, -1172], [-184, -1172], [-184, -1163.1], [-191.6, -1163.1]],
  build(shape) {
    shape.prism(ringOutline(3.4, 14), 0, 246, "limestone", { roof: null });
    // 56 cables cross in a waist, half leaning each way.
    const REST = 14, WAIST = 5.4, COUNT = 20;
    const net = (z: number) => z > 232 ? 9 : WAIST + (REST - WAIST) * ((232 - z) / 192) ** 2.2;
    for (const way of both) for (let i = 0; i < COUNT; i++) {
      const line = steps(9).map((k): Point3 => { const z = 40 + (234 - 40) * k / 8, a = 2 * Math.PI * i / COUNT + way * k / 8 * 1.5, r = k === 8 ? 8 : net(z); return [r * Math.cos(a), r * Math.sin(a), z]; });
      shape.cable(line, 0.32, "white");
    }
    shape.lathe([[4, 232], [9.5, 240], [13.6, 246]], 24, "gold");
    for (const [low, high, radius] of [[246, 250.4, 14.4], [251.2, 255.6, 15], [256.4, 260.8, 14.6], [261.6, 265.4, 13.2]]) shape.prism(ringOutline(radius, 24), low, high, "gold", { floor: true }).prism(ringOutline(radius - 0.7, 24), high, high + 0.8, "lamp", { roof: null });
    shape.lathe([[13.2, 266.2], [10, 269], [5.4, 271], [5.4, 277], [3.6, 278.5]], 20, "gold");
    shape.lathe([[1.5, 278], [1.1, 292], [0.5, 293], [0.12, 309]], 8, "white");
  },
};

/** Three petals of glass that wind upwards and narrow, over a lower wing that stays as mapped. */
const crown: Landmark = {
  name: "Crown Sydney", at: [-923, -229], heading: 0, clears: 9, height: 271,
  build(shape) {
    const LEVELS = 26, TOP = 262, COUNT = 27;
    const ring = (z: number, grow = 0): Point3[] => {
      const t = z / 271, size = 23.5 * (1 - 0.34 * t ** 1.5) + grow, turn = (20 + 62 * t) * Math.PI / 180;
      return steps(COUNT).map((i): Point3 => { const a = 2 * Math.PI * i / COUNT, r = size * (1 + 0.1 * Math.cos(3 * a) - 0.012 * Math.cos(6 * a)); return [r * Math.cos(a + turn), r * Math.sin(a + turn), z]; });
    };
    shape.look = facadeLook("bands", 1);
    for (const i of steps(LEVELS)) {
      const a = ring(TOP * i / LEVELS), b = ring(TOP * (i + 1) / LEVELS);
      shape.loft(a, b, "paleGlass");
      if (i % 3 === 0 && i) shape.loft(ring(TOP * i / LEVELS - 0.4, 0.4), ring(TOP * i / LEVELS + 0.4, 0.4), "white");
    }
    // Fine white ribs follow the turn.
    for (let i = 0; i < COUNT; i += 3) shape.cable(steps(14).map((k) => ring(1 + (TOP - 1) * k / 13, 0.25)[i]), 0.6, "white");
    const roof = ring(TOP), middle: Point3 = [0, 0, TOP];
    roof.forEach((p, i) => shape.face([middle, p, roof[(i + 1) % COUNT]], "slate"));
    // The screen round the top rises to one side.
    const rim = (i: number): Point3 => { const [x, y] = ring(TOP)[i % COUNT]; return [x, y, TOP + 5.5 + 3.5 * Math.cos(2 * Math.PI * i / COUNT)]; };
    for (const i of steps(COUNT)) for (const tri of [[roof[i], roof[(i + 1) % COUNT], rim(i + 1)], [roof[i], rim(i + 1), rim(i)]]) shape.sheet(tri, "glaze");
    shape.prism(boxOutline(16, 12), TOP, TOP + 4, "steel");
  },
};

export const sydney: readonly Landmark[] = [operaHouse, harbourBridge, sydneyTower, crown];
