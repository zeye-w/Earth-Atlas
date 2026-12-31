import earcut from "earcut";
import type { Point3 } from "../cityMesh.ts";
import { boxOutline, facadeLook, ringOutline, Shape, type Landmark, type Surface } from "./shape.ts";

type Spot = readonly [number, number];
const both = [-1, 1] as const;
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Points of a landmark's own frame in the city's. */
const inCity = ([x, y]: Spot, heading: number, outline: readonly Spot[]): Spot[] => { const c = Math.cos(heading * Math.PI / 180), s = Math.sin(heading * Math.PI / 180); return outline.map(([a, b]) => [x + a * c + b * s, y - a * s + b * c]); };
/** And back. */
const fromCity = ([x, y]: Spot, heading: number, outline: readonly Spot[]): [number, number][] => { const c = Math.cos(heading * Math.PI / 180), s = Math.sin(heading * Math.PI / 180); return outline.map(([a, b]) => [(a - x) * c - (b - y) * s, (a - x) * s + (b - y) * c]); };

/** A pointed window or doorway on a wall that faces `out` along x or y; `middle` and `wide` along the wall. */
function lancet(shape: Shape, axis: "x" | "y", out: number, wall: number, middle: number, wide: number, low: number, high: number, surface: Surface): void {
  const h = wide / 2, spring = high - wide * 0.9, line: Spot[] = [[-h, low], [h, low], [h, spring], [h * 0.62, mix(spring, high, 0.62)], [0, high], [-h * 0.62, mix(spring, high, 0.62)], [-h, spring]];
  shape.face(line.map(([u, z]): Point3 => axis === "y" ? [middle - u * out, wall, z] : [wall, middle + u * out, z]), surface);
}
/** A square turret with a pointed cap. */
const pinnacle = (shape: Shape, x: number, y: number, low: number, shaft: number, tip: number, radius: number, surface: Surface, cap: Surface = surface) =>
  shape.lathe([[radius, low], [radius, shaft], [radius * 1.25, shaft + 0.3], [0.05, tip]], 4, surface, x, y, 45).lathe([[radius * 1.05, shaft + 0.4], [0.04, tip + 0.1]], 4, cap, x, y, 45);

/* --------------------------------------------------------------- Town Hall */

const HALL: Spot = [285.2, 261], HALL_HEADING = 294;
/** Its wings round the triangle, as mapped: four corners, ridge height. */
const WINGS: readonly (readonly [readonly Spot[], number])[] = [
  [[[308.5, 288], [297, 293], [269.5, 231.5], [281, 226]], 30], [[[299.5, 240.5], [328.5, 228], [335.5, 243], [306, 256.5]], 31],
  [[[352.5, 215], [330.5, 219], [329, 209.5], [351, 206]], 29], [[[304.5, 223.5], [302.5, 212], [328.5, 207.5], [330.5, 219]], 30], [[[283, 227], [281, 218], [303, 214.5], [304.5, 223.5]], 29],
  [[[366, 237], [352, 252], [345, 245], [359, 230.5]], 29], [[[345, 245], [353.5, 253], [337, 270.5], [328.5, 262.5]], 32], [[[313, 279.5], [328.5, 262.5], [336, 269.5], [320.5, 286]], 28],
];
/** Pavilions at the corners, under steep roofs. */
const PAVILIONS: readonly (readonly [readonly Spot[], number])[] = [
  [[[282.5, 225.5], [269.5, 231.5], [264.5, 220.5], [274, 215.5], [280.5, 215]], 34], [[[308.5, 288], [314.5, 294.5], [308, 301.5], [301, 302], [297, 293]], 34],
  [[[351, 206], [362.5, 201], [374, 214], [366, 226], [352.5, 215]], 33],
];
const counterClockwise = (outline: [number, number][]): [number, number][] => outline.reduce((sum, [x, y], i) => { const [a, b] = outline[(i + 1) % outline.length]; return sum + x * b - a * y; }, 0) < 0 ? [...outline].reverse() : outline;

