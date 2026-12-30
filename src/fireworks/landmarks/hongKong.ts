import type { Point3 } from "../cityMesh.ts";
import { facadeLook, ringOutline, Shape, type Landmark } from "./shape.ts";

type Spot = [number, number];
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);
/** A square with cut corners, counter-clockwise. */
const cutSquare = (half: number, cut: number): Spot[] => [[half - cut, -half], [half, cut - half], [half, half - cut], [half - cut, half], [cut - half, half], [-half, half - cut], [-half, cut - half], [cut - half, -half]];
const scaled = (outline: readonly Spot[], by: number): Spot[] => outline.map(([x, y]) => [x * by, y * by]);

/** A square cut along its diagonals into four shafts of different heights, each with a sloping glass roof, tied by great crosses. */
const bankOfChina: Landmark = {
  name: "Bank of China Tower", at: [-44.5, -635], heading: 15.7, clears: 30, height: 367,
  build(shape) {
    const H = 26.4, MODULE = 52, corners: Spot[] = [[-H, -H], [H, -H], [H, H], [-H, H]];
    // South, east, north, west: how high the outer edge stands; the middle is higher.
    const heights = [283, 179, 75, 127], SLOPE = 32;
    shape.look = facadeLook("grid", 3);
    shape.box(2 * H + 5, 2 * H + 5, 0, 13, "granite", 0, 0);
    corners.forEach((a, side) => {
      const b = corners[(side + 1) % 4], high = heights[side];
      const foot: Point3[] = [[...a, 13], [...b, 13], [0, 0, 13]], head: Point3[] = [[...a, high], [...b, high], [0, 0, high + SLOPE]];
      shape.loft(foot, head, "glass").face(head, "glaze");
      // White frames: edges, the cross in every module, the ridge lines of the roof.
      const out = (p: Spot, z: number): Point3 => { const n: Spot = [(a[0] + b[0]) / 2 / H, (a[1] + b[1]) / 2 / H]; return [p[0] + n[0] * 0.25, p[1] + n[1] * 0.25, z]; };
      const from = (high - 13) % MODULE + 13;
      for (let z = high; z > from - 1; z -= MODULE) {
        shape.beam(out(a, z), out(b, z), 1.5, "white");
        const low = z - MODULE;
        if (low > 12) shape.beam(out(a, low), out(b, z), 1.5, "white").beam(out(b, low), out(a, z), 1.5, "white");
      }
      for (const p of [a, b]) shape.beam([...p, 13], [...p, high], 1.7, "white").beam([...p, high], [0, 0, high + SLOPE], 1.4, "white");
    });
    // Where a shaft stands above its neighbour its inner sides carry crosses too.
    for (const [corner, low] of [[corners[0], heights[3]], [corners[1], heights[1]]] as const) for (let z = 283; z - MODULE > low - 1; z -= MODULE) shape.beam([...corner, z - MODULE], [0, 0, z], 1.3, "white");
    for (const x of [-4, 4]) shape.lathe([[0.95, 300], [0.8, 338], [0.45, 339], [0.12, 367]], 8, "white", x, -6);
  },
};

