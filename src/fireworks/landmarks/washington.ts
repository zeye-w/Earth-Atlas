import type { Point3 } from "../cityMesh.ts";
import { along, arched, around, oblong, plaque, steps } from "./paris.ts";
import { boxOutline, ringOutline, Shape, type Landmark, type Surface } from "./shape.ts";

type Flat = readonly [number, number];

/** A marble obelisk, its joint line a third of the way up where work stopped for 23 years. */
const monument: Landmark = {
  name: "Washington Monument", at: [5, -2.8], heading: 0, clears: 20, height: 169,
  build(shape) {
    shape.box(26, 26, 0, 0.8, "granite");
    // Only a warmer shade than the marble above.
    shape.box(16.8, 16.8, 0, 46, "marble", 0, 0, { top: 0.905, roof: null });
    shape.box(15.2, 15.2, 46, 152, "white", 0, 0, { top: 0.69, roof: null });
    shape.box(10.5, 10.5, 152, 169, "white", 0, 0, { top: 0.01 });
  },
};

/** A round column on a base, with a square block on top; its foot at `low`, the block ending at `high`. */
const column = (radius: number, low: number, high: number, surface: Surface, sides = 10): Shape => new Shape()
  .prism(ringOutline(radius, sides), low, high - radius * 0.7, surface, { roof: null, top: 0.84 })
  .box(radius * 2.3, radius * 2.3, high - radius * 0.7, high, surface, 0, 0, { floor: true });
const row = (shape: Shape, piece: Shape, a: Flat, b: Flat, count: number) => { for (let i = 0; i < count; i++) shape.add(piece, a[0] + (b[0] - a[0]) * i / (count - 1), a[1] + (b[1] - a[1]) * i / (count - 1)); };
/** The same piece `count` times round the middle, its +y side outwards. */
const spots = (shape: Shape, count: number, radius: number, start: number, piece: Shape) => { for (let i = 0; i < count; i++) { const turn = start + 360 * i / count, a = turn * Math.PI / 180; shape.add(piece, -radius * Math.sin(a), radius * Math.cos(a), 0, turn); } };
/** Low walls round the edge of a flat rectangular roof. */
const parapet = (shape: Shape, wide: number, deep: number, low: number, high: number, surface: Surface, x = 0, y = 0) => {
  for (const side of [1, -1]) shape.box(wide, 0.7, low, high, surface, x, y + side * (deep / 2 - 0.35)).box(0.7, deep - 1.4, low, high, surface, x + side * (wide / 2 - 0.35), y);
};

