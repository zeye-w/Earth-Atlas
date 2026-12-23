import type { Point3 } from "../cityMesh.ts";
import { boxOutline, facadeLook, ringOutline, Shape, type Landmark, type Surface } from "./shape.ts";

/** Corners given in a landmark's own axes, as metres east and north of the city's centre. */
const mapped = ([x, y]: readonly [number, number], heading: number, corners: readonly (readonly [number, number])[]): [number, number][] => {
  const c = Math.cos(heading * Math.PI / 180), s = Math.sin(heading * Math.PI / 180);
  return corners.map(([a, b]) => [x + a * c + b * s, y - a * s + b * c]);
};
/** A box between two corners. */
const block = (shape: Shape, [x0, x1, y0, y1]: readonly [number, number, number, number], low: number, high: number, surface: Surface, roof: Surface = "granite") =>
  shape.box(x1 - x0, y1 - y0, low, high, surface, (x0 + x1) / 2, (y0 + y1) / 2, { roof });

/** Half the tower's width at a height, outside its posts. */
const TOWER: readonly (readonly [number, number])[] = [[0, 43], [12, 37.4], [24, 32.4], [36, 28], [47.6, 24], [58, 20.6], [67, 18], [76, 16.2], [86, 14.6], [95.2, 13.3], [105, 12.1], [115, 11.1], [125, 10.3], [134, 9.7], [143, 9.2], [157, 8.4], [168, 7.7], [179, 7.0], [190.3, 6.3], [202, 5.6], [214, 5.0], [226, 4.4], [237.9, 3.8], [246, 3.5]];
const wide = (z: number): number => { const k = Math.max(1, TOWER.findIndex(([h]) => h >= z)), [a, p] = TOWER[k - 1], [b, q] = TOWER[k]; return p + (q - p) * (z - a) / (b - a); };
/** Orange and white by turns, in seven equal parts, as air traffic rules ask. */
const paint = (z: number): Surface => Math.floor(z / (333 / 7)) % 2 ? "white" : "orange";

