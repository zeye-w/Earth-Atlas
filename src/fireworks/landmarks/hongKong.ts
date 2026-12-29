import type { Point3 } from "../cityMesh.ts";
import { facadeLook, ringOutline, type Landmark, type Shape } from "./shape.ts";

type Spot = [number, number];
const both = [-1, 1] as const;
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
        return [x, y, high - drop * Math.sin(Math.min(1, Math.abs(u) * 1.18) * Math.PI / 2) ** 1.6 + (Math.abs(u) > 0.8 ? (Math.abs(u) - 0.8) * 12 : 0) + 3.2 * v - down];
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
    wing(92, -138, -8, 41, 15, 26); wing(66, -70, 52, 43, 15, 30); wing(40, 10, 92, 44, 14, 32);
    for (const side of both) for (const y of [-90, -55, -20]) shape.beam([side * 74, y, 9], [side * 82, y, 27], 0.9, "steel");
  },
};

export const hongKong: readonly Landmark[] = [bankOfChina, ifc, icc, centralPlaza, conventionCentre];