const capitol: Landmark = {
  name: "United States Capitol", at: [2275.5, 34.2], heading: 90, clears: [[2225, -85], [2345, -85], [2345, 142], [2225, 142]], height: 88,
  build(shape) {
    // +y is east. Blocks of [width, depth, middle x, middle y]: basement, two storeys between pilasters, entablature, balustrade.
    const block = (wide: number, deep: number, x: number, y: number, high: number, bay = 4.6) => {
      const outline = boxOutline(wide, deep, x, y), base = 6.4, eaves = high - 3.6;
      shape.box(wide + 0.8, deep + 0.8, 0, base, "marble", x, y).box(wide, deep, base, eaves, "marble", x, y, { roof: null });
      shape.box(wide + 0.8, deep + 0.8, eaves, eaves + 1.6, "marble", x, y, { floor: true }).box(wide + 2.2, deep + 2.2, eaves + 1.6, eaves + 2.3, "marble", x, y, { floor: true });
      parapet(shape, wide, deep, eaves + 2.3, high, "marble", x, y);
      const mid = (base + eaves) / 2;
      around(shape, outline, bay, new Shape().add(plaque(arched(1.7, 1.8, 4.3, 6), 0.6, "slate", false)).add(plaque(oblong(1.6, base + 1.4, mid - 0.2), 0.2, "slate", false)).add(plaque(oblong(1.6, mid + 1.6, eaves - 1.2), 0.2, "slate", false)));
      around(shape, outline, bay, plaque(oblong(0.95, base, eaves), 0.45, "marble"), true);
    };
    block(132, 33, 0, 7.5, 21); block(108, 48, 0, 6, 21.2);
    block(52, 34, 0, -23, 21.4); block(34, 6, 0, -40.6, 21.4);
    for (const side of [1, -1]) {
      // House and Senate wings: columns along three sides, a pedimented portico and steps to the east.
      const x = side * 90.5;
      block(46, 74, x, 1, 24);
      block(37, 5, x, -38, 24);
      row(shape, column(0.8, 6.4, 20.4, "marble"), [x - 21, 42.6], [x + 21, 42.6], 10);
      shape.box(46, 6, 0, 6.4, "marble", x, 41).box(46.6, 6.4, 20.4, 22.7, "marble", x, 41.4, { floor: true });
      row(shape, column(0.8, 6.4, 20.4, "marble"), [x - 13.5, 46.6], [x + 13.5, 46.6], 8);
      shape.box(30, 4.6, 0, 6.4, "marble", x, 46.2).box(30.6, 5, 20.4, 22.7, "marble", x, 46, { floor: true }).gable(31.6, 14, 22.7, 28, "marble", "y", x, 42).add(plaque([[-11, 23.4], [11, 23.4], [0, 27]], 0.25, "limestone", false), x, 49);
      steps(shape, 29, 16, 0, 6.4, 10, x, 48.4, "marble");
      for (const cheek of [-15.7, 15.7]) shape.box(2.4, 12, 0, 6.4, "marble", x + cheek, 52);
      for (let i = 0; i < 9; i++) { shape.add(column(0.7, 6.4, 20.4, "marble", 8), side * 115, -27 + i * 7); }
      shape.box(4, 62, 0, 6.4, "marble", side * 114.4, 1).box(4.4, 62.6, 20.4, 22.7, "marble", side * 114.4, 1, { floor: true });
      shape.box(40, 58, 21.5, 23.6, "steel", x, 0, { top: 0.8 });
      // The low domes of the old chambers.
      shape.lathe([[12, 19], [12, 21.6], [11.2, 22]], 24, "marble", side * 38.6, 0).dome(10.8, 22, 4.6, 24, "white", side * 38.6, 0, 5).lathe([[1.9, 26], [1.9, 28], [2.3, 28.2], [0.2, 29.6]], 10, "white", side * 38.6, 0);
    }
    // East front of the middle: long colonnade, portico and pediment, the great steps.
    row(shape, column(0.75, 6.4, 17.6, "marble"), [-25.5, 34], [25.5, 34], 14);
    shape.box(54, 7, 0, 6.4, "marble", 0, 32.6).box(54.4, 6, 17.6, 20.2, "marble", 0, 32.6, { floor: true });
    row(shape, column(0.8, 6.4, 17.6, "marble"), [-10.5, 38.4], [10.5, 38.4], 8);
    shape.box(24, 5, 0, 6.4, "marble", 0, 38).box(24.6, 6, 17.6, 20.2, "marble", 0, 37, { floor: true }).gable(25.6, 13, 20.2, 24.8, "marble", "y", 0, 34).add(plaque([[-8.6, 20.8], [8.6, 20.8], [0, 23.9]], 0.25, "limestone", false), 0, 40.5);
    steps(shape, 23, 13, 0, 6.4, 10, 0, 40.5, "marble");
    for (const side of [1, -1]) shape.box(3, 11, 0, 6.4, "marble", side * 13.2, 45).box(2, 2, 6.4, 9.6, "marble", side * 13.2, 48.4, { top: 0.7 });
    // The terrace on the hill side to the west, its two stairs down.
    shape.box(150, 21, 0, 5.4, "marble", 0, -50); parapet(shape, 150, 21, 5.4, 6.4, "marble", 0, -50);
    for (const side of [1, -1]) {
      shape.box(43, 14, 0, 5.4, "marble", side * 96, -47); parapet(shape, 43, 14, 5.4, 6.4, "marble", side * 96, -47);
      const stair = new Shape(); steps(stair, 14, 10, 0, 5.4, 9, 0, 0, "marble"); shape.add(stair, side * 27, -60.5, 0, 180);
    }
    for (const [from, to] of [[-75, -35], [-19, 19], [35, 75]]) along(shape, [from, -60.5], [to, -60.5], 7, plaque(arched(2.6, 0.4, 2.8, 6), 0.2, "slate", false));
    // The dome, all of cast iron: stepped base, colonnade, windowed drum, ribbed shell, tholos, Freedom.
    shape.prism(ringOutline(24.5, 8, 0, 0, 22.5), 20, 24.4, "marble").prism(ringOutline(22.6, 8, 0, 0, 22.5), 24.4, 27, "white").lathe([[20.6, 27], [20.6, 28.6], [19.6, 29]], 36, "white");
    shape.lathe([[15, 29], [15, 38.2]], 36, "white");
    spots(shape, 36, 18.3, 5, column(0.62, 29, 38.2, "white", 8));
    spots(shape, 18, 14.9, 10, plaque(oblong(1.7, 30.6, 36.6), 0.2, "slate", false));
    shape.lathe([[15, 38.2], [19.2, 38.2], [19.2, 39.8], [20, 40.2], [20, 40.9], [19.2, 41]], 36, "white").lathe([[19.3, 40.9], [19.3, 42.1], [18.8, 42.1], [18.8, 41]], 36, "white");
    shape.lathe([[15.6, 40.9], [15.6, 49.6], [16.6, 50], [16.6, 50.9], [15, 51.1]], 36, "white");
    spots(shape, 36, 15.55, 5, plaque(oblong(0.7, 41, 49.7), 0.45, "white"));
    spots(shape, 36, 15.5, 0, plaque(arched(1.35, 43, 46.8, 6), 0.2, "slate", false));
    shape.lathe([[14.5, 50.9], [14.5, 54.2], [15.1, 54.5], [15.1, 55], [14, 55.2]], 36, "white");
    spots(shape, 36, 14.45, 0, plaque(oblong(0.9, 51.1, 54.2), 0.6, "white"));
    const shell = Array.from({ length: 10 }, (_, i): Flat => { const a = i / 9 * 1.24; return [13.9 * Math.cos(a), 55.1 + 14.4 * Math.sin(a) / Math.sin(1.24)]; });
    shape.lathe(shell, 36, "white");
    for (let i = 0; i < 18; i++) { const a = 2 * Math.PI * (i + 0.5) / 18; shape.cable(shell.map(([r, z]): Point3 => [(r + 0.15) * Math.cos(a), (r + 0.15) * Math.sin(a), z]), 0.6, "white"); }
    for (const [k, wide] of [[1, 0.9], [3, 0.75], [5, 0.6]]) spots(shape, 18, (shell[k][0] + shell[k + 1][0]) / 2, 0, plaque(ringOutline(wide * 0.6, 6, 0, (shell[k][1] + shell[k + 1][1]) / 2), 0.5, "slate"));
    shape.lathe([[4.5, 69.2], [5.5, 69.6], [5.5, 70.5], [3, 70.6]], 24, "white").lathe([[2.5, 70.5], [2.5, 76]], 12, "slate");
    spots(shape, 12, 3.6, 15, column(0.34, 70.5, 76, "white", 6));
    shape.lathe([[2.5, 76], [4.3, 76], [4.3, 77.1], [3.2, 77.4], [2.6, 78.6], [1.4, 80], [1.2, 81.2]], 16, "white");
    shape.lathe([[1.2, 81.1], [1.35, 81.9], [0.9, 82.6], [1.15, 83], [0.85, 84.8], [0.95, 86], [0.45, 86.6], [0.5, 87.3], [0.1, 88]], 8, "iron");
  },
};