const tokyoTower: Landmark = {
  name: "Tokyo Tower", at: [-1960.3, -2508.6], heading: 33, clears: 63, height: 333,
  build(shape) {
    const square = (x: number, y: number, half: number, z: number): Point3[] => [[x - half, y - half, z], [x + half, y - half, z], [x + half, y + half, z], [x - half, y + half, z]];
    const lattice = (stack: Point3[][], post: number, brace: number, core: number) => {
      for (let k = 0; k + 1 < stack.length; k++) {
        const low = stack[k], high = stack[k + 1], color = paint((low[0][2] + high[0][2]) / 2);
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          shape.beam(low[i], high[i], post, color).beam(low[i], high[j], brace, color).beam(low[j], high[i], brace, color).beam(high[i], high[j], brace, color);
        }
        if (core) {
          const inner = (points: Point3[]): Point3[] => { const x = (points[0][0] + points[2][0]) / 2, y = (points[0][1] + points[2][1]) / 2; return points.map((p) => [x + (p[0] - x) * core, y + (p[1] - y) * core, p[2]]); };
          shape.loft(inner(low), inner(high), color);
        }
      }
    };
    // Four legs that curve inwards, on concrete feet.
    const LEGS = [1, 12, 24, 36, 47.6, 58, 67], legHalf = (z: number) => 5.6 - 1.7 * z / 67;
    for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      lattice(LEGS.map((z) => { const half = legHalf(z), at = wide(z) - half; return square(sx * at, sy * at, half, z); }), 1.5, 0.8, 0);
      shape.box(14, 14, 0, 2.4, "granite", sx * 37.4, sy * 37.4);
    }
    // Girders between the legs, and the arches under them.
    const turned = ([x, y, z]: Point3, side: number): Point3 => side === 0 ? [x, y, z] : side === 1 ? [-y, x, z] : side === 2 ? [-x, -y, z] : [y, -x, z];
    for (let side = 0; side < 4; side++) {
      const bar = (a: Point3, b: Point3, width: number) => shape.beam(turned(a, side), turned(b, side), width, paint((a[2] + b[2]) / 2));
      const LEVELS = [36, 41.5, 47.6, 58, 67];
      for (const z of LEVELS) { const w = wide(z); bar([-w, -w, z], [w, -w, z], 1.2); }
      for (let k = 0; k + 1 < LEVELS.length; k++) {
        const [low, high] = [LEVELS[k], LEVELS[k + 1]], wl = wide(low), wh = wide(high), il = wl - 2 * legHalf(low), ih = wh - 2 * legHalf(high), COUNT = k < 2 ? 4 : 2;
        for (let i = 0; i < COUNT; i++) {
          const a = (t: number): Point3 => [il * (2 * t / COUNT - 1), -wl, low], b = (t: number): Point3 => [ih * (2 * t / COUNT - 1), -wh, high];
          bar(a(i), b(i + 1), 0.6); bar(a(i + 1), b(i), 0.6);
        }
      }
      const arch = (i: number): Point3 => { const t = Math.PI * i / 10, z = 21 + 14.6 * Math.sin(t); return [(wide(21) - 10.4) * Math.cos(t), -wide(z) + 0.4, z]; };
      for (let i = 0; i < 10; i++) bar(arch(i), arch(i + 1), 1);
    }
    // One lattice from where the legs meet; lifts and stairs run up its middle.
    lattice([67, 76, 86, 95.2, 105, 115, 125, 134, 143].map((z) => square(0, 0, wide(z), z)), 1.3, 0.7, 0);
    lattice([157, 168, 179, 190.3, 202, 214, 226, 237.9, 246].map((z) => square(0, 0, wide(z), z)), 1.0, 0.55, 0);
    for (const [low, high] of [[16, 47.6], [47.6, 95.2], [95.2, 143], [157, 190.3], [190.3, 237.9], [237.9, 246]]) shape.box(low < 150 ? 7.4 : 3.6, low < 150 ? 6 : 3.4, low, high, paint((low + high) / 2), 0, 0, { roof: null });
    // The Main Deck, two storeys of windows with strips of light, on a flared underside.
    const deck = (half: number, cut: number, z: number): Point3[] => [[-half + cut, -half, z], [half - cut, -half, z], [half, -half + cut, z], [half, half - cut, z], [half - cut, half, z], [-half + cut, half, z], [-half, half - cut, z], [-half, -half + cut, z]];
    const rise = (steps: readonly (readonly [number, number, number, Surface])[], cap: Surface) => {
      for (let k = 0; k + 1 < steps.length; k++) shape.loft(deck(steps[k][0], steps[k][1], steps[k][2]), deck(steps[k + 1][0], steps[k + 1][1], steps[k + 1][2]), steps[k][3]);
      const [half, cut, z] = steps[steps.length - 1]; shape.face(deck(half, cut, z), cap);
      const [h0, c0, z0] = steps[0]; shape.face(deck(h0, c0, z0).reverse(), "white");
    };
    rise([[9.6, 2.5, 141, "white"], [13.6, 3.6, 144.4, "white"], [13.6, 3.6, 145.4, "lamp"], [13.6, 3.6, 146, "glaze"], [13.6, 3.6, 149, "white"], [14, 3.7, 149.2, "white"], [14, 3.7, 150.4, "lamp"], [14, 3.7, 151, "glaze"], [14, 3.7, 154, "white"], [14.4, 3.8, 154.2, "white"], [14.4, 3.8, 155.4, "white"], [13.4, 3.5, 155.6, "white"]], "steel");
    for (const [z0, z1, h] of [[146, 149, 13.6], [151, 154, 14]]) for (let k = -3; k <= 3; k++) for (const s of [1, -1]) shape.box(0.4, 0.4, z0, z1, "white", k * 3.2, s * (h + 0.1), { roof: null }).box(0.4, 0.4, z0, z1, "white", s * (h + 0.1), k * 3.2, { roof: null });
    shape.box(15, 15, 155.6, 158.6, "white", 0, 0, { roof: "steel" });
    // The Top Deck.
    const ring = (steps: readonly (readonly [number, number, Surface])[]) => { for (let k = 0; k + 1 < steps.length; k++) shape.lathe([[steps[k][0], steps[k][1]], [steps[k + 1][0], steps[k + 1][1]]], 12, steps[k][2], 0, 0, 15); };
    ring([[0.1, 244.4, "white"], [3.8, 244.5, "white"], [5.8, 247, "white"], [5.8, 248, "lamp"], [5.8, 248.6, "glaze"], [5.8, 251.6, "white"], [6.2, 251.8, "white"], [6.2, 252.8, "white"], [4.6, 254.4, "white"], [3, 255, "white"]]);
    // The aerial: a slim lattice, then masts one inside the other.
    lattice([255, 262.5, 270, 277.5, 285.4].map((z) => square(0, 0, 2.2 - 0.9 * (z - 255) / 30, z)), 0.6, 0.35, 0.5);
    shape.box(4, 4, 285.4, 286.4, "steel", 0, 0, { floor: true });
    shape.lathe([[1.3, 286.4], [1.2, 300]], 8, "orange").lathe([[1.5, 300], [1.5, 301]], 8, "steel").lathe([[0.95, 301], [0.9, 315]], 8, "orange").lathe([[1.2, 315], [1.2, 316]], 8, "steel").lathe([[0.6, 316], [0.45, 331]], 8, "orange").lathe([[0.5, 331], [0.5, 332.4], [0.1, 333]], 8, "lamp");
    for (let z = 289; z < 314; z += 3.6) if (Math.abs(z - 300) > 1.5) shape.box(3.2, 0.4, z, z + 0.5, "steel", 0, 0, { floor: true }).box(0.4, 3.2, z, z + 0.5, "steel", 0, 0, { floor: true });
    // FootTown, the building between the legs.
    shape.look = facadeLook("bands");
    block(shape, [-38, 38, -23.4, 22.6], 0, 17, "paleGlass", "steel"); block(shape, [17, 37.4, -30, -23.4], 0, 14, "paleGlass", "steel");
    block(shape, [-38.4, 38.4, -23.8, 23], 17, 18.2, "white", "steel"); block(shape, [-20, 20, -12, 12], 18.2, 21, "white", "steel");
    shape.box(16, 5, 4.6, 5.4, "white", 0, 25.4, { floor: true });
  },
};