/** Gothic Revival round a triangular court: wings under slate, corner pavilions, and the clock tower over the entrance. */
const townHall: Landmark = {
  name: "Manchester Town Hall", at: HALL, heading: HALL_HEADING, height: 85.5,
  clears: [[258, 220], [281, 212], [350, 200], [364, 199], [376, 214], [318, 290], [300, 306], [292, 298]],
  build(shape) {
    const STONE: Surface = "limestone", local = (outline: readonly Spot[]) => counterClockwise(fromCity(HALL, HALL_HEADING, outline));
    // The court's low roofs between the wings.
    shape.look = facadeLook("grid", 2);
    const inner = local([[313, 279.5], [281, 226], [362, 214], [366, 222]]);
    shape.prism(inner, 0, 19, "stoneWindows", { roof: "slate" });
    for (const [outline, top] of WINGS) {
      let q = local(outline);
      if (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) < Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])) q = [...q.slice(1), q[0]];
      const eaves = top - 8.5, at = ([x, y]: Spot, z: number): Point3 => [x, y, z], half = (a: Spot, b: Spot): Spot => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], a = half(q[0], q[3]), b = half(q[1], q[2]);
      shape.prism(q, 0, eaves, "stoneWindows", { roof: null });
      shape.prism(q, eaves - 0.9, eaves, STONE, { roof: null, top: 1.012 });
      shape.face([at(q[0], eaves), at(q[1], eaves), at(b, top), at(a, top)], "slate").face([at(q[2], eaves), at(q[3], eaves), at(a, top), at(b, top)], "slate");
      shape.face([at(q[1], eaves), at(q[2], eaves), at(b, top)], STONE).face([at(q[3], eaves), at(q[0], eaves), at(a, top)], STONE);
      // Dormers under their own gables, and chimney stacks along the ridge.
      const long = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), count = Math.max(1, Math.round(long / 8.5));
      for (const [from, to] of [[q[0], q[1]], [q[2], q[3]]] as const) for (const i of steps(count)) {
        const t = (i + 0.5) / count, turn = Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI, dormer = new Shape();
        dormer.box(2.6, 2.4, 0, 3, STONE, 0, 1.25).gable(2.9, 3.6, 3, 5.4, "slate", "y", 0, 1.7, STONE);
        lancet(dormer, "y", -1, -0.02, 0, 1.3, 0.6, 3.1, "iron");
        shape.add(dormer, mix(from[0], to[0], t), mix(from[1], to[1], t), eaves - 0.3, turn);
      }
      for (const i of steps(Math.max(1, Math.round(long / 20)))) { const t = (i + 0.5) / Math.max(1, Math.round(long / 20)), x = mix(a[0], b[0], t), y = mix(a[1], b[1], t); shape.box(1.5, 2.6, top - 2, top + 3.6, STONE, x, y).box(1.9, 3, top + 3.6, top + 4.1, STONE, x, y); }
    }
    for (const [outline, top] of PAVILIONS) {
      const q = local(outline), eaves = top - 11, mx = q.reduce((s, p) => s + p[0], 0) / q.length, my = q.reduce((s, p) => s + p[1], 0) / q.length;
      shape.prism(q, 0, eaves, "stoneWindows", { roof: null }).prism(q, eaves - 1, eaves, STONE, { top: 1.03 }).prism(q, eaves, top, "slate", { top: 0.22 });
      shape.lathe([[0.5, top], [0.35, top + 1.2], [0.04, top + 5]], 6, "slate", mx, my);
      for (const [x, y] of q) pinnacle(shape, mix(x, mx, 0.05), mix(y, my, 0.05), eaves - 3, eaves + 3, eaves + 7.5, 0.7, STONE, "slate");
    }
    // The tower. Its porch looks at Albert Square.
    const H = 5.7;
    shape.box(2 * H + 1.6, 2 * H + 1.6, 0, 22, STONE).box(2 * H + 0.6, 2 * H + 0.6, 22, 24, STONE).box(2 * H, 2 * H, 24, 57, STONE);
    for (const x of both) for (const y of both) {
      shape.lathe([[1.5, 0], [1.5, 24], [1.25, 25], [1.25, 57], [1.6, 58], [1.6, 60], [0.05, 69]], 8, STONE, x * (H - 0.1), y * (H - 0.1), 22.5);
      shape.lathe([[1.66, 60.1], [0.05, 69.3]], 8, "slate", x * (H - 0.1), y * (H - 0.1), 22.5);
    }
    for (const axis of ["x", "y"] as const) for (const out of both) {
      const wall = out * (H + 0.05), front = out * (H + 0.85);
      if (axis === "y" && out > 0) { lancet(shape, axis, out, front, 0, 4.4, 0, 9.4, "iron"); lancet(shape, axis, out, front + 0.05, 0, 3.4, 0, 8.4, "lamp"); }
      for (const u of [-2.6, 0, 2.6]) lancet(shape, axis, out, front, u, 1.2, 12.5, 18.6, "iron");
      for (const u of [-1.7, 1.7]) lancet(shape, axis, out, wall, u, 1.3, 27, 33.5, "iron");
      // The belfry's tall louvred openings.
      for (const u of [-2.1, 2.1]) { lancet(shape, axis, out, wall + out * 0.02, u, 2.9, 36.2, 47.4, STONE); lancet(shape, axis, out, wall + out * 0.05, u, 2.2, 36.8, 46.6, "iron"); for (const z of [38.6, 40.4, 42.2, 44]) { const p = (v: number): Point3 => axis === "y" ? [v, wall + out * 0.12, z] : [wall + out * 0.12, v, z]; shape.beam(p(u - 1), p(u + 1), 0.28, "slate"); } }
      // Dials: gilt rim, lit face, black hands.
      const dial = (radius: number, off: number, surface: Surface) => shape.face(ringOutline(radius, 24).map(([u, v]): Point3 => axis === "y" ? [-u * out, wall + out * off, 52.6 + v] : [wall + out * off, u * out, 52.6 + v]), surface);
      dial(2.7, 0.06, "gold"); dial(2.4, 0.12, "lamp");
      const p = (u: number, v: number): Point3 => axis === "y" ? [-u * out, wall + out * 0.24, 52.6 + v] : [wall + out * 0.24, u * out, 52.6 + v];
      shape.beam(p(0, 0), p(0.9, 1), 0.3, "iron").beam(p(0, 0), p(-1.1, 1.7), 0.2, "iron");
      // A gable over each dial.
      const g = (u: number, z: number, d: number): Point3 => axis === "y" ? [-u * out, out * (H + d), z] : [out * (H + d), u * out, z];
      shape.face([g(-3.2, 57, 0.3), g(3.2, 57, 0.3), g(0, 63, 0.3)], STONE).face([g(3.2, 57, 0.3), g(3.2, 57, -3), g(0, 63, -3), g(0, 63, 0.3)], "slate").face([g(-3.2, 57, -3), g(-3.2, 57, 0.3), g(0, 63, 0.3), g(0, 63, -3)], "slate");
    }
    for (const z of [35, 48.6, 57]) shape.prism(boxOutline(2 * H + 0.9, 2 * H + 0.9), z - 0.5, z, STONE, { floor: true });
    // An eight-sided lantern and the spire, with a golden ball on top.
    shape.lathe([[4.6, 57], [4.4, 65.5], [4.9, 66], [4.9, 66.6]], 8, STONE, 0, 0, 22.5);
    for (const i of steps(8)) { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), q = (u: number, z: number): Point3 => [c * 4.32 - s * u, s * 4.32 + c * u, z]; shape.face([q(-0.8, 59), q(0.8, 59), q(0.8, 63.4), q(0, 64.8), q(-0.8, 63.4)], "iron"); }
    shape.lathe([[4.7, 66.6], [0.35, 83]], 8, "slate", 0, 0, 22.5).lathe([[0.1, 82.6], [0.75, 83.4], [0.75, 83.9], [0.12, 84.6], [0.06, 85.5]], 8, "gold");
  },
};