const lincoln: Landmark = {
  name: "Lincoln Memorial", at: [-1290.3, -25.3], heading: 90, clears: 62, height: 30,
  build(shape) {
    // Terrace, three great steps, then 12 by 8 columns.
    shape.box(76, 56, 0, 3.6, "granite").box(76.8, 56.8, 3.6, 4.3, "granite", 0, 0, { floor: true });
    [[61.5, 41.5, 4.3, 5.4], [60, 40, 5.4, 6.5], [58.5, 38.5, 6.5, 7.5]].forEach(([wide, deep, low, high]) => shape.box(wide, deep, low, high, "marble"));
    const post = column(1.13, 7.5, 20.9, "marble", 12);
    for (const side of [1, -1]) { row(shape, post, [-27.3, side * 17.2], [27.3, side * 17.2], 12); row(shape, post, [side * 27.3, -17.2 + 34.4 / 7], [side * 27.3, 17.2 - 34.4 / 7], 6); }
    // The cella, open to the east between two more columns, the seated figure inside.
    const wall = (wide: number, deep: number, x: number, y: number) => shape.box(wide, deep, 7.5, 20.9, "marble", x, y, { roof: null });
    wall(43, 1.6, 0, -12.2); for (const side of [1, -1]) { wall(1.6, 23, side * 20.7, 0); wall(14.6, 1.6, side * 14.2, 12.2); shape.add(post, side * 3.6, 12.2); shape.box(1.2, 22, 7.5, 20.9, "limestone", side * 9.5, 0, { roof: null }); }
    shape.box(5.6, 6, 7.5, 10.6, "granite", 0, -8).box(4.8, 1.2, 10.6, 15, "white", 0, -10).box(3, 1.8, 10.6, 15.2, "white", 0, -8.4, { top: 0.8 }).box(1.3, 1.5, 15.2, 16.9, "white", 0, -8.2, { top: 0.8 }).box(3, 3, 10.6, 12.7, "white", 0, -7);
    for (const side of [1, -1]) shape.box(1.1, 4.4, 10.6, 13.2, "white", side * 2, -7.6).box(1, 1, 8.6, 12.4, "white", side * 0.9, -5.2);
    // Entablature with a wreath over each bay, attic with the states' festoons.
    shape.box(57.4, 37.2, 20.9, 22.5, "marble", 0, 0, { floor: true }).box(57, 36.8, 22.5, 24, "marble").box(59.6, 39.4, 24, 24.9, "marble", 0, 0, { floor: true });
    around(shape, boxOutline(57, 36.8), 2.5, plaque(ringOutline(0.42, 8, 0, 23.25), 0.25, "limestone"));
    shape.box(45.6, 26.6, 24.9, 28.4, "marble").box(47, 28, 28.4, 29.2, "marble", 0, 0, { floor: true }); parapet(shape, 45.6, 26.6, 29.2, 30, "marble");
    around(shape, boxOutline(45.6, 26.6), 3, plaque([[-1, 27.3], [-0.5, 26.6], [0.5, 26.6], [1, 27.3]], 0.25, "limestone"));
    shape.box(38, 19, 29.2, 29.8, "steel");
    // Steps to the east in broad flights.
    const flight = (wide: number, y: number, run: number, low: number, high: number, count: number) => { steps(shape, wide, run, low, high, count, 0, y, "marble"); for (const side of [1, -1]) shape.box(2.4, run + 1, 0, high + 0.2, "granite", side * (wide / 2 + 1.2), y + run / 2); };
    flight(24, 19.2, 7, 4.3, 7.5, 7); flight(39, 28.2, 11, 2.2, 4.3, 5); shape.box(39, 8, 0, 2.2, "granite", 0, 43.2); flight(39, 47.2, 12, 0, 2.2, 6);
    shape.box(39, 11, 0, 2.2, "granite", 0, 33.7);
  },
};