/** Red brick with white bands of stone, slate above: a stretch of the station along x, its street front to +y. */
function stationRange(long: number, deep: number, bays: number, dormers: number): Shape {
  const shape = new Shape(), y = deep / 2, front = (x: number, w: number, d: number, z0: number, z1: number, surface: Surface) => shape.box(w, d, z0, z1, surface, x, y + d / 2, { floor: true });
  shape.look = facadeLook("grid");
  shape.box(long, deep, 0, 4.6, "brick", 0, 0, { roof: null }).box(long, deep, 4.6, 16.4, "brickWindows", 0, 0, { roof: null });
  shape.box(long + 0.5, deep + 0.7, 0, 1, "granite").box(long + 0.5, deep + 0.6, 4.6, 5.3, "marble", 0, 0, { floor: true }).box(long + 0.4, deep + 0.5, 10.4, 10.9, "marble", 0, 0, { floor: true });
  shape.box(long + 0.8, deep + 1.4, 15.6, 16.6, "marble", 0, 0, { floor: true });
  // The slate roof, steep to the eaves, with a flat ridge.
  const a = boxOutline(long, deep + 0.6).map(([px, py]): Point3 => [px, py, 16.6]), b = boxOutline(long, deep * 0.36).map(([px, py]): Point3 => [px, py, 21.8]);
  shape.loft(a, b, "slate").face(b, "slate");
  shape.box(long, 0.5, 21.8, 22.4, "copper", 0, deep * 0.18).box(long, 0.5, 21.8, 22.4, "copper", 0, -deep * 0.18);
  const step = long / bays;
  for (let k = 0; k < bays; k++) {
    const x = -long / 2 + step * (k + 0.5);
    // Ground floor windows under white lintels.
    front(x, 2.3, 0.2, 1.5, 3.9, "iron"); front(x, 2.9, 0.35, 3.9, 4.4, "marble");
  }
  for (let k = 0; k <= bays; k += 2) front(Math.min(long / 2 - 0.5, Math.max(-long / 2 + 0.5, -long / 2 + step * k)), 0.9, 0.35, 5.3, 15.6, "marble");
  for (let k = 0; k < dormers; k++) {
    const x = -long / 2 + long * (k + 0.5) / dormers;
    shape.box(2.2, 3.4, 16.6, 19.4, "marble", x, y - 1.5, { roof: null }).gable(2.8, 4, 19.4, 20.8, "copper", "y", x, y - 1.6, "marble").box(1.2, 0.2, 17.2, 19, "iron", x, y + 0.3, { roof: null });
  }
  return shape;
}

