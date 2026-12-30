import type { Point3 } from "../cityMesh.ts";
import { along, arched, oblong, plaque } from "./paris.ts";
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

/** Queen Victoria Building: a Romanesque market hall that fills its block, arcades on every storey, one great copper dome and twenty small ones. */
const queenVictoria: Landmark = {
  name: "Queen Victoria Building", at: [-399, -1305.5], heading: 357.5, height: 38,
  clears: [[-416, -1212], [-388, -1210], [-380, -1399], [-411, -1400]],
  build(shape) {
    const X = 14.6, Y = 93.2, HIGH = 13.4;
    shape.box(2 * X, 2 * Y, 0, HIGH, "limestone", 0, 0, { roof: "slate" });
    // One bay of the arcades: shop front under an awning, an arch two storeys high, three small lights above it.
    const bay = new Shape().add(plaque(oblong(3.6, 0.4, 3.4), 0.1, "iron", false)).add(plaque(arched(4, 4.6, 8.4, 8), 0.14, "marble", false)).add(plaque(arched(3.2, 4.9, 8.4, 8), 0.22, "iron", false));
    bay.box(0.3, 0.25, 4.9, 9.8, "marble", 0, 0.3).box(3.2, 0.25, 7, 7.3, "marble", 0, 0.3, { floor: true });
    for (const x of [-1.3, 0, 1.3]) bay.add(plaque(arched(0.8, 11.1, 12, 4), 0.14, "iron", false), x);
    const pier = new Shape().box(1.1, 1, 0, HIGH, "limestone", 0, 0.2).box(0.8, 0.8, HIGH, HIGH + 1.8, "limestone", 0, 0.1, { top: 0.4 });
    const corners = boxOutline(2 * X, 2 * Y);
    corners.forEach((a, i) => { const b = corners[(i + 1) % 4], count = i % 2 ? 34 : 5; along(shape, a, b, count, bay); along(shape, a, b, count, pier, true); });
    for (const [low, high, out, surface] of [[4, 4.4, 1, "marble"], [10.5, 10.9, 0.6, "marble"], [12.8, HIGH, 1.4, "marble"]] as const) shape.box(2 * X + out, 2 * Y + out, low, high, surface, 0, 0, { floor: true, roof: "slate" });
    shape.box(2 * X + 5.6, 2 * Y + 5.6, 3.6, 3.8, "iron", 0, 0, { floor: true });
    for (const s of both) shape.box(2 * X, 0.5, HIGH, HIGH + 1, "limestone", 0, s * (Y - 0.2)).box(0.5, 2 * Y, HIGH, HIGH + 1, "limestone", s * (X - 0.2), 0);
    // The glass vault over the galleries.
    const vaulted = (from: number, to: number) => { const arch = steps(7).map((i): readonly [number, number] => { const a = Math.PI * i / 6; return [5.4 * Math.cos(a), HIGH + 0.4 + 3.4 * Math.sin(a)]; }); for (let i = 0; i < 6; i++) { const [a, z] = arch[i], [b, w] = arch[i + 1]; shape.face([[a, from, z], [a, to, z], [b, to, w], [b, from, w]], "glaze"); } for (let y = from; y <= to + 0.1; y += (to - from) / 8) shape.cable(arch.map(([a, z]): Point3 => [a, y, z + 0.1]), 0.35, "copper"); };
    vaulted(11, 72); vaulted(-70, -11);
    // Blocks that stand forward at both ends and in the middle, with gables and a wheel window.
    for (const s of both) shape.box(2 * X + 1, 20.6, 0, HIGH + 2.6, "limestone", 0, s * (Y - 10), { roof: "slate" }).box(2 * X + 2, 21.6, HIGH + 2, HIGH + 2.7, "marble", 0, s * (Y - 10), { floor: true, roof: "slate" });
    shape.box(2 * X + 1.6, 26, 0, HIGH + 4, "limestone", 0, 0, { roof: "slate" }).box(2 * X + 2.6, 27, HIGH + 3.4, HIGH + 4.1, "marble", 0, 0, { floor: true, roof: "slate" });
    const show = (x: number, y: number, turn: number, wide: number) => shape.add(new Shape().add(plaque(arched(wide + 1.6, 4.6, 9, 12), 0.2, "marble", false)).add(plaque(arched(wide, 4.8, 9, 12), 0.3, "iron", false)).add(plaque(ringOutline(wide * 0.3, 12, 0, 9.6), 0.42, "gold", false)).add(plaque(oblong(wide * 0.6, 0.3, 3.6), 0.2, "iron", false)), x, y, 0, turn);
    for (const s of both) { show(s * (X + 0.8), 0, s > 0 ? -90 : 90, 7.4); for (const y of [-9.4, 9.4]) show(s * (X + 0.8), y, s > 0 ? -90 : 90, 3.4); show(0, s * (Y + 0.3), s > 0 ? 0 : 180, 6.4); for (const y of [-Y + 5.4, -Y + 15, Y - 15, Y - 5.4]) show(s * (X + 0.5), y, s > 0 ? -90 : 90, 4.4); }
    /** A copper dome on a pierced drum. */
    const cupola = (x: number, y: number, radius: number, low: number, spring: number, tip: number) => {
      shape.prism(ringOutline(radius, 8, x, y, 22.5), low, spring, "limestone", { roof: null }).prism(ringOutline(radius + 0.35, 8, x, y, 22.5), spring - 0.3, spring + 0.1, "marble", { floor: true });
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = radius * 0.924; shape.add(plaque(arched(radius * 0.42, low + (spring - low) * 0.35, spring - radius * 0.21 - 0.5, 4), 0.08, "iron", false), x - r * Math.sin(a), y + r * Math.cos(a), 0, i * 45); }
      const rise = (tip - spring) * 0.66;
      shape.lathe([...steps(4).map((i) => { const a = i / 4 * Math.PI / 2; return [radius * Math.cos(a), spring + rise * Math.sin(a)] as const; }), [radius * 0.24, spring + rise], [radius * 0.24, spring + rise * 1.16], [0.08, tip]], 10, "copper", x, y);
    };
    for (const x of [-10.9, 10.9]) {
      for (const y of [-89.6, -78.8, 80, 89.4]) cupola(x, y, 3, HIGH + 2.6, HIGH + 4.6, 23);
      for (const y of [-9.8, 9.8]) cupola(x, y, 3, HIGH + 4, HIGH + 5.8, 24);
      for (const y of [-49, -38.8, 39.6, 49.4]) cupola(x, y, 2.6, HIGH, HIGH + 2, 19.6);
    }
    // The great dome: a drum with windows, ribbed copper, a glazed lantern and its cupola.
    shape.lathe([[10.9, HIGH + 4], [10.9, 19.2]], 24, "limestone").lathe([[10.2, 19.2], [10.2, 22], [10.9, 22.1], [10.9, 22.7], [10.3, 22.8]], 24, "marble");
    for (const i of steps(24)) { const a = 2 * Math.PI * (i + 0.5) / 24, r = 10.2 * Math.cos(Math.PI / 24); shape.add(plaque(arched(1.4, 19.5, 21, 4), 0.1, "iron", false), -r * Math.sin(a), r * Math.cos(a), 0, a * 180 / Math.PI); }
    const curve = steps(9).map((i): readonly [number, number] => { const a = i / 8 * 1.36; return [10.3 * Math.cos(a), 22.8 + 8.4 * Math.sin(a) / Math.sin(1.36)]; });
    shape.lathe(curve, 24, "copper");
    for (const i of steps(8)) { const a = Math.PI * i / 4; shape.cable(curve.map(([r, z]): Point3 => [(r + 0.12) * Math.cos(a), (r + 0.12) * Math.sin(a), z]), 0.42, "copper"); }
    shape.lathe([[2.8, 31], [2.8, 31.6], [2, 31.6], [2, 33.8], [2.6, 33.9], [2.6, 34.3], [2, 35], [1.2, 35.9], [0.4, 36.4], [0.1, 38]], 12, "copper");
    for (const i of steps(8)) { const a = i * Math.PI / 4; shape.add(plaque(oblong(0.8, 31.9, 33.6), 0.1, "lamp", false), -1.95 * Math.sin(a), 1.95 * Math.cos(a), 0, i * 45); }
  },
};