/* --------------------------------------------------------- Central Library */

/** A Portland-stone rotunda after the Pantheon: rusticated below, a ring of columns above, a low dome behind an attic, and a portico to St Peter's Square. */
const centralLibrary: Landmark = {
  name: "Manchester Central Library", at: [285, 126.5], heading: 129, clears: [[250, 90], [300, 90], [312, 88], [330, 108], [318, 120], [319, 135], [300, 157], [270, 158], [250, 140]], height: 33,
  build(shape) {
    const STONE: Surface = "marble", SIDES = 64, R = 31.4;
    shape.lathe([[R + 0.5, 0], [R + 0.5, 1.4], [R, 1.5], [R, 12.4], [R + 0.7, 12.6], [R + 0.7, 13.4], [R - 2.6, 13.5]], SIDES, STONE);
    // Behind the columns the wall lies back, with tall windows.
    shape.lathe([[R - 2.6, 13.4], [R - 2.6, 23.2]], SIDES, STONE).lathe([[R - 0.2, 23], [R + 0.6, 23.4], [R + 0.8, 25.2], [R - 0.4, 25.4], [R - 3.4, 25.5]], SIDES, STONE);
    shape.face(ringOutline(R - 0.2, SIDES).reverse().map(([x, y]): Point3 => [x, y, 23]), STONE);
    const around = (count: number, radius: number, wide: number, low: number, high: number, surface: Surface, skip = 0) => { for (const i of steps(count)) { const a = (i + 0.5) / count * 2 * Math.PI; if (skip && Math.abs(((a - Math.PI / 2 + Math.PI) % (2 * Math.PI)) - Math.PI) < skip) continue; const c = Math.cos(a), s = Math.sin(a), h = wide / 2, p = (u: number, z: number): Point3 => [c * radius - s * u, s * radius + c * u, z]; shape.face([p(-h, low), p(h, low), p(h, high), p(-h, high)], surface); } };
    around(32, R + 0.02, 1.7, 2.6, 5.6, "glaze", 0.4); around(32, R + 0.02, 1.7, 7.2, 10.8, "glaze", 0.4); around(32, R - 2.52, 2, 14.6, 21.6, "glaze");
    for (const i of steps(64)) { const a = i / 64 * 2 * Math.PI; shape.prism(ringOutline(0.62, 8, Math.cos(a) * (R - 0.8), Math.sin(a) * (R - 0.8)), 13.4, 23.1, STONE, { roof: null, top: 0.86 }); }
    // Attic and dome of lead, with a glazed eye.
    shape.lathe([[R - 3.4, 25.4], [R - 3.4, 28.4], [R - 3, 28.6], [R - 3, 29.1], [R - 5, 29.2]], SIDES, STONE);
    shape.lathe([[R - 4.9, 29], [22, 30.6], [17, 31.8], [11, 32.5], [6, 32.8]], 48, "slate").lathe([[6, 32.7], [5.6, 33.2], [0.1, 34]], 24, "glaze");
    // The portico: six columns and a plain attic instead of a pediment.
    const front = R + 8.4;
    shape.box(24, 11, 0, 1.6, STONE, 0, front - 5).box(26, 2, 0, 0.8, STONE, 0, front + 1.2);
    shape.box(23, 6, 1.6, 15.4, STONE, 0, R - 0.6);
    shape.columns([-9.8, front - 0.9], [9.8, front - 0.9], 6, 1.6, 15.2, 0.95, STONE, 14); shape.columns([-9.8, front - 4.4], [9.8, front - 4.4], 2, 1.6, 15.2, 0.95, STONE, 14);
    shape.box(23, 10.4, 15.2, 18, STONE, 0, front - 5.2, { floor: true }).box(24.2, 11.6, 18, 18.7, STONE, 0, front - 5.2, { floor: true }).box(22, 9.4, 18.7, 21, STONE, 0, front - 5.4);
    for (const u of [-5.8, 0, 5.8]) shape.face([[u + 1.3, R + 2.45, 1.6], [u - 1.3, R + 2.45, 1.6], [u - 1.3, R + 2.45, 8], [u + 1.3, R + 2.45, 8]], "lamp");
  },
};