/** One of the two halls: eight-sided, under a slate dome with a lantern. */
function stationHall(): Shape {
  const shape = new Shape(), eight = (r: number, x = 0, y = 0) => ringOutline(r, 8, x, y, 22.5);
  shape.look = facadeLook("grid");
  shape.prism(eight(19.4), 0, 4.6, "brick", { roof: null }).prism(eight(19.4), 4.6, 18, "brickWindows", { roof: null });
  shape.prism(eight(19.8), 0, 1, "granite").prism(eight(19.75), 4.6, 5.3, "marble", { floor: true }).prism(eight(19.7), 10.4, 10.9, "marble", { floor: true }).prism(eight(20.3), 17.2, 18.4, "marble", { floor: true });
  for (const [x, y] of eight(19.2)) shape.box(1.7, 1.7, 1, 17.2, "marble", x, y, { roof: null });
  // Doors to the square, three to a side, under a fan window.
  for (const side of [0, 1, 7]) {
    const part = new Shape(), at = 19.4 * Math.cos(Math.PI / 8);
    for (const x of [-4.4, 0, 4.4]) part.box(3.4, 0.4, 0, 4, "iron", x, at + 0.3);
    part.box(8, 0.3, 5.8, 9.6, "iron", 0, at + 0.2).prism([[-4.6, at], [4.6, at], [4.6, at + 0.5], [-4.6, at + 0.5]], 9.6, 10.3, "marble", { floor: true });
    for (const x of [-4.6, -1.4, 1.4, 4.6]) part.box(0.5, 0.5, 5.4, 9.6, "marble", x, at + 0.3);
    shape.add(part, 0, 0, 0, side * 45);
  }
  // The roof: a steep skirt with gabled dormers, a drum with round windows, the dome.
  shape.lathe([[20, 18.4], [17.2, 21.6], [14.6, 24.6], [12, 26]], 8, "slate", 0, 0, 22.5);
  shape.prism(eight(11.6), 26, 28.6, "marble", { roof: null }).prism(eight(12.2), 28.6, 29.3, "copper", { floor: true });
  shape.lathe([[11.4, 29.3], [10.9, 31.2], [9.5, 33.1], [7.4, 34.7], [4.6, 35.8], [2.2, 36.3]], 16, "slate");
  for (let side = 0; side < 8; side++) {
    const part = new Shape(), apothem = Math.cos(Math.PI / 8);
    part.box(5.4, 3.4, 18.4, 22.2, "brick", 0, 19 * apothem - 1.4, { roof: null }).gable(6.4, 5, 22.2, 24.8, "slate", "y", 0, 19 * apothem - 1.9, "marble").box(2.4, 0.3, 19.2, 21.6, "iron", 0, 19 * apothem + 0.45);
    // Round windows in the drum, and dormers on the dome.
    part.box(2, 0.3, 26.5, 28.2, "iron", 0, 11.6 * apothem + 0.15).box(1.5, 1.8, 30.4, 32, "marble", 0, 9.8, { roof: null }).gable(1.9, 2.2, 32, 33, "copper", "y", 0, 9.7, "marble");
    shape.add(part, 0, 0, 0, side * 45);
  }
  shape.prism(ringOutline(1.7, 8), 36.2, 38.4, "marble", { roof: null }).lathe([[2.2, 38.4], [1.7, 39.4], [0.6, 40.4], [0.3, 41], [0.12, 44]], 8, "copper");
  // Turrets either side of the front.
  for (const x of [-8.6, 8.6]) shape.prism(eight(1.9, x, 17.6), 0, 21, "brick", { roof: null }).prism(eight(2.2, x, 17.6), 21, 21.8, "marble", { floor: true }).lathe([[2, 21.8], [1.7, 23.4], [0.8, 24.8], [0.2, 27]], 8, "copper", x, 17.6, 22.5);
  return shape;
}