const jefferson: Landmark = {
  name: "Jefferson Memorial", at: [-108.8, -901.2], heading: 0, clears: 35, height: 39.3,
  build(shape) {
    // Round steps, wider before the portico to the north.
    [[31, 0, 1.4], [29.2, 1.4, 2.8], [27.4, 2.8, 4.2]].forEach(([radius, low, high], i) => shape.prism(ringOutline(radius, 48), low, high, i ? "marble" : "granite"));
    shape.box(33, 16, 0, 4.2, "marble", 0, 23.4); steps(shape, 30, 12, 0, 4.2, 8, 0, 31.4, "marble");
    for (const side of [1, -1]) shape.box(2.4, 9, 0, 4.4, "granite", side * 16.4, 34);
    const post = column(0.78, 4.2, 17, "marble"), away = (from: number, to: number, count: number, radius: number) => { for (let i = 0; i < count; i++) { const a = (from + (to - from) * i / (count - 1)) * Math.PI / 180; shape.add(post, -radius * Math.sin(a), radius * Math.cos(a)); } };
    // The ring, left open behind the portico; the portico eight columns wide.
    away(42, 318, 24, 23);
    row(shape, post, [-13.3, 28.8], [13.3, 28.8], 8); row(shape, post, [-13.3, 24], [13.3, 24], 4); for (const side of [1, -1]) shape.add(post, side * 13.3, 19.6);
    // The room's wall, with a tall opening on each side and the bronze figure in the middle.
    const span = (from: number, to: number, count: number, low: number, high: number) => { for (let i = 0; i < count; i++) {
      const at = (radius: number, k: number): Flat => { const a = (from + (to - from) * k / count) * Math.PI / 180; return [radius * Math.cos(a), radius * Math.sin(a)]; };
      shape.prism([at(17.4, i), at(17.4, i + 1), at(15.6, i + 1), at(15.6, i)], low, high, "marble", { floor: low > 5 });
    } };
    for (let k = 0; k < 4; k++) { span(k * 90 + 17, k * 90 + 73, 7, 4.2, 17); span(k * 90 - 17, k * 90 + 17, 4, 14.6, 17); if (k !== 1) for (const side of [-1, 1]) { const a = (k * 90 + side * 5.6) * Math.PI / 180; shape.add(column(0.7, 4.2, 14.6, "marble", 8), 16.5 * Math.cos(a), 16.5 * Math.sin(a)); } }
    shape.prism(ringOutline(2, 12), 4.2, 6, "granite").lathe([[0.95, 6], [1.15, 7.4], [0.85, 9.4], [1.05, 10.6], [0.4, 11], [0.45, 11.6], [0.1, 12]], 8, "iron");
    // Entablature, parapet, the portico's pediment, the stepped shallow dome.
    shape.prism(ringOutline(24.2, 48), 17, 19.6, "marble", { floor: true }).prism(ringOutline(25.3, 48), 19.6, 20.5, "marble", { floor: true }).prism(ringOutline(23.6, 48), 20.5, 21.8, "marble");
    shape.box(29.6, 14, 17, 19.6, "marble", 0, 22.8, { floor: true }).box(31.4, 15, 19.6, 20.5, "marble", 0, 23.2, { floor: true }).gable(31.4, 17, 20.5, 26, "marble", "y", 0, 22.2).add(plaque([[-11.6, 21.2], [11.6, 21.2], [0, 25.2]], 0.25, "limestone", false), 0, 30.7);
    shape.lathe([[18.4, 21.7], [18.4, 28.4], [19, 28.7], [19, 29.6], [17.6, 29.7]], 48, "marble");
    spots(shape, 24, 18.35, 7.5, plaque(oblong(3, 23.6, 27.2), 0.2, "limestone", false));
    shape.lathe([[17.7, 29.6], [17.7, 30.6], [16.9, 30.7], [16.9, 31.6], [16, 31.7]], 48, "marble");
    const rise = Array.from({ length: 8 }, (_, i): Flat => { const a = Math.PI / 2 * (0.1 + 0.9 * i / 7); return [16.2 * Math.cos(a), 30.6 + 8.7 * Math.sin(a)]; });
    shape.lathe(rise, 48, "white");
  },
};