/* ------------------------------------------------------------------ Towers */

/** A slab ten times as high as it is deep: the flats above the 23rd floor lean four metres out over the hotel, and the glass of the south side runs on as a blade. */
const beetham: Landmark = {
  name: "Beetham Tower", at: [-88.4, -166.7], heading: 18.3, clears: 11, height: 169,
  build(shape) {
    const W = 44.8, D = 16.3, OUT = 4, STEP = 72;
    shape.look = facadeLook("grid", 1);
    shape.box(W, D, 0, STEP, "glass", 0, 0, { roof: null });
    shape.look = facadeLook("fins", 2);
    shape.box(W, D + OUT, STEP + 3.4, 155.6, "paleGlass", 0, OUT / 2, { roof: "slate" });
    // Slabs of the hotel's floors, and the fins of the flats.
    for (const z of steps(11)) shape.box(W + 0.35, D + 0.35, 6 + z * 6, 6.35 + z * 6, "steel", 0, 0, { floor: true });
    for (const out of both) for (const i of steps(14)) { const x = mix(-W / 2, W / 2, (i + 0.5) / 14), y = out < 0 ? -D / 2 - 0.1 : D / 2 + OUT + 0.1; shape.beam([x, y, STEP + 4], [x, y, 155.6], 0.3, "white"); }
    // The bar between the two, all glass.
    shape.box(W - 0.6, D + OUT - 0.6, STEP, STEP + 3.4, "glaze", 0, OUT / 2, { floor: true }).box(W + 0.5, D + OUT + 0.5, STEP - 0.5, STEP, "steel", 0, OUT / 2, { floor: true }).box(W + 0.5, D + OUT + 0.5, STEP + 3.4, STEP + 3.9, "steel", 0, OUT / 2, { floor: true });
    shape.box(W - 8, D - 4, 155.6, 159, "slate", 0, 1);
    const y = -D / 2;
    shape.box(W, 0.5, 155, 168, "glaze", 0, y + 0.2, { floor: true });
    for (const i of steps(15)) shape.beam([mix(-W / 2, W / 2, i / 14), y + 0.8, 155.6], [mix(-W / 2, W / 2, i / 14), y + 0.8, 169], 0.32, "steel");
    for (const z of [158.5, 162, 165.5, 168.8]) shape.beam([-W / 2, y + 0.7, z], [W / 2, y + 0.7, z], 0.3, "steel");
    for (const x of both) for (const [a, b, d] of [[0, STEP, D / 2], [STEP + 3.9, 155.6, D / 2 + OUT]] as const) { shape.beam([x * W / 2, d, a], [x * W / 2, d, b], 0.5, "steel"); shape.beam([x * W / 2, y, a], [x * W / 2, y, b], 0.5, "steel"); }
  },
};