/** A slender shaft that steps in near the top, under a crown of curved fins. */
const ifc: Landmark = {
  name: "Two International Finance Centre", at: [-280, 33], heading: 32.5, clears: 9, height: 412,
  build(shape) {
    const plan = cutSquare(28.5, 7);
    shape.look = facadeLook("fins", 1);
    const parts: readonly (readonly [number, number, number])[] = [[0, 24, 1.05], [24, 118, 1], [122, 208, 1], [212, 298, 0.985], [302, 346, 0.95], [346, 370, 0.89], [370, 386, 0.82]];
    for (const [low, high, size] of parts) shape.prism(scaled(plan, size), low, high, low ? "paleGlass" : "glaze", { roof: "steel" });
    for (const z of [118, 208, 298]) shape.prism(scaled(plan, 0.975), z, z + 4, "slate", { roof: null });
    for (const [z, size] of [[24, 1.06], [346, 0.955], [370, 0.895], [386, 0.825]]) shape.prism(scaled(plan, size), z - 1, z + 0.6, "white", { floor: true });
    shape.prism(scaled(plan, 0.7), 386, 396, "lamp", { roof: "slate" });
    // The crown: fins lean out, then in, like fingertips.
    for (const turn of steps(4)) for (const i of steps(9)) {
      const u = (i - 4) * 4.6, tall = 412 - Math.abs(i - 4) * 1.5, c = Math.cos(turn * Math.PI / 2), s = Math.sin(turn * Math.PI / 2);
      const at = (d: number, z: number, side = 1): Point3 => { const v = u * side; return [d * c - v * s, d * s + v * c, z]; };
      shape.cable([at(23.8, 370), at(24.4, 388), at(22.6, 402, 0.94), at(18.6, tall, 0.86)], 1.5, "white");
    }
    // Upright ribs from the ground to the first step.
    for (const turn of steps(4)) for (const u of [-14, 0, 14]) { const c = Math.cos(turn * Math.PI / 2), s = Math.sin(turn * Math.PI / 2), d = 28.7; shape.beam([d * c - u * s, d * s + u * c, 24], [d * 0.985 * c - u * s, d * 0.985 * s + u * c, 298], 0.8, "white"); }
  },
};

/** Four glass walls that spread at the foot like scales and rise past the roof at the top. */
const icc: Landmark = {
  name: "International Commerce Centre", at: [-183, 2035], heading: 43, clears: 48, height: 484,
  build(shape) {
    const plan = cutSquare(33, 5.5);
    const levels: readonly (readonly [number, number])[] = [[0, 1.04], [110, 1.02], [116, 1.02], [228, 1], [234, 1], [346, 0.985], [352, 0.985], [440, 0.95], [462, 0.935]];
    const ring = ([z, size]: readonly [number, number]) => scaled(plan, size).map(([x, y]): Point3 => [x, y, z]);
    shape.look = facadeLook("bands", 2);
    for (const i of steps(levels.length - 1)) shape.loft(ring(levels[i]), ring(levels[i + 1]), levels[i + 1][0] - levels[i][0] < 10 ? "slate" : "glass");
    shape.face(ring(levels.at(-1)!), "slate");
    const turned = (turn: number) => { const c = Math.cos(turn * Math.PI / 2), s = Math.sin(turn * Math.PI / 2); return (d: number, u: number, z: number): Point3 => [d * c - u * s, d * s + u * c, z]; };
    for (const turn of steps(4)) {
      const at = turned(turn);
      // The skirt sweeps out over the entrances.
      const sweep: readonly (readonly [number, number, number])[] = [[34.2, 27, 62], [35.6, 28, 40], [39, 30, 24], [45, 33, 13], [52, 36, 8]];
      for (const i of steps(sweep.length - 1)) { const [d, w, z] = sweep[i], [e, v, y] = sweep[i + 1]; shape.sheet([at(e, -v, y), at(e, v, y), at(d, w, z)], "glaze").sheet([at(e, -v, y), at(d, w, z), at(d, -w, z)], "glaze"); }
      for (const u of [-30, -10, 10, 30]) shape.beam(at(50, u, 0), at(50, u, 8.4), 0.9, "steel");
      // The screen above the roof, higher in the middle.
      const base = 33 * 0.955, top = 33 * 0.93, high = turn % 2 ? 478 : 484;
      const screen: Point3[] = [at(base, -26, 436), at(base, 26, 436), at(top, 25, high), at(top, -25, high)];
      shape.sheet(screen, "glaze"); shape.beam(screen[3], screen[2], 0.9, "lamp");
      for (const u of [-25, -12.5, 0, 12.5, 25]) shape.beam(at(base + 0.2, u, 436), at(top + 0.2, u, high), 0.5, "steel");
      for (const u of [-27, 27]) shape.beam(at(33.9, u, 62), at(33 * 0.955, u, 436), 0.9, "steel");
    }
  },
};