/** The way into Luna Park: a laughing face as wide as the street, between two towers that take after the Chrysler Building. */
const lunaPark: Landmark = {
  name: "Luna Park entrance", at: [-36.9, 1213.4], heading: 174, clears: 11, height: 36,
  build(shape) {
    /** A shallow bulge on an upright oval, its middle at (x, z), `deep` proud of y; `from` to `to` in degrees, counter-clockwise from the right as seen. */
    const bulge = (x: number, z: number, wide: number, high: number, y: number, deep: number, surface: Surface, from = 0, to = 360, sides = 18, rings = 4) => {
      const spot = (i: number, k: number): Point3 => { const a = (from + (to - from) * i / sides) * Math.PI / 180, t = k / rings * Math.PI / 2; return [-(x + wide * Math.cos(a) * Math.cos(t)), y + deep * Math.sin(t), z + high * Math.sin(a) * Math.cos(t)]; };
      for (let i = 0; i < sides; i++) for (let k = 0; k < rings; k++) { shape.face([spot(i, k), spot(i + 1, k), spot(i + 1, k + 1)], surface); if (k + 1 < rings) shape.face([spot(i, k), spot(i + 1, k + 1), spot(i, k + 1)], surface); }
    };
    const figure = (points: readonly (readonly [number, number])[], x: number, y: number, deep: number, surface: Surface) => shape.add(plaque(points, deep, surface), -x, y);
    // The wall behind, and rays of light round the head.
    shape.box(10.4, 1.2, 5.6, 9, "limestone", 0, -0.6, { floor: true });
    for (const i of steps(13)) { const a = Math.PI * i / 12, c = Math.cos(a), s = Math.sin(a), wide = 0.62; figure([[4.2 * c + wide * s, 8.4 + 4.4 * s - wide * c], [Math.max(-5.4, Math.min(5.4, 6.2 * c)), 8.4 + 7.4 * s], [4.2 * c - wide * s, 8.4 + 4.4 * s + wide * c]], 0, -0.4, 0.5, i % 2 ? "gold" : "orange"); }
    // The head: brow and crown above, cheeks beside the open mouth.
    bulge(0, 7.6, 5, 5.6, 0, 2.6, "marble", 0, 180, 20, 5);
    for (const side of both) {
      bulge(side * 3.9, 5.4, 1.9, 3.4, -0.2, 1.9, "marble"); bulge(side * 3.3, 6.6, 1.35, 1.25, 1.1, 1, "orange", 0, 360, 12, 3);
      bulge(side * 1.8, 9.3, 1.15, 1.35, 1.7, 0.75, "white", 0, 360, 12, 3); bulge(side * 1.7, 9.1, 0.6, 0.75, 2.2, 0.5, "slate", 0, 360, 10, 2); bulge(side * 1.65, 9.05, 0.28, 0.36, 2.6, 0.25, "iron", 0, 360, 8, 2);
      shape.cable(steps(5).map((i): Point3 => { const a = (30 + i * 30) * Math.PI / 180; return [-(side * 1.8 + 1.5 * Math.cos(a)), 2.3, 10.2 + 1.1 * Math.sin(a)]; }), 0.36, "iron");
      for (const k of [0, 1, 2]) shape.beam([-side * 3.1, 2, 9.4 + k * 0.4], [-side * (3.7), 1.5, 9.7 + k * 0.6], 0.14, "iron");
    }
    bulge(0, 7.6, 0.75, 0.8, 2.1, 1.2, "limestone", 0, 360, 10, 3);
    // Lips round the doorway, and a row of teeth.
    const lip = steps(13).map((i): Point3 => { const a = Math.PI * i / 12; return [3.7 * Math.cos(a), 1.7, 3 + 3.5 * Math.sin(a)]; });
    shape.cable([[3.4, 1.7, 0.2], ...lip, [-3.4, 1.7, 0.2]], 0.75, "orange");
    for (const i of steps(8)) { const x = -2.6 + i * 5.2 / 7, high = 3 + 3.3 * Math.sqrt(1 - (x / 3.7) ** 2); shape.box(0.66, 0.4, high - 1.15, high, "white", x, 1.5, { floor: true }); }
    // The towers: scalloped crowns of light in steps, each with a needle.
    for (const side of both) {
      const x = side * 7.1;
      shape.box(4.2, 4.2, 0, 1, "granite", x, 0).box(3.7, 3.7, 1, 15, "marble", x, 0).box(4.1, 4.1, 15, 15.6, "gold", x, 0, { floor: true }).box(3.1, 3.1, 15.6, 20.6, "marble", x, 0).box(3.5, 3.5, 20.6, 21.1, "gold", x, 0, { floor: true });
      for (const turn of [0, 90, 180, 270]) {
        const a = turn * Math.PI / 180, put = (piece: Shape, out: number) => shape.add(piece, x - out * Math.sin(a), out * Math.cos(a), 0, turn);
        const lights = new Shape().add(plaque(oblong(0.5, 2, 14), 0.12, "gold", false), -1.1).add(plaque(oblong(0.5, 2, 14), 0.12, "gold", false), 1.1).add(plaque(oblong(0.8, 2, 14.4), 0.16, "slate", false)); put(lights, 1.85);
        put(new Shape().add(plaque(arched(1.4, 16.2, 19.4, 6), 0.12, "orange", false)), 1.55);
        for (const [k, half] of [1.5, 1.2, 0.9, 0.6].entries()) put(new Shape().add(plaque(arched(2 * half, 21.1 + k * 1.7, 21.5 + k * 1.75, 8), 0.12, "steel")).add(plaque(arched(1.3 * half, 21.3 + k * 1.7, 21.5 + k * 1.75, 8), 0.18, "lamp", false)), half - 0.05);
      }
      [1.5, 1.2, 0.9, 0.6].forEach((half, k) => shape.box(2 * half - 0.1, 2 * half - 0.1, 21.1 + k * 1.7, 22.8 + k * 1.7, "steel", x, 0));
      shape.lathe([[0.55, 27.6], [0.4, 29], [0.16, 32], [0.05, 36]], 8, "steel", x, 0);
    }
  },
};

export const sydney: readonly Landmark[] = [operaHouse, harbourBridge, sydneyTower, crown, queenVictoria, lunaPark];
