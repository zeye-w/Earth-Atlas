import type { Point3 } from "../cityMesh.ts";
import { ringOutline, type Landmark, type Surface } from "./shape.ts";

const both = [-1, 1] as const;
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A shell of pale woven cloth, its rim rising and falling, round a bowl of seats under a ring of glass. */
const stadium: Landmark = {
  name: "Cape Town Stadium", at: [-819, 1170.5], heading: -2, clears: 60, height: 50,
  build(shape) {
    const SIDES = 72, A = 131, B = 141, turn = (i: number) => i / SIDES * 2 * Math.PI;
    // High over the long sides, low behind the goals.
    const rim = (i: number) => 43.5 + 6 * Math.cos(2 * turn(i)), oval = (a: number, b: number, z: number | ((i: number) => number)) => steps(SIDES).map((i): Point3 => [a * Math.cos(turn(i)), b * Math.sin(turn(i)), typeof z === "number" ? z : z(i)]);
    // The podium, then the skin: in at the foot, out at the shoulder, in again to the rim.
    shape.loft(oval(A + 3, B + 3, 0), oval(A + 3, B + 3, 4), "granite").face(oval(A + 3, B + 3, 4), "granite");
    const skin: readonly (readonly [number, number])[] = [[0.945, 0.10], [0.985, 0.38], [1, 0.66], [0.985, 0.88], [0.955, 1]];
    for (const k of steps(skin.length - 1)) { const [r, t] = skin[k], [s, u] = skin[k + 1]; shape.loft(oval(A * r, B * r, (i) => rim(i) * t), oval(A * s, B * s, (i) => rim(i) * u), "white"); }
    for (const i of steps(SIDES)) shape.cable(skin.map(([r, t]): Point3 => [(A * r + 0.15) * Math.cos(turn(i)), (B * r + 0.15) * Math.sin(turn(i)), rim(i) * t]), 0.35, "steel");
    for (const z of [0.38, 0.66]) { const r = z < 0.5 ? 0.985 : 1, line = oval(A * r + 0.15, B * r + 0.15, (i) => rim(i) * z); shape.cable([...line, line[0]], 0.3, "steel"); }
    // Roof: glass outside, cloth towards the pitch, hung between two rings.
    const inner = (i: number) => rim(i) - 5, IA = 62, IB = 78, half = (a: number, b: number) => mix(a, b, 0.5);
    const outerRing = oval(A * 0.955, B * 0.955, rim), middle = oval(half(A * 0.955, IA), half(B * 0.955, IB), (i) => rim(i) - 3.4), innerRing = oval(IA, IB, inner);
    shape.loft(outerRing, middle, "glaze").loft(middle, innerRing, "white").loft([...innerRing].reverse(), [...outerRing].reverse(), "steel");
    for (let i = 0; i < SIDES; i += 2) shape.cable([outerRing[i], middle[i], innerRing[i]].map(([x, y, z]): Point3 => [x, y, z + 0.3]), 0.55, "steel");
    shape.cable([...innerRing, innerRing[0]].map(([x, y, z]): Point3 => [x, y, z - 0.4]), 1.6, "white");
    for (let i = 1; i < SIDES; i += 3) { const [x, y, z] = innerRing[i], [u, v, w] = innerRing[(i + 1) % SIDES]; shape.beam([x * 1.02, y * 1.02, z - 1.6], [mix(x, u, 0.6) * 1.02, mix(y, v, 0.6) * 1.02, mix(z, w, 0.6) - 1.6], 0.7, "lamp"); }
    // Three tiers of seats and the pitch.
    for (const [a, b, z, c, d, y] of [[44, 62, 5.6, 72, 88, 15], [70, 86, 16.5, 94, 109, 25], [92, 107, 26.5, 116, 127, 32.5]]) shape.loft(oval(c, d, y), oval(a, b, z), "granite");
    shape.face(oval(44, 62, 5.4), "lawn").box(68, 105, 5.4, 5.6, "lawn");
    for (const y of [-52, 0, 52]) shape.box(68, 0.5, 5.6, 5.7, "marble", 0, y);
    for (const x of both) shape.box(0.5, 104, 5.6, 5.7, "marble", x * 34, 0);
  },
};

/** The old grain silo: forty-two concrete tubes and the working house beside them, its top windows blown out like pillows. */
const mocaa: Landmark = {
  name: "Zeitz MOCAA", at: [277.5, 620], heading: 6, clears: 14, height: 58,
  build(shape) {
    const C: Surface = "limestone", R = 2.95;
    // Six rows of seven tubes, tied by walls, and the lid of the galleries on top.
    shape.box(38, 32, 0, 30, C, 9.5, 0);
    for (const i of steps(7)) for (const out of both) shape.prism(ringOutline(R, 14, -7.5 + i * 5.7, out * 15), 0, 31.5, C);
    for (const j of steps(6)) shape.prism(ringOutline(R, 14, 27.3, -13.8 + j * 5.5), 0, 31.5, C);
    shape.box(40, 34, 31.5, 33.2, C, 9.5, 0, { floor: true }).box(36, 30, 33.2, 34, "glaze", 9.5, 0);
    // The working house.
    const X = -20, W = 19, D = 29;
    shape.box(W, D, 0, 58, C, X, 0, { roof: "slate" });
    for (const z of [6, 12, 18, 24]) for (const out of both) for (const i of steps(4)) shape.box(2.2, 0.3, z, z + 3.2, "iron", X - 6.6 + i * 4.4, out * D / 2);
    const pillow = (axis: "x" | "y", out: number, wall: number, u: number, z: number, w: number, h: number) => {
      const at = (a: number, b: number, d: number): Point3 => axis === "y" ? [u - a * out, wall + out * d, z + b] : [wall + out * d, u + a * out, z + b], rows = 4, grid = (i: number, j: number) => { const s = i / rows * 2 - 1, t = j / rows * 2 - 1; return at(s * w / 2, t * h / 2, 0.1 + 1.5 * (1 - s * s) * (1 - t * t)); };
      for (const i of steps(rows)) for (const j of steps(rows)) { const p = [grid(i, j), grid(i + 1, j), grid(i + 1, j + 1), grid(i, j + 1)], surface: Surface = (i + j) % 5 === 2 ? "lamp" : "glaze"; shape.face([p[0], p[1], p[2]], surface).face([p[0], p[2], p[3]], surface); }
    };
    for (const z of [35, 42.6, 50.6]) for (const out of both) { for (const i of steps(3)) pillow("y", out, out * D / 2, X + (i - 1) * 6, z, 5.2, 6.8); for (const i of steps(4)) if (out < 0 || z > 36) pillow("x", out, X + out * W / 2, (i - 1.5) * 6.8, z, 5.8, 6.8); }
    for (const z of [31, 38.8, 46.6, 54.6]) shape.box(W + 0.5, D + 0.5, z - 0.35, z + 0.35, C, X, 0, { floor: true });
  },
};