const whiteHouse: Landmark = {
  name: "White House", at: [-108.75, 907.7], heading: 0, clears: [[-219, 866], [1, 866], [1, 936], [-219, 936]], height: 23,
  build(shape) {
    // +y is north. The Residence: two storeys over a basement that opens to the south lawn.
    const wide = 52, deep = 26, windows = new Shape().add(plaque(oblong(1.7, 2, 4), 0.2, "slate", false)).add(plaque(oblong(1.7, 6, 9.6), 0.2, "slate", false)).add(plaque(oblong(1.7, 11.4, 14), 0.2, "slate", false)).add(plaque([[-1.4, 10], [1.4, 10], [0, 10.9]], 0.35, "marble")).add(plaque(oblong(2.6, 5.3, 5.7), 0.35, "marble"));
    const pilaster = plaque(oblong(0.9, 4.8, 15), 0.35, "white");
    shape.box(wide, deep, 0, 15, "white", 0, 0, { roof: null }).box(wide + 0.6, deep + 0.6, 4.2, 4.8, "white", 0, 0, { floor: true }).box(wide + 0.6, deep + 0.6, 15, 16, "white", 0, 0, { floor: true }).box(wide + 2, deep + 2, 16, 16.7, "white", 0, 0, { floor: true }); parapet(shape, wide + 0.4, deep + 0.4, 16.7, 18, "white");
    const face = (a: Flat, b: Flat, count: number) => { along(shape, a, b, count, windows); along(shape, a, b, count, pilaster, true); };
    for (const side of [1, -1]) {
      face(side > 0 ? [26, 13] : [-8, 13], side > 0 ? [8, 13] : [-26, 13], 4); face(side > 0 ? [8, -13] : [-26, -13], side > 0 ? [26, -13] : [-8, -13], 4);
      face(side > 0 ? [26, -13] : [-26, 13], side > 0 ? [26, 13] : [-26, -13], 5);
      for (const y of [-6, 5]) shape.box(3.4, 1.5, 16.7, 23, "white", side * 17.5, y).box(3.8, 1.9, 22.2, 22.7, "white", side * 17.5, y, { floor: true });
    }
    // The set-back top storey under a low roof.
    shape.box(45, 19, 16.7, 19.4, "white").box(46, 20, 19.4, 19.8, "white", 0, 0, { floor: true }).box(45, 19, 19.8, 21.6, "slate", 0, 0, { top: 0.72 });
    along(shape, [22.5, 9.5], [-22.5, 9.5], 12, plaque(oblong(1.4, 17.4, 19), 0.2, "slate", false)); along(shape, [-22.5, -9.5], [22.5, -9.5], 12, plaque(oblong(1.4, 17.4, 19), 0.2, "slate", false));
    // North portico, carriages passing under its pediment.
    shape.box(16.4, 13, 0, 1.4, "marble", 0, 19.4).box(17, 13.4, 13.8, 16, "white", 0, 19.5, { floor: true }).box(18, 14.2, 16, 16.7, "white", 0, 19.7, { floor: true }).gable(18, 18, 16.7, 20.6, "white", "y", 0, 17.8).add(plaque([[-6, 17.2], [6, 17.2], [0, 19.8]], 0.2, "marble", false), 0, 26.8);
    row(shape, column(0.72, 1.4, 13.8, "white"), [-7.2, 25.1], [7.2, 25.1], 4); for (const side of [1, -1]) for (const y of [20.6, 16.2]) shape.add(column(0.72, 1.4, 13.8, "white"), side * 7.2, y);
    shape.add(plaque(arched(3, 1.4, 5.6), 0.2, "iron", false), 0, 13); for (const x of [-4.9, 4.9]) shape.add(windows, x, 13); shape.add(plaque(oblong(1.7, 9.6, 12.4), 0.2, "slate", false), 0, 13);
    // South bow with its porch of six columns and the balcony, twin stairs curving down.
    const bow = (radius: number): Flat[] => Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (1 + i / 12); return [radius * Math.cos(a), -13 + radius * 0.8 * Math.sin(a)]; });
    shape.prism(bow(6.4), 0, 16, "white");
    const inner = bow(6.4); for (const i of [1, 3, 5, 7, 9]) along(shape, inner[i], inner[i + 2], 1, windows);
    shape.prism(bow(9.4), 0, 4.8, "white").prism(bow(9.2), 10, 10.4, "white", { floor: true }).prism(bow(9.4), 14.2, 16, "white", { floor: true }).prism(bow(10), 16, 16.7, "white", { floor: true }).prism(bow(9.3), 16.7, 18, "white");
    for (let i = 0; i < 6; i++) { const a = Math.PI * (1 + (i + 0.5) / 6); shape.add(column(0.62, 4.8, 14.2, "white"), 8.5 * Math.cos(a), -13 + 8.5 * 0.8 * Math.sin(a)); }
    const base = bow(9.4); for (const i of [3, 5, 7]) along(shape, base[i], base[i + 2], 1, plaque(arched(1.9, 0.4, 2.6, 6), 0.2, "slate", false));
    for (const side of [1, -1]) for (let i = 0; i < 8; i++) shape.box(1.3, 3, 0, 4.8 - i * 0.6, "marble", side * (10.2 + i * 1.2), -15.4 - Math.sin(i / 7 * Math.PI) * 1.2);
    // The low wings: colonnades towards the gardens, office blocks at their ends.
    const low = (w: number, d: number, x: number, y: number, high: number, bay = 4.4) => {
      const outline = boxOutline(w, d, x, y);
      shape.box(w, d, 0, high - 1.6, "white", x, y).box(w + 1, d + 1, high - 1.6, high - 0.9, "white", x, y, { floor: true }); parapet(shape, w, d, high - 0.9, high, "white", x, y);
      around(shape, outline, bay, plaque(oblong(1.6, 1.6, high - 2.8), 0.2, "slate", false)); around(shape, outline, bay, plaque(oblong(0.7, 0, high - 1.6), 0.3, "white"), true);
    };
    const walk = (x0: number, x1: number, y: number, high: number) => { const w = x1 - x0, x = (x0 + x1) / 2; low(w, 8, x, y, high); shape.box(w, 3, 0, 0.5, "marble", x, y - 5.5).box(w, 3.4, high - 1.7, high - 0.9, "white", x, y - 5.6, { floor: true }); row(shape, column(0.32, 0.5, high - 1.7, "white", 6), [x0 + 1, y - 6.6], [x1 - 1, y - 6.6], Math.round(w / 3.4)); };
    walk(-64.5, -26, -1.7, 6); walk(26, 65, -1.7, 6);
    low(31, 30, -94, -22.8, 7.4); shape.box(27, 26, 6.5, 10, "slate", -94, -22.8, { top: 0.45 });
    low(14, 30, -71.5, -12, 7);
    // The Oval Office at the garden corner of the West Wing.
    const oval: Flat[] = ringOutline(1, 20, 0, 0).map(([x, y]): Flat => [-74 + 5 * x, -32.6 + 6.2 * y]);
    shape.prism(oval, 0, 6.2, "white").prism(oval.map(([x, y]): Flat => [-74 + (x + 74) * 1.1, -32.6 + (y + 32.6) * 1.1]), 6.2, 7, "white", { floor: true }).prism(oval, 7, 8.8, "slate", { top: 0.4 });
    for (const i of [10, 12, 14, 16, 18]) along(shape, oval[i], oval[(i + 1) % 20], 1, plaque(oblong(1.1, 0.8, 4.8), 0.15, "slate", false));
    // The block at the end of the east wing, as wide and as long as the map has it.
    low(37.5, 95, 84.6, -42.2, 7, 5);
    shape.box(33.6, 90, 6.1, 6.6, "granite", 84.6, -42.2);
  },
};