/** A tower of flats behind glass, over its mapped outline. */
function glassTower(name: string, outline: readonly Spot[], height: number, surface: "glass" | "paleGlass", look: number): Landmark {
  const at: Spot = [outline.reduce((s, p) => s + p[0], 0) / outline.length, outline.reduce((s, p) => s + p[1], 0) / outline.length], ring = counterClockwise(outline.map(([x, y]) => [x - at[0], y - at[1]]));
  return { name, at, heading: 0, clears: 6, height, build(shape) {
    shape.look = look;
    const loop = (z: number, by = 1): Point3[] => ring.map(([x, y]) => [x * by, y * by, z]), lid = (z: number, by: number, roof: Surface) => { const cut = earcut(ring.flat()), points = loop(z, by); for (let i = 0; i < cut.length; i += 3) { const [a, b, c] = [points[cut[i]], points[cut[i + 1]], points[cut[i + 2]]], up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0; shape.face(up ? [a, b, c] : [a, c, b], roof); } };
    shape.loft(loop(0, 0.96), loop(6.5, 0.96), "glaze").loft(loop(6.5), loop(height - 4), surface);
    // The glass stands above the roof; a dark plant storey half way up.
    shape.loft(loop(height - 4), loop(height), "glaze").loft([...loop(height - 4, 0.985)].reverse(), [...loop(height, 0.985)].reverse(), "steel");
    lid(height - 3.6, 0.985, "slate"); lid(height - 1, 0.5, "steel"); shape.loft(loop(height - 3.6, 0.5), loop(height - 1, 0.5), "steel");
    for (const z of [6.5, height * 0.52]) shape.loft(loop(z, 1.004), loop(z + 1.1, 1.004), "slate");
    if (ring.length < 14) for (const [x, y] of ring) shape.beam([x, y, 6.5], [x, y, height], 0.45, "steel");
  } };
}
const deansgateSquare: readonly Landmark[] = [
  glassTower("Deansgate Square South Tower", [[-179.5, -550], [-193.5, -556], [-183, -568.5], [-177.5, -584], [-165.5, -574.5], [-152, -568], [-161.5, -556.5], [-168, -541.5]], 200.5, "glass", facadeLook("grid", 4)),
  glassTower("Deansgate Square East Tower", [[-129, -520.5], [-144, -519], [-141.5, -533], [-141.5, -547], [-126.5, -544], [-112, -544], [-115, -531], [-115, -516.5]], 158, "glass", facadeLook("grid", 5)),
  glassTower("Deansgate Square West Tower", [[-237, -434.5], [-252, -441], [-242.5, -453], [-237.5, -467], [-224.5, -457.5], [-209, -451], [-218.5, -439], [-224, -425]], 140.5, "glass", facadeLook("grid", 6)),
  glassTower("Deansgate Square North Tower", [[-182, -494.5], [-197, -495.5], [-191.5, -510.5], [-189.5, -526], [-176, -522], [-161, -520.5], [-166, -506], [-169, -490.5]], 122, "glass", facadeLook("grid", 7)),
  glassTower("Three60", ringOutline(17.2, 28, -372.8, -613), 154, "paleGlass", facadeLook("bands", 1)),
  glassTower("The Blade", [[-441.5, -598], [-444, -604], [-437, -607.5], [-432, -613], [-424.5, -606], [-418, -597.5], [-411.5, -588], [-407.5, -578], [-414.5, -574.5], [-420.5, -570], [-426, -574.5], [-435, -584.5]], 154, "paleGlass", facadeLook("fins", 1)),
];

/* --------------------------------------------------------------- Cathedral */