/** The port captain's old lookout: eight sides, brick red and white, under a pointed cap. */
const clockTower: Landmark = {
  name: "Cape Town Clock Tower", at: [200, 834.2], heading: 0, clears: 7, height: 21,
  build(shape) {
    const W: Surface = "red", TURN = 22.5;
    shape.lathe([[5, 0], [5, 0.8], [4.7, 0.9], [4.6, 6.2], [4.95, 6.3], [4.95, 6.8], [4.3, 6.9], [4.2, 11.6], [4.6, 11.7], [4.6, 12.2], [3.6, 12.3], [3.5, 15.6], [4, 15.7], [4, 16.1]], 8, W, 0, 0, TURN);
    shape.lathe([[3.9, 16.1], [2.2, 18.2], [0.12, 20], [0.05, 21]], 8, "slate", 0, 0, TURN);
    for (const i of steps(8)) {
      const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), at = (d: number, u: number, z: number): Point3 => [c * d - s * u, s * d + c * u, z], pointed = (d: number, w: number, low: number, high: number, surface: Surface) => shape.face([at(d, -w, low), at(d, w, low), at(d, w, high - w * 1.4), at(d, 0, high), at(d, -w, high - w * 1.4)], surface);
      pointed(4.42, 0.95, 1.4, 5.6, "white"); pointed(4.46, 0.65, 1.7, 5.1, "iron"); pointed(4.02, 0.85, 7.6, 11.2, "white"); pointed(4.06, 0.55, 7.9, 10.7, "iron");
      if (i % 2 === 0) { shape.face(steps(16).map((k) => { const b = k / 16 * 2 * Math.PI; return at(3.42, 1.05 * Math.cos(b), 14 + 1.05 * Math.sin(b)); }), "white"); shape.beam(at(3.5, 0, 14), at(3.5, 0, 14.8), 0.14, "iron").beam(at(3.5, 0, 14), at(3.5, 0.5, 14.2), 0.14, "iron"); } else pointed(3.36, 0.5, 12.8, 15.2, "iron");
      const b = a + Math.PI / 8; for (const [r, low, high] of [[5, 0.8, 6.3], [4.6, 6.8, 11.7], [3.85, 12.2, 15.7]]) shape.beam([Math.cos(b) * r, Math.sin(b) * r, low], [Math.cos(b) * (r - 0.1), Math.sin(b) * (r - 0.1), high], 0.36, "white");
    }
  },
};

/** Forty metres high with thirty cabins, by the sea. It has moved about the Waterfront; this place is an estimate. */
const wheel: Landmark = {
  name: "Cape Wheel", at: [-62, 1300], heading: 325, clears: 4, height: 40.5,
  build(shape) {
    const R = 18, HUB = 21, N = 30, at = (r: number, i: number, y: number): Point3 => { const a = i / N * 2 * Math.PI; return [r * Math.cos(a), y, HUB + r * Math.sin(a)]; };
    for (const y of both) {
      for (const r of [R, R - 1.6]) shape.cable(steps(N + 1).map((i) => at(r, i, y * 1.1)), 0.24, "white");
      for (const i of steps(N)) { shape.beam(at(R, i, y * 1.1), at(R - 1.6, i + 1, y * 1.1), 0.14, "white"); if (i % 2 === 0) shape.beam([0, y * 0.8, HUB], at(R, i, y * 1.1), 0.16, "white"); }
      for (const x of both) shape.beam([x * 9, y * 6, 0.6], [0, y * 1.9, HUB], 0.75, "white", 0.5);
      shape.beam([-5, y * 4.2, 9.4], [5, y * 4.2, 9.4], 0.35, "white");
    }
    shape.beam([0, -2.4, HUB], [0, 2.4, HUB], 1.5, "steel");
    for (const i of steps(N)) { const [x, , z] = at(R, i, 0); shape.beam(at(R, i, -1.1), at(R, i, 1.1), 0.16, "steel").box(1.5, 1.6, z - 2.2, z - 1.5, "white", x, 0, { floor: true }).box(1.5, 1.6, z - 1.5, z - 0.6, "glaze", x, 0, { roof: null }).box(1.55, 1.65, z - 0.6, z - 0.3, "white", x, 0); }
    shape.box(22, 14, 0, 0.9, "steel");
  },
};

export const capeTown: readonly Landmark[] = [stadium, mocaa, clockTower, wheel];