/** A three-sided tower with cut corners, a golden pyramid and a mast whose lights tell the time. */
const centralPlaza: Landmark = {
  name: "Central Plaza", at: [1200, -557.7], heading: 0, clears: 12, height: 374,
  build(shape) {
    const plan = (radius: number, cut = 14): Spot[] => steps(3).flatMap((i): Spot[] => [-cut, cut].map((d): Spot => { const a = (95 + 120 * i + d) * Math.PI / 180; return [radius * Math.cos(a), radius * Math.sin(a)]; }));
    shape.look = facadeLook("grid", 5);
    shape.prism(plan(38), 0, 30, "granite").prism(plan(34), 30, 262, "glass", { roof: "slate" });
    for (const z of [30, 146, 262]) shape.prism(plan(34.7), z, z + 2.4, "gold", { floor: true });
    shape.prism(plan(29.5), 264, 274, "glaze", { roof: "slate" }).prism(plan(27), 274, 280, "gold", { floor: true });
    // The roof, and strips of light under it.
    shape.prism(plan(25), 280, 309, "gold", { top: 0.08 });
    for (const [x, y] of plan(34.6)) shape.beam([x, y, 32], [x, y, 262], 1.1, "gold");
    for (const z of [283, 288, 293, 298]) { const size = 25.6 * (1 - 0.92 * (z - 280) / 29); shape.prism(plan(size), z, z + 1.4, "lamp", { floor: true }); }
    shape.lathe([[1.9, 306], [1.6, 334], [0.9, 335], [0.7, 356], [0.12, 374]], 8, "white");
  },
};

/** The new wing on its island: a hall of glass under roofs like the wings of a seabird, one above the other. */
const conventionCentre: Landmark = {
  name: "Hong Kong Convention and Exhibition Centre", at: [1135, -160], heading: 0, height: 47,
  clears: [[1040, -230], [1060, -258], [1104, -308], [1180, -304], [1226, -210], [1190, -90], [1140, -28], [1085, -60]],
  build(shape) {
    const hall: Spot[] = [[-82, -68], [-70, -92], [-34, -132], [38, -132], [58, -114], [78, -62], [80, -20], [66, 30], [36, 74], [8, 112], [-10, 118], [-28, 108], [-50, 72], [-72, 20], [-82, -30]];
    shape.look = facadeLook("fins", 2);
    shape.prism(hall, 0, 9, "granite").prism(scaled(hall, 0.96), 9, 21, "glass", { roof: "steel" }).prism(scaled(hall, 0.985), 20.4, 21.6, "white", { floor: true });
    // Each roof: a ridge along the middle, falling to either side and lifting again at the tips; its front edge pulled out to a point.
    const wing = (half: number, back: number, front: number, high: number, drop: number, point: number) => {
      const ACROSS = 16, ALONG = 7;
      const at = (i: number, k: number, down = 0): Point3 => {
        const u = i / ACROSS * 2 - 1, v = k / ALONG, x = u * half * (1 - 0.16 * v * v), y = back + (front - back) * v + point * (1 - Math.abs(u)) ** 1.4 * v - 10 * u * u * (1 - v);
        return [x, y, high - drop * Math.sin(Math.min(1, Math.abs(u) * 1.18) * Math.PI / 2) ** 1.6 + (Math.abs(u) > 0.8 ? (Math.abs(u) - 0.8) * 10 : 0) + 3.2 * v - down];
      };
      for (const i of steps(ACROSS)) for (const k of steps(ALONG)) for (const tri of [[[i, k], [i + 1, k], [i + 1, k + 1]], [[i, k], [i + 1, k + 1], [i, k + 1]]]) {
        shape.face(tri.map(([a, b]) => at(a, b)), "white").face(tri.map(([a, b]) => at(a, b, 1.1)).reverse(), "steel");
      }
      for (const i of steps(ACROSS)) {
        const a = at(i, ALONG), b = at(i + 1, ALONG), c = at(i + 1, ALONG, 1.1), d = at(i, ALONG, 1.1);
        for (const tri of [[b, a, d], [b, d, c]]) shape.sheet(tri, "steel");
        // Glass under the front edge down to the hall.
        const inner = (p: Point3, z: number): Point3 => [p[0] * 0.9, p[1] - 9, z];
        shape.sheet([inner(b, 21), inner(a, 21), inner(a, Math.max(22, a[2] - 1.4))], "glaze").sheet([inner(b, 21), inner(a, Math.max(22, a[2] - 1.4)), inner(b, Math.max(22, b[2] - 1.4))], "glaze");
      }
      // Seams.
      for (let i = 2; i < ACROSS; i += 2) shape.cable(steps(ALONG + 1).map((k) => { const [x, y, z] = at(i, k); return [x, y, z + 0.1] as Point3; }), 0.4, "steel");
    };
    wing(92, -138, 4, 33, 9, 22); wing(68, -84, 56, 38.5, 9, 28); wing(42, -30, 92, 43.5, 9, 30);
  },
};