const tokyoStation: Landmark = {
  name: "Tokyo Station, Marunouchi building", at: [-94, 19.5], heading: -73, height: 44,
  clears: mapped([-94, 19.5], -73, [[-175, -30], [-110, -21], [136, -14], [136, 11], [10, 11], [6, 17], [-6, 17], [-10, 11], [-120, 14], [-175, 14]]),
  build(shape) {
    // The long front between the halls, the centre stepping forward; both ends.
    for (const s of [1, -1]) {
      shape.add(stationRange(27, 20, 6, 4), s * 67.5, 0); shape.add(stationRange(40, 20, 9, 5), s * 34, 0);
      shape.add(stationHall(), s * 98.5, 0);
      shape.add(stationRange(9, 25, 2, 1), s * 49.5, 0.6);
    }
    shape.add(stationRange(19, 20, 4, 2), 125.5, 0);
    shape.add(stationRange(14, 20, 3, 2), -122.5, 0); shape.add(stationRange(48, 20.6, 11, 6), -143.8, -13.3, 0, 43);
    // The middle with the entrance kept for the Imperial household: a high gabled block between turrets.
    shape.look = facadeLook("grid");
    shape.box(28, 24, 0, 5, "brick", 0, 0.8, { roof: null }).box(28, 24, 5, 18.4, "brickWindows", 0, 0.8, { roof: null });
    for (const [z0, z1, out] of [[0, 1, 0.6], [4.8, 5.5, 0.6], [10.4, 10.9, 0.5], [17.4, 18.6, 1.4]]) shape.box(28 + out, 24 + out, z0, z1, "marble", 0, 0.8, { floor: true });
    shape.box(28, 24.4, 18.6, 25, "slate", 0, 0.8, { top: 0.55 }).box(15.6, 13.6, 25, 25.7, "copper", 0, 0.8);
    shape.box(11, 1.2, 0, 19.5, "brick", 0, 13.3).gable(12, 6, 19.5, 24.4, "slate", "y", 0, 11, "marble").box(6.4, 0.4, 8, 16.4, "iron", 0, 14.05).box(7.8, 0.6, 16.4, 17.2, "marble", 0, 14.1, { floor: true });
    for (const x of [-3.5, -1.2, 1.2, 3.5]) shape.box(0.6, 0.6, 7.2, 16.4, "marble", x, 14.2);
    for (const x of [-12.4, 12.4]) shape.prism(ringOutline(2.2, 8, x, 12.8, 22.5), 0, 23, "brick", { roof: null }).prism(ringOutline(2.6, 8, x, 12.8, 22.5), 23, 23.9, "marble", { floor: true }).lathe([[2.4, 23.9], [2, 25.6], [0.9, 27.2], [0.2, 30]], 8, "copper", x, 12.8, 22.5);
    shape.box(8, 6.4, 5, 6.4, "marble", 0, 17, { floor: true }).columns([-3.3, 19.4], [3.3, 19.4], 4, 0, 5, 0.45, "marble").box(3, 0.4, 0, 4.4, "iron", 0, 14.1);
  },
};