/** Perpendicular Gothic: a square west tower, a very wide nave with double aisles, battlements and pinnacles all round. */
const cathedral: Landmark = {
  name: "Manchester Cathedral", at: [305, 914.5], heading: 0, clears: 12, height: 45,
  build(shape) {
    const S: Surface = "limestone";
    const parapet = (x0: number, x1: number, y0: number, y1: number, z: number, every = 4.6, tall = 3) => {
      for (const y of [y0, y1]) { for (let x = x0; x < x1 - 0.4; x += 1.5) shape.box(0.85, 0.4, z, z + 0.9, S, x + 0.6, y); for (let x = x0; x <= x1 + 0.1; x += every) pinnacle(shape, x, y, z - 1, z + 1.2, z + tall, 0.36, S); }
      for (const x of [x0, x1]) for (let y = y0; y < y1 - 0.4; y += 1.5) shape.box(0.4, 0.85, z, z + 0.9, S, x, y + 0.6);
    };
    // Aisles, nave with its clerestory, choir, Lady Chapel.
    shape.box(56, 34, 0, 10, S, 4, 0.5, { roof: "slate" }); parapet(-24, 32, -16.5, 17.5, 10);
    shape.box(57, 11, 10, 17.2, S, 4.5, 0.5, { roof: "slate" }); parapet(-24, 33, -5, 6, 17.2);
    shape.gable(57, 10.4, 17.2, 18.6, "slate", "x", 4.5, 0.5);
    shape.box(6, 8, 0, 8.4, S, 36, 1, { roof: "slate" }).box(6, 7, 0, 8, S, -14, 22, { roof: "slate" }).box(6, 7, 0, 8, S, -14, -19.5, { roof: "slate" });
    for (const i of steps(9)) for (const out of both) {
      const x = -20.5 + i * 6.1, wall = out < 0 ? -16.55 : 17.55;
      if (Math.abs(x + 14) > 3.2) lancet(shape, "y", out, wall, x, 3.2, 2.2, 8.6, "iron");
      lancet(shape, "y", out, out < 0 ? -5.05 : 6.05, x, 3.4, 11, 16.4, "iron");
      shape.box(0.8, 1.4, 0, 8.8, S, x + 3.05, wall + out * 0.6);
    }
    lancet(shape, "x", 1, 33.05, 0.5, 6, 9.6, 16.4, "iron"); for (const y of [-11, 12]) lancet(shape, "x", 1, 32.05, y, 4.6, 2.4, 8.8, "iron");
    // The tower, with its porch.
    const X = -30.5, H = 5.6;
    shape.box(2 * H, 2 * H, 0, 38.6, S, X, 0.7).box(5, 9, 0, 7.6, S, X - H - 2.2, 0.7, { roof: "slate" });
    lancet(shape, "x", -1, X - H - 4.75, 0.7, 3, 0, 5.4, "iron");
    for (const x of both) for (const y of both) { shape.box(1.7, 1.7, 0, 33, S, X + x * H, 0.7 + y * H); pinnacle(shape, X + x * (H - 0.1), 0.7 + y * (H - 0.1), 32, 40.6, 45, 0.6, S); }
    for (const z of [12.6, 23, 37.6]) shape.box(2 * H + 0.7, 2 * H + 0.7, z, z + 0.5, S, X, 0.7, { floor: true });
    for (const axis of ["x", "y"] as const) for (const out of both) {
      const wall = axis === "x" ? X + out * (H + 0.05) : 0.7 + out * (H + 0.05), middle = axis === "x" ? 0.7 : X;
      if (axis === "y" || out < 0) lancet(shape, axis, out, wall, middle, 4.2, 13.6, 21.8, "iron");
      for (const u of [-1.9, 1.9]) lancet(shape, axis, out, wall, middle + u, 2.3, 26.4, 35.6, "iron");
      for (const u of [-3.6, -2.1, -0.7, 0.7, 2.1, 3.6]) if (axis === "x") shape.box(0.4, 0.8, 38.6, 39.8, S, X + out * (H - 0.2), 0.7 + u); else shape.box(0.8, 0.4, 38.6, 39.8, S, X + u, 0.7 + out * (H - 0.2));
      for (const u of [-1.9, 1.9]) if (axis === "x") pinnacle(shape, X + out * (H - 0.1), 0.7 + u, 38.6, 40, 42.6, 0.34, S); else pinnacle(shape, X + u, 0.7 + out * (H - 0.1), 38.6, 40, 42.6, 0.34, S);
    }
  },
};

/* ------------------------------------------------------ Manchester Central */