/** HSBC's headquarters: three slabs side by side, each a different height, hung from eight steel masts by trusses like coat hangers. */
const hsbc: Landmark = {
  name: "HSBC Main Building", at: [-253.8, -522.3], heading: 15, height: 179,
  clears: [[-300, -537], [-240, -568], [-211, -560], [-207, -502], [-268, -478], [-287, -487], [-293, -512]],
  build(shape) {
    const BAY = 16.6, HALF = 28, MAST = 17.6, HUNG = [40, 74, 106, 135, 160];
    // From the harbour side (+y) to the hill: how far each slab goes up its masts.
    const slabs = [{ y: BAY, top: 135 }, { y: 0, top: 179 }, { y: -BAY, top: 106 }];
    shape.look = facadeLook("bands", 3);
    for (const { y, top } of slabs) {
      // The plaza runs through under the slab; its belly is glass.
      const body = top > 170 ? 160 : top;
      shape.box(2 * HALF, BAY - 0.4, 11, body, "glass", 0, y, { floor: true, roof: "slate" });
      for (const z of HUNG) if (z <= body) shape.box(2 * HALF + 0.4, BAY, z - 7, z - 6.2, "steel", 0, y, { floor: true }).box(2 * HALF + 0.4, BAY, z - 0.6, z + 0.2, "steel", 0, y, { floor: true });
    }
    // The top of the middle slab: plant, a landing deck, cranes.
    shape.box(40, BAY - 3, 160, 171, "steel", 2, 0).box(16, 14, 171, 173, "slate", 6, 0).box(17, 15, 173, 173.8, "steel", 6, 0, { floor: true });
    for (const [x, y, z] of [[-19, 0, 171], [-20, BAY, 135], [20, BAY, 135], [19, -BAY, 106]]) shape.box(2.4, 2.4, z, z + 4.6, "white", x, y).beam([x - 6, y, z + 5], [x + 8, y, z + 6.6], 1, "white");
    // Masts: four tubes with rungs, at the four lines between and beside the slabs.
    const lines = [{ y: 1.5 * BAY, top: 137 }, { y: 0.5 * BAY, top: 179 }, { y: -0.5 * BAY, top: 176 }, { y: -1.5 * BAY, top: 108 }];
    for (const { y, top } of lines) for (const side of [-1, 1]) {
      const x = side * MAST;
      for (const [dx, dy] of [[-2.4, -1.2], [2.4, -1.2], [2.4, 1.2], [-2.4, 1.2]]) shape.prism(ringOutline(0.9, 6, x + dx, y + dy), 0, top, "steel");
      for (let z = 6; z < top; z += 4) shape.box(4.8, 0.5, z, z + 0.7, "steel", x, y + (y > 0 ? 1.4 : -1.4), { floor: true });
    }
    // The hangers, on the two outer faces and where a taller slab stands clear.
    const hangers = (y: number, from: number, to: number) => {
      for (const z of HUNG) if (z > from && z <= to) for (const side of [-1, 1]) {
        const x = side * MAST, bar = (a: number, za: number, b: number, zb: number, width = 1.6) => shape.beam([a, y, za], [b, y, zb], width, "steel");
        // Down from the mast to the middle and out to the end, and back up below.
        bar(x, z, 0, z - 6.6); bar(x, z, side * HALF, z - 6.6);
        bar(x, z - 13, 0, z - 6.6); bar(x, z - 13, side * HALF, z - 6.6);
        bar(side * HALF, z - 6.6, 0, z - 6.6, 1);
      }
      for (const z of HUNG) if (z > from && z <= to) {
        const low = Math.max(11, (HUNG[HUNG.indexOf(z) - 1] ?? 11));
        for (const x of [-HALF, 0, HALF]) shape.beam([x, y, low], [x, y, z - 6.6], 0.7, "steel");
      }
    };
    hangers(1.5 * BAY + 0.6, 0, 135); hangers(0.5 * BAY + 1.4, 135, 160); hangers(-1.5 * BAY - 0.6, 0, 106); hangers(-0.5 * BAY - 1.4, 106, 160);
    // Stairs and lifts in glass and grey towers at the ends.
    for (const [x, y, top, wide] of [[-HALF - 3, BAY, 139, 6], [-HALF - 3, 0, 166, 6], [-HALF - 3, -BAY, 110, 6], [HALF + 3, BAY, 110, 6], [HALF + 3, 0, 164, 6], [HALF + 3, -BAY, 78, 6]]) {
      shape.box(wide, 9, 3, top, "paleGlass", x, y, { floor: true, roof: "steel" });
      for (let z = 14; z < top; z += 12) shape.box(wide + 0.5, 9.5, z, z + 0.7, "steel", x, y, { floor: true });
    }
    // The sun scoop on the side to the hill, escalators into the belly, light under it.
    shape.box(30, 0.8, 44, 46, "glaze", 0, -1.5 * BAY - 3, { floor: true }).box(44, 30, 10.2, 11, "lamp", 0, 0, { floor: true });
    shape.beam([-6, -6, 0.8], [-2, 6, 10.6], 1.5, "steel").beam([6, 8, 0.8], [2, -4, 10.6], 1.5, "steel");
  },
};