const dietBuilding: Landmark = {
  name: "National Diet Building", at: [-1994.3, -584.4], heading: 77, height: 65.4,
  clears: mapped([-1994.3, -584.4], 77, [[-104, -64], [12, -64], [104, -60], [104, 12], [90, 12], [90, 19.5], [62, 19.5], [62, 13], [20, 13], [20, 35], [-20, 35], [-20, 13], [-62, 13], [-62, 19.5], [-90, 19.5], [-90, 12], [-104, 12]]),
  build(shape) {
    shape.look = facadeLook("grid", 3);
    /** A granite body: battered foot, windows above, a cornice and a parapet. */
    const body = (plan: readonly [number, number, number, number], top: number, foot = 5) => {
      const [x0, x1, y0, y1] = plan, w = x1 - x0, d = y1 - y0, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
      shape.box(w + 0.8, d + 0.8, 0, 1.2, "granite", x, y).box(w, d, 0, foot, "granite", x, y, { roof: null }).box(w, d, foot, top - 3, "stoneWindows", x, y, { roof: null });
      shape.box(w + 0.5, d + 0.5, foot - 0.2, foot + 0.5, "limestone", x, y, { floor: true }).box(w + 1.4, d + 1.4, top - 3, top - 2, "limestone", x, y, { floor: true }).box(w, d, top - 2, top, "granite", x, y);
    };
    // Front, back, ends and the spine, around courts.
    for (const s of [1, -1]) {
      const pair = (x0: number, x1: number, y0: number, y1: number): [number, number, number, number] => s > 0 ? [x0, x1, y0, y1] : [-x1, -x0, y0, y1];
      body(pair(22, 64, -7, 11), 21); body(pair(64, 87, -5, 18.6), 21); body(pair(87.4, 97, 2, 11), 26); body(pair(90, 102.6, -46, 2.6), 21); body(pair(89, 97.6, -54, -46), 26);
      body(pair(20, 62, -54.6, -46), 21); body(pair(62, 88, -62.4, -46), 21); body(pair(11.5, 22, -45, 17.6), 24);
      // The chambers: the Councillors to the north, the Representatives to the south, daylight from above.
      body(pair(61, 90.4, -45, -2), 25);
      shape.gable(16, 29, 25, 29, "glaze", "y", s * 75.6, -21.5, "granite");
      // Tall pilasters along the front, windows deep between them.
      for (let k = 0; k < 9; k++) shape.box(1.3, 0.9, 5.5, 18, "granite", s * (24.6 + k * 4.5), 11.4);
      for (let k = 0; k < 6; k++) { shape.box(1.4, 1, 5.5, 18, "granite", s * (65.6 + k * 4), 19.1); if (k < 5) shape.box(1.7, 0.3, 6.5, 16.8, "iron", s * (67.6 + k * 4), 18.8); }
      for (let k = 0; k < 10; k++) shape.box(0.9, 1.3, 5.5, 18, "granite", s * 103, -42 + k * 4.6);
      // The upper stage of the centre, stepping back beside the tower.
      shape.box(5, 20, 24, 27, "granite", s * 14.6, 4);
    }
    body([-17.4, 17.4, -62, -45], 23); body([-4, 4, -45, -14], 22);
    // The entrance: a porch with four great columns before the hall, steps and flanking blocks.
    body([-15, 15, 14, 22], 24);
    shape.box(26, 12, 0, 1.4, "granite", 0, 28.4).box(24, 3, 0, 0.7, "limestone", 0, 35.8);
    shape.box(26.4, 12.4, 16.4, 21, "granite", 0, 28.2, { floor: true }).box(27.6, 13.6, 18.4, 19.4, "limestone", 0, 28.2, { floor: true });
    for (const x of [-11.6, 11.6]) shape.box(3.2, 11.6, 1.4, 16.4, "granite", x, 28.2);
    shape.columns([-6.9, 32.6], [6.9, 32.6], 4, 1.4, 16.4, 1.15, "limestone", 12);
    shape.box(18, 0.4, 1.4, 14, "iron", 0, 22.5).columns([-6.9, 23.6], [6.9, 23.6], 4, 1.4, 16.4, 0.8, "limestone", 8);
    // The tower: a square block with four piers, a narrower stage with columns, then the stepped pyramid.
    shape.box(30, 30, 0, 29, "granite").box(31, 31, 27, 28, "limestone", 0, 0, { floor: true });
    shape.box(22, 22, 29, 45, "granite").box(25.4, 25.4, 43, 44.2, "limestone", 0, 0, { floor: true }).box(24, 24, 29, 31, "granite");
    for (const [x, y] of boxOutline(20.4, 20.4)) shape.box(4.4, 4.4, 29, 47, "granite", x, y).box(3, 3, 47, 48.4, "limestone", x, y);
    for (let side = 0; side < 4; side++) {
      const part = new Shape();
      part.box(13, 0.4, 32, 41.6, "iron", 0, 11.2);
      for (const x of [-6.6, -3.3, 0, 3.3, 6.6]) part.prism(ringOutline(0.75, 8, x, 11.7), 31, 43, "limestone", { roof: null });
      for (const x of [-9, -4.5, 0, 4.5, 9]) if (side !== 0) part.box(1.6, 0.3, 24.6, 26.4, "iron", x, 15.15);
      shape.add(part, 0, 0, 0, side * 90);
    }
    shape.box(18.6, 18.6, 45, 50, "granite").box(19.4, 19.4, 49, 50, "limestone", 0, 0, { floor: true });
    const STEPS = 9;
    for (let k = 0; k < STEPS; k++) { const low = 50 + k * 1.3; shape.box(17.4 - k * 1.42, 17.4 - k * 1.42, low, low + 1.3, "granite"); }
    // The little temple on top.
    shape.box(3.6, 3.6, 61.7, 62.1, "limestone"); for (const [x, y] of boxOutline(2.4, 2.4)) shape.box(0.6, 0.6, 62.1, 64, "limestone", x, y, { roof: null });
    shape.box(1.4, 1.4, 62.1, 64, "iron", 0, 0, { roof: null }).box(3.6, 3.6, 64, 65.4, "limestone", 0, 0, { top: 0.35, floor: true });
  },
};

export const tokyo: readonly Landmark[] = [tokyoTower, tokyoStation, dietBuilding];