const SHED: Spot = [97, -106], SHED_HEADING = 50.4;
/** The train shed of the old Central Station: one arch of 64 metres, glazed at both ends. */
const manchesterCentral: Landmark = {
  name: "Manchester Central", at: SHED, heading: SHED_HEADING, height: 28, clears: inCity(SHED, SHED_HEADING, [[-30, -78], [30, -78], [30, 78], [-30, 78]]),
  build(shape) {
    const HALF = 32, LONG = 79, FOOT = 6, TOP = 27.4, PARTS = 18;
    const arch = (t: number, grow = 0): Spot => { const a = Math.PI * t; return [-(HALF + grow) * Math.cos(a), FOOT + (TOP - FOOT + grow) * Math.sin(a) ** 0.82]; };
    for (const x of both) { shape.box(2.4, 2 * LONG, 0, FOOT + 3, "brick", x * HALF, 0); for (const i of steps(26)) shape.box(0.7, 3, 1.4, 6.6, "glaze", x * (HALF + 0.95), -LONG + 5 + i * 6); }
    for (const i of steps(PARTS)) {
      const [a, z] = arch(i / PARTS), [b, w] = arch((i + 1) / PARTS), glazed = i > 5 && i < 12;
      shape.face([[b, -LONG, w], [b, LONG, w], [a, LONG, z], [a, -LONG, z]] as Point3[], glazed ? "glaze" : "slate");
      if (glazed || i === 12) shape.beam([a, -LONG, z + 0.15], [a, LONG, z + 0.15], 0.4, "white");
      for (const out of both) {
        const y = out * (LONG - 0.8), ring: Point3[] = [[a, y, FOOT], [b, y, FOOT], [b, y, w], [a, y, z]], face = ring.filter((p, k) => k < 2 || p[2] > FOOT + 0.05);
        shape.face(out < 0 ? face : [...face].reverse(), "glaze");
        shape.beam([a, y + out * 0.3, FOOT], [a, y + out * 0.3, z], 0.4, "white").beam([a, out * LONG, z], [b, out * LONG, w], 1.3, "white");
      }
    }
    for (const k of steps(17)) for (const i of steps(PARTS)) { const y = -LONG + k * 2 * LONG / 16, [a, z] = arch(i / PARTS, 0.15), [b, w] = arch((i + 1) / PARTS, 0.15); shape.beam([a, y, z], [b, y, w], 0.35, "steel"); }
    for (const out of both) {
      shape.box(2 * HALF - 2, 5, 0, FOOT, "brick", 0, out * (LONG - 1.6), { roof: "slate" });
      for (const i of steps(9)) shape.box(4, 0.3, 0.6, 4.6, "glaze", -26 + i * 6.5, out * (LONG + 1));
      for (const z of [12, 18]) { const reach = HALF * Math.sqrt(Math.max(0, 1 - ((z - FOOT) / (TOP - FOOT)) ** 2.4)); shape.beam([-reach, out * (LONG - 0.4), z], [reach, out * (LONG - 0.4), z], 0.4, "white"); }
      // The clock in the middle of the gable.
      const ring = (radius: number, off: number, surface: Surface) => shape.face(ringOutline(radius, 20).map(([u, v]): Point3 => [-u * out, out * (LONG + off), 15 + v]), surface);
      ring(1.9, 0, "iron"); ring(1.6, 0.06, "lamp");
    }
  },
};

/* ------------------------------------------------------------ Old Trafford */