/** The last of the Kowloon railway terminus: a tower of red brick with granite corners, a clock on each side, an open lantern under a small dome. */
const clockTower: Landmark = {
  name: "Clock Tower, Tsim Sha Tsui", at: [777, 951.5], heading: 130, clears: 6, height: 51,
  build(shape) {
    shape.box(9.4, 9.4, 0, 1.2, "granite").box(8.4, 8.4, 1.2, 5.4, "marble").box(9, 9, 5.4, 6.2, "marble", 0, 0, { floor: true });
    shape.box(7, 7, 6.2, 27, "brick", 0, 0, { roof: null });
    for (let turn = 0; turn < 4; turn++) {
      const side = new Shape();
      // The corners, block upon block; slits of windows between white bands.
      for (let z = 6.2, k = 0; z < 26.6; z += 1.7, k++) for (const s of [-1, 1]) side.box(k % 2 ? 1.5 : 1.1, 0.3, z, z + 1.5, "marble", s * (3.55 - (k % 2 ? 0.75 : 0.55)), 3.55, { floor: true });
      for (const z of [11, 17.5]) side.box(7.5, 0.5, z, z + 0.5, "marble", 0, 3.55, { floor: true });
      for (const z of [7.6, 12.6, 19.2]) side.box(1.7, 0.2, z, z + 3.6, "marble", 0, 3.55, { floor: true }).box(1, 0.2, z + 0.4, z + 3.1, "iron", 0, 3.65, { floor: true });
      side.box(2, 0.3, 1.3, 4.6, "iron", 0, 4.2);
      // The clock under its own little gable.
      side.box(5, 0.5, 27.4, 32.6, "marble", 0, 3.75, { floor: true }).gable(5.6, 1.2, 32.6, 34.4, "marble", "y", 0, 3.6);
      const disc = (r: number, y: number, surface: "iron" | "lamp") => side.face(ringOutline(r, 20).map(([a, z]): Point3 => [-a, y, 30 + z]), surface);
      disc(1.95, 4.08, "iron"); disc(1.7, 4.16, "lamp");
      side.beam([0, 4.22, 30], [0.75, 4.22, 30.5], 0.2, "iron").beam([0, 4.24, 30], [-1.15, 4.24, 30.7], 0.15, "iron");
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; side.beam([1.35 * Math.cos(a), 4.18, 30 + 1.35 * Math.sin(a)], [1.6 * Math.cos(a), 4.18, 30 + 1.6 * Math.sin(a)], 0.12, "iron"); }
      shape.add(side, 0, 0, 0, turn * 90);
    }
    shape.box(8.4, 8.4, 26.6, 27.4, "marble", 0, 0, { floor: true }).box(7.2, 7.2, 27.4, 32.8, "brick").box(8.2, 8.2, 32.8, 33.6, "marble", 0, 0, { floor: true });
    for (const [x, y] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) shape.box(1.3, 1.3, 27.4, 34.4, "marble", 3.4 * x, 3.4 * y).lathe([[0.7, 34.4], [0.6, 35], [0.05, 35.6]], 8, "marble", 3.4 * x, 3.4 * y);
    // Eight columns around the bells, the dome, the rod.
    shape.lathe([[3.3, 33.6], [3.3, 35], [2.7, 35.1]], 8, "marble", 0, 0, 22.5).lathe([[1.3, 35.1], [1.3, 39.4]], 8, "iron", 0, 0, 22.5);
    for (const [x, y] of ringOutline(2.4, 8, 0, 0, 22.5)) shape.columns([x, y], [x, y], 1, 35, 39.2, 0.36, "marble", 6);
    shape.prism(ringOutline(3.2, 8, 0, 0, 22.5), 39.2, 40.1, "marble", { floor: true }).dome(2.75, 40.1, 2.9, 16, "marble", 0, 0, 5);
    shape.lathe([[0.7, 42.8], [0.7, 44], [0.9, 44.1], [0.1, 44.8], [0.1, 51]], 8, "marble");
  },
};