/** The Smithsonian Castle: red sandstone, a dozen towers and no two alike. North, with the two tall ones, faces the Mall. */
const castle: Landmark = {
  name: "Smithsonian Castle", at: [809, -80], heading: 0, clears: [[770, -100], [850, -100], [850, -60], [770, -60]], height: 45,
  build(shape) {
    const slit = plaque(arched(1.1, 2.4, 6.2, 6), 0.14, "iron", false), tall = plaque(arched(1.5, 9.2, 13.6, 6), 0.14, "iron", false), frame = plaque(arched(2.1, 8.8, 13.6, 6), 0.08, "limestone", false);
    /** Teeth along the top of a rectangle. */
    const teeth = (x0: number, x1: number, y0: number, y1: number, z: number) => {
      const wide = Math.max(1, Math.round((x1 - x0) / 2.2)), deep = Math.max(1, Math.round((y1 - y0) / 2.2));
      for (let i = 0; i <= wide; i++) for (const y of [y0, y1]) shape.box(0.95, 0.5, z, z + 0.9, "brick", x0 + (x1 - x0) * i / wide, y);
      for (let i = 1; i < deep; i++) for (const x of [x0, x1]) shape.box(0.5, 0.95, z, z + 0.9, "brick", x, y0 + (y1 - y0) * i / deep);
    };
    /** A hall [x0, x1, y0, y1] with its cornice and battlements, a slate roof within them. */
    const hall = (x0: number, x1: number, y0: number, y1: number, high: number, ridge: number, along: "x" | "y") => {
      const x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = x1 - x0, d = y1 - y0;
      shape.box(w + 0.5, d + 0.5, 0, 1.2, "granite", x, y).box(w, d, 1.2, high, "brick", x, y, { roof: "slate" }).box(w + 0.7, d + 0.7, high - 1.6, high - 0.9, "brick", x, y, { floor: true });
      teeth(x0, x1, y0, y1, high);
      if (ridge > high) shape.gable(w - 1.6, d - 1.6, high, ridge, "slate", along, x, y, "brick");
    };
    /** A square tower with paired openings near the top; `cap` is the tip of its roof, or its battlements when lower. */
    const tower = (x: number, y: number, wide: number, deep: number, high: number, cap: number, roof: Surface = "slate") => {
      shape.box(wide, deep, 0, high, "brick", x, y, { roof: "granite" });
      for (const z of [high * 0.45, high * 0.72]) shape.box(wide + 0.4, deep + 0.4, z, z + 0.45, "brick", x, y, { floor: true });
      shape.box(wide + 0.9, deep + 0.9, high - 1.4, high, "brick", x, y, { floor: true, roof: "granite" });
      teeth(x - wide / 2 - 0.2, x + wide / 2 + 0.2, y - deep / 2 - 0.2, y + deep / 2 + 0.2, high);
      const bell = high - 1.8, reach = Math.min(5.4, high * 0.2);
      for (const [turn, half, across] of [[0, deep / 2, wide], [180, deep / 2, wide], [90, wide / 2, deep], [-90, wide / 2, deep]] as const) {
        const a = turn * Math.PI / 180, piece = new Shape(), open = across > 5 ? 1.1 : 0.7;
        for (const s of [-1, 1]) piece.add(plaque(arched(open, bell - reach, bell - open / 2, 6), 0.12, "iron", false), s * across * 0.2).add(plaque(arched(open * 0.8, high * 0.5, high * 0.62, 6), 0.12, "iron", false), s * across * 0.2);
        shape.add(piece, x - half * Math.sin(a), y + half * Math.cos(a), 0, turn);
      }
      if (cap > high + 1) shape.box(wide - 0.8, deep - 0.8, high, cap, roof, x, y, { top: 0.03 });
    };
    const round = (x: number, y: number, radius: number, high: number, tip: number) => {
      shape.prism(ringOutline(radius, 8, x, y, 22.5), 0, high, "brick").prism(ringOutline(radius + 0.45, 8, x, y, 22.5), high - 1, high, "brick", { floor: true });
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = radius * 0.924; shape.add(plaque(arched(radius * 0.4, high - 6, high - 2.4, 6), 0.1, "iron", false), x - r * Math.sin(a), y + r * Math.cos(a), 0, i * 45); }
      if (tip > high) shape.lathe([[radius + 0.1, high], [radius * 0.5, (high + tip) / 2 - 0.4], [0.05, tip]], 8, "slate", x, y, 22.5);
    };
    // The main hall, the low ranges beside it, and the wings: a chapel in the west, offices in the east.
    hall(-30.3, 30.2, -9, 7.5, 16.6, 18.8, "x"); hall(-49.5, -30.3, -9, 5, 9.6, 12.4, "x"); hall(30.2, 49.5, -8.5, 6, 12.4, 14.4, "x"); hall(49.5, 65, -13.5, 11.5, 16, 0, "y");
    shape.box(13, 21, 0, 10.4, "brick", -56, -1.8, { roof: null }).gable(14, 22, 10.4, 17.4, "slate", "y", -56, -1.8, "brick").box(17, 2.4, 0, 5.4, "brick", -40, 6.2, { roof: "slate" });
    for (let i = 0; i < 6; i++) shape.add(plaque(arched(1.9, 1, 3.4, 6), 0.12, "iron", false), -46.8 + i * 2.75, 7.4);
    for (const [y, turn] of [[8.7, 0], [-12.3, 180]] as const) shape.add(plaque(ringOutline(2.2, 12, 0, 10), 0.14, "iron", false), -56, y, 0, turn).add(plaque(arched(2.6, 1.6, 4.6, 6), 0.14, "iron", false), -56, y, 0, turn);
    for (const [y, turn, spots] of [[7.5, 0, [-27, -23.4, -19.8, -16.2, -12.6, 12.6, 16.2, 19.8, 23.4, 27]], [-9, 180, [-25, -21, -17, -13, -9, 9, 13, 17, 21, 25]]] as const) for (const x of spots) { for (const piece of [slit, frame, tall]) shape.add(piece, x, y, 0, turn); shape.box(0.7, 0.6, 0, 16, "brick", x + 1.8, y); }
    for (const x of [38.5, 42.2, 45.9]) { shape.add(slit, x, 6).add(slit, x, -8.5, 0, 180); shape.add(plaque(arched(1.1, 7.6, 9.8, 6), 0.14, "iron", false), x, 6).add(plaque(arched(1.1, 7.6, 9.8, 6), 0.14, "iron", false), x, -8.5, 0, 180); }
    for (const z of [2, 6.6, 11]) for (let i = 0; i < 4; i++) { const pane = plaque(arched(1.1, z, z + 1.8, 4), 0.14, "iron", false), x = 51.8 + i * 3.6; shape.add(pane, x, 11.5).add(pane, x, -13.5, 0, 180); for (let k = 0; k < 2; k++) shape.add(pane, 65, -11 + 5.6 * i + k * 2.4, 0, -90); }
    // North: the clock tower, its slimmer eight-sided neighbour, and the porch for carriages between them.
    tower(6.2, 12.8, 6.6, 10.6, 35.4, 44.4); round(-6.6, 13, 3.4, 30.6, 37.6);
    shape.add(plaque(ringOutline(1.3, 16, 0, 25.4), 0.25, "marble"), 6.2, 18.1).add(plaque(ringOutline(1.3, 16, 0, 25.4), 0.25, "marble"), 9.5, 12.8, 0, -90);
    shape.beam([6.2, 12.8, 44], [6.2, 12.8, 45], 0.2, "gold"); round(3.4, 17.6, 1, 38.4, 41.6);
    shape.box(9, 10, 0, 17, "brick", -0.4, 12, { roof: "granite" });
    shape.box(6.8, 7.4, 6.2, 8.2, "brick", -0.2, 21, { floor: true, roof: "granite" }); teeth(-3.4, 3, 17.6, 24.6, 8.2);
    for (const x of [-2.9, 2.5]) for (const y of [18, 24]) shape.box(1.5, 1.5, 0, 6.2, "brick", x, y);
    shape.add(plaque(arched(2.6, 0, 3.8), 0.14, "iron", false), -0.2, 17).add(plaque(arched(3, 10, 13), 0.14, "iron", false), -0.2, 17);
    // South: the broad tower over the garden door, and the turrets at the corners of the hall.
    tower(-0.3, -15.7, 9.4, 13.4, 27.6, 0); shape.add(plaque(arched(3.2, 0, 4.4), 0.16, "limestone", false), -0.3, -22.4, 0, 180).add(plaque(arched(2.5, 0, 4.3), 0.2, "iron", false), -0.3, -22.4, 0, 180).add(plaque(arched(3, 8, 12), 0.16, "iron", false), -0.3, -22.4, 0, 180);
    round(-6, -17.8, 1.4, 30, 0); round(-29.5, -11, 2, 21.6, 27); tower(32.6, 8.2, 5.4, 5.4, 30.4, 35.6); round(32.4, -9.6, 1.6, 20, 24.6); tower(-32, 7.6, 3.4, 3.4, 19.4, 23);
    round(-56, 9.8, 2.6, 19.6, 25.6); round(-62.4, -10.8, 1.5, 16, 20); round(-49.8, -11, 1.5, 16, 20); tower(67.2, -1.4, 4.4, 7.4, 18.6, 0);
    for (const x of [-16, 16]) shape.box(1.6, 1.2, 16, 21.4, "brick", x, -5.4).box(1.6, 1.2, 16, 21.4, "brick", x, 4);
  },
};