const PITCH: Spot = [-2809, -1551], PITCH_HEADING = -19.5;
/** Four stands round the pitch: three tiers to the north, second tiers to the east, west and in the northern corners, one low stand along the railway. */
const oldTrafford: Landmark = {
  name: "Old Trafford", at: PITCH, heading: PITCH_HEADING, height: 47, clears: inCity(PITCH, PITCH_HEADING, [[-125, -92], [125, -92], [125, 112], [-125, 112]]),
  build(shape) {
    const L = 52.5, W = 34, RED: Surface = "red", ROOF: Surface = "white";
    shape.box(2 * L + 14, 2 * W + 12, 0, 0.25, "lawn");
    const line = (x0: number, y0: number, x1: number, y1: number) => shape.box(Math.max(0.5, Math.abs(x1 - x0)), Math.max(0.5, Math.abs(y1 - y0)), 0.3, 0.4, "marble", (x0 + x1) / 2, (y0 + y1) / 2);
    line(-L, -W, L, -W); line(-L, W, L, W); line(-L, -W, -L, W); line(L, -W, L, W); line(0, -W, 0, W);
    for (const x of both) { line(x * L, -20.2, x * (L - 16.5), -20.2); line(x * L, 20.2, x * (L - 16.5), 20.2); line(x * (L - 16.5), -20.2, x * (L - 16.5), 20.2); for (const y of both) shape.beam([x * L, y * 3.66, 0.3], [x * L, y * 3.66, 2.7], 0.2, "white"); shape.beam([x * L, -3.66, 2.7], [x * L, 3.66, 2.7], 0.2, "white"); }
    // A stand: rows of seats as a slope from the pitch, in one frame for all four sides: u along, d away from the touchline.
    const stand = (put: (u: number, d: number, z: number) => Point3, u0: number, u1: number, tiers: readonly (readonly [number, number, number, number])[], deep: number, eaves: number, lip: number, flip: boolean) => {
      const face = (points: Point3[], surface: Surface) => shape.face(flip ? [...points].reverse() : points, surface), slope = (d0: number, z0: number, d1: number, z1: number, surface: Surface) => face([put(u0, d0, z0), put(u1, d0, z0), put(u1, d1, z1), put(u0, d1, z1)], surface);
      for (const [d0, z0, d1, z1] of tiers) { slope(d0, z0, d1, z1, RED); face([put(u0, d0, Math.max(0, z0 - 2.4)), put(u1, d0, Math.max(0, z0 - 2.4)), put(u1, d0, z0), put(u0, d0, z0)], "white"); }
      // Back wall, sides, and the roof hanging over all of it.
      face([put(u1, deep, 0), put(u0, deep, 0), put(u0, deep, eaves), put(u1, deep, eaves)], "brickWindows");
      for (const [u, turn] of [[u0, false], [u1, true]] as const) { const last = tiers.at(-1)!, side = [put(u, deep, 0), put(u, tiers[0][0], 0), put(u, tiers[0][0], tiers[0][1]), put(u, last[2], last[3]), put(u, deep, eaves)]; for (const k of [1, 2, 3]) { const part = [side[0], side[k], side[k + 1]]; face(turn ? part.reverse() : part, "steel"); } }
      const roof = [put(u0, 3, lip), put(u1, 3, lip), put(u1, deep + 1, eaves), put(u0, deep + 1, eaves)];
      face(roof, ROOF); face(roof.map(([x, y, z]): Point3 => [x, y, z - 0.9]).reverse(), "steel");
      face([put(u0, 3, lip - 0.9), put(u1, 3, lip - 0.9), put(u1, 3, lip), put(u0, 3, lip)], RED);
      face([put(u1, deep + 1, eaves - 0.9), put(u0, deep + 1, eaves - 0.9), put(u0, deep + 1, eaves), put(u1, deep + 1, eaves)], RED);
      // White trusses carry it from above.
      const count = Math.max(2, Math.round((u1 - u0) / 14));
      for (const i of steps(count + 1)) { const u = mix(u0, u1, i / count), rise = deep > 40 ? 6.5 : 3.5; shape.beam(put(u, deep, eaves), put(u, deep - 5, eaves + rise), 0.8, "white").beam(put(u, deep - 5, eaves + rise), put(u, 4, lip + 1), 0.7, "white").beam(put(u, deep * 0.55, mix(lip, eaves, 0.55)), put(u, deep - 5, eaves + rise), 0.5, "white"); }
      for (const i of steps(Math.round((u1 - u0) / 12))) { const u = u0 + 6 + i * 12; shape.beam(put(u - 1.6, 3.2, lip - 1.4), put(u + 1.6, 3.2, lip - 1.4), 0.7, "lamp"); }
    };
    const north = (u: number, d: number, z: number): Point3 => [u, W + 5 + d, z], south = (u: number, d: number, z: number): Point3 => [u, -W - 5 - d, z], east = (u: number, d: number, z: number): Point3 => [L + 6 + d, u, z], west = (u: number, d: number, z: number): Point3 => [-L - 6 - d, u, z];
    const two = [[0, 1.2, 24, 11.5], [21, 15.5, 45, 30]] as const;
    stand(north, -L - 6, L + 6, [[0, 1.2, 22, 10], [20, 14, 38, 24.5], [36, 28, 56, 41]], 60, 40, 43.5, false);
    stand(south, -L - 6, L + 6, [[0, 1.2, 25, 14]], 28, 18, 20, true);
    stand(east, -W - 5, W + 5, two, 50, 32, 34.5, true); stand(west, -W - 5, W + 5, two, 50, 32, 34.5, false);
    // Corners: the stands' slopes run round them, higher to the north.
    for (const x of both) for (const y of both) {
      const high = y > 0, rows = high ? two : [[0, 1.2, 24, 11.5]] as const, R = high ? 52 : 29, eaves = high ? 33 : 18, lip = high ? 35.5 : 20, at = (d: number, a: number, z: number): Point3 => [x * (L + 6 + d * Math.cos(a)), y * (W + 5 + d * Math.sin(a)), z], PARTS = 6;
      for (const i of steps(PARTS)) {
        const a = Math.PI / 2 * i / PARTS, b = Math.PI / 2 * (i + 1) / PARTS, put = (points: Point3[], surface: Surface) => shape.face(x * y > 0 ? points : [...points].reverse(), surface);
        for (const [d0, z0, d1, z1] of rows) put(d0 ? [at(d0, a, z0), at(d1, a, z1), at(d1, b, z1), at(d0, b, z0)] : [at(0, a, z0), at(d1, a, z1), at(d1, b, z1)], RED);
        put([at(R, a, 0), at(R, b, 0), at(R, b, eaves), at(R, a, eaves)], "brickWindows");
        put([at(5, a, lip), at(R + 1, a, eaves), at(R + 1, b, eaves), at(5, b, lip)], ROOF); put([at(5, b, lip - 0.9), at(R + 1, b, eaves - 0.9), at(R + 1, a, eaves - 0.9), at(5, a, lip - 0.9)], "steel");
        put([at(R + 1, a, eaves - 0.9), at(R + 1, b, eaves - 0.9), at(R + 1, b, eaves), at(R + 1, a, eaves)], RED);
      }
    }
    // The glass front of the east stand, towards the forecourt.
    shape.box(3, 62, 0, 26, "glaze", L + 58, 0, { roof: "steel" }).box(1.2, 44, 27, 31, RED, L + 57.4, 0, { floor: true });
    for (const i of steps(12)) shape.beam([L + 59.7, -30 + i * 5.45, 0], [L + 59.7, -30 + i * 5.45, 26], 0.35, "white");
  },
};

export const manchester: readonly Landmark[] = [townHall, centralLibrary, beetham, ...deansgateSquare, cathedral, manchesterCentral, oldTrafford];