/** A pale slab with nothing but round windows, 1,750 of them; here one ring stands for each. */
const jardineHouse: Landmark = {
  name: "Jardine House", at: [-293.4, -221.3], heading: 31.6, clears: 25, height: 178.5,
  build(shape) {
    const X = 25.3, Y = 16.2, LOW = 11, TOP = 168, FLOORS = 44, STEP = (TOP - 4 - LOW) / FLOORS;
    shape.box(2 * X - 5, 2 * Y - 5, 0, LOW, "glaze", 0, 0, { roof: null }).box(2 * X, 2 * Y, LOW, TOP, "white", 0, 0, { floor: true, roof: "granite" });
    for (const [wide, deep, turn, count] of [[X, Y, 0, 15], [Y, X, 90, 9], [X, Y, 180, 15], [Y, X, 270, 9]] as const) {
      const side = new Shape(), step = (2 * wide - 3) / count;
      for (let floor = 0; floor < FLOORS; floor++) for (let i = 0; i < count; i++) {
        const x = step * (i - (count - 1) / 2), z = LOW + 2 + STEP * (floor + 0.5);
        side.face(ringOutline(1.32, 8, 0, 0, 22.5).map(([a, h]): Point3 => [x - a, deep + 0.2, z + h]), "slate");
      }
      // Legs that part at the foot, corner posts, the blind band at the top.
      for (let i = 0; i <= 4; i++) { const x = (2 * wide - 3) * (i / 4 - 0.5); side.box(2, 2, 0, LOW, "white", x, deep - 1.1, { roof: null }); }
      for (const s of [-1, 1]) side.box(0.9, 0.9, LOW, TOP + 1, "white", s * (wide - 0.3), deep - 0.1);
      side.box(2 * wide, 0.5, TOP - 1.2, TOP + 1, "marble", 0, deep + 0.05, { floor: true });
      shape.add(side, 0, 0, 0, turn);
    }
    // The roof house, sloping in on all sides.
    shape.box(43, 26, TOP, TOP + 9, "white", 0, 0, { top: 0.62, roof: "granite" }).box(12, 8, TOP + 9, 178.5, "steel");
  },
};

export const hongKong: readonly Landmark[] = [bankOfChina, ifc, icc, centralPlaza, conventionCentre, hsbc, clockTower, jardineHouse];