/** The museum's three tiers of cast bronze, each leaning out like a crown, over a floor of glass. The porch to the south stays as mapped. */
const africanAmericanMuseum: Landmark = {
  name: "National Museum of African American History and Culture", at: [225.1, 173.4], heading: 359, clears: 14, height: 34,
  build(shape) {
    const FOOT = 6.4, TIER = 8.7, LOW = 27.2, HIGH = 30;
    shape.box(57, 57, 0, 0.5, "granite").box(48, 48, 0.5, FOOT, "glaze", 0, 0, { roof: null });
    for (let i = 0; i < 12; i++) for (const s of [1, -1]) { const u = -24 + i * 48 / 11; shape.box(0.4, 0.4, 0.5, FOOT, "steel", u, s * 24.1).box(0.4, 0.4, 0.5, FOOT, "steel", s * 24.1, u); }
    for (let t = 0; t < 3; t++) {
      const low = FOOT + t * TIER, high = low + TIER, ring = (half: number, z: number) => boxOutline(2 * half, 2 * half).map(([x, y]): Point3 => [x, y, z]);
      shape.loft(ring(LOW, low), ring(HIGH, high), "iron").face(ring(LOW, low).reverse(), "iron").face(ring(HIGH, high), "iron");
      shape.box(2 * LOW + 0.5, 2 * LOW + 0.5, low, low + 0.35, "gold", 0, 0, { floor: true }).box(2 * HIGH + 0.4, 2 * HIGH + 0.4, high - 0.3, high, "gold", 0, 0, { floor: true, roof: "iron" });
      // The pierced panels: a leaf with a bright heart over the dark of each, seen together as bronze.
      const ROWS = 3, COUNT = 18;
      for (let side = 0; side < 4; side++) {
        const c = [1, 0, -1, 0][side], s = [0, 1, 0, -1][side];
        const at = (u: number, v: number, out: number): Point3 => { const half = LOW + (HIGH - LOW) * v + out, x = u * half; return [x * c - half * s, x * s + half * c, low + 0.35 + (TIER - 0.65) * v]; };
        for (let r = 0; r < ROWS; r++) for (let k = 0; k < COUNT; k++) {
          const a = 1 - 2 * k / COUNT, b = 1 - 2 * (k + 1) / COUNT, m = (a + b) / 2, v0 = r / ROWS, v1 = (r + 1) / ROWS, vm = (v0 + v1) / 2, d = (a - b) * 0.04, e = (v1 - v0) * 0.04;
          shape.face([at(m, v0 + e / 2, 0.06), at(b + d / 2, vm, 0.06), at(m, v1 - e / 2, 0.06), at(a - d / 2, vm, 0.06)], "brick");
          shape.face([at(m, v0 + 5 * e, 0.1), at(b + 5 * d, vm, 0.1), at(m, v1 - 5 * e, 0.1), at(a - 5 * d, vm, 0.1)], "gold");
        }
      }
    }
    // Long windows cut into the crown towards the Monument and the White House.
    const window = (turn: number, x: number, wide: number, low: number, tall: number) => { const v = (low - FOOT) % TIER / TIER, half = LOW + (HIGH - LOW) * (v + 0.5 * tall / TIER) + 0.5; shape.add(new Shape().box(wide, 0.6, low, low + tall, "glaze", x, half, { floor: true }), 0, 0, 0, turn); };
    window(0, 6, 22, 18.4, 1.6); window(90, -5, 26, 9.6, 1.6); window(90, 10, 12, 27.2, 1.8); window(180, 4, 18, 27, 1.8);
    const TOP = FOOT + 3 * TIER;
    shape.box(46, 46, TOP, TOP + 0.5, "granite").box(30, 26, TOP, 34, "glaze", 0, 0, { roof: "steel" });
  },
};

export const washington: readonly Landmark[] = [monument, capitol, lincoln, jefferson, whiteHouse, castle, africanAmericanMuseum];
