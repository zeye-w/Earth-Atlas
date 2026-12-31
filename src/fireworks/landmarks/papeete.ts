import type { Point3 } from "../cityMesh.ts";
import { type Landmark, Shape, type Surface } from "./shape.ts";

const both = [-1, 1] as const;
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);

/** A pointed or round-headed window on a wall that faces `out` along x or y. */
function arched(shape: Shape, axis: "x" | "y", out: number, wall: number, middle: number, wide: number, low: number, high: number, surface: Surface, pointed = true): void {
  const h = wide / 2, spring = high - wide * (pointed ? 0.9 : 0.5), k = pointed ? 0.62 : 0.72, line = [[-h, low], [h, low], [h, spring], [h * k, spring + (high - spring) * (pointed ? 0.62 : 0.70)], [0, high], [-h * k, spring + (high - spring) * (pointed ? 0.62 : 0.70)], [-h, spring]];
  shape.face(line.map(([u, z]): Point3 => axis === "y" ? [middle - u * out, wall, z] : [wall, middle + u * out, z]), surface);
}

/** Yellow walls, white trim, red roof; a six-sided belfry with a red spire over the clock. */
const cathedral: Landmark = {
  name: "Papeete Cathedral", at: [-53, -306.5], heading: 295.6, height: 31, clears: 10,
  build(shape) {
    const WALL: Surface = "ochre", TRIM: Surface = "marble", ROOF: Surface = "red", W = 13, FRONT = 17, BACK = -14;
    const long = FRONT - BACK, y = (FRONT + BACK) / 2;
    shape.box(W, long, 0, 8.6, WALL, 0, y, { roof: null }).gable(W + 1.2, long + 0.6, 8.5, 14.2, ROOF, "y", 0, y, WALL);
    shape.lathe([[5.2, 0], [5.2, 7.4], [5.5, 7.5], [0.3, 11.6]], 8, WALL, 0, BACK, 22.5).lathe([[5.55, 7.55], [0.3, 11.7]], 8, ROOF, 0, BACK, 22.5);
    for (const out of both) for (const i of steps(6)) { const v = BACK + 3.4 + i * 4.7; arched(shape, "x", out, out * (W / 2 + 0.03), v, 2.1, 2, 7, TRIM); arched(shape, "x", out, out * (W / 2 + 0.07), v, 1.4, 2.4, 6.4, "red"); shape.box(0.5, 0.7, 0, 7.8, TRIM, out * (W / 2 + 0.2), v + 2.35); }
    // The front: pilasters at its ends, door, window, clock.
    for (const x of both) shape.box(1.1, 0.8, 0, 10.2, TRIM, x * (W / 2 - 0.4), FRONT + 0.2).box(1.5, 1.2, 10.2, 10.7, TRIM, x * (W / 2 - 0.4), FRONT + 0.2);
    shape.box(5.4, 5.4, 0, 16.4, WALL, 0, FRONT - 1.4).box(6, 6, 9.2, 9.7, TRIM, 0, FRONT - 1.4, { floor: true }).box(6, 6, 16.2, 16.9, TRIM, 0, FRONT - 1.4, { floor: true });
    const face = FRONT + 1.33;
    arched(shape, "y", 1, face, 0, 3, 0, 5.4, TRIM); arched(shape, "y", 1, face + 0.04, 0, 2.2, 0, 4.7, "red"); arched(shape, "y", 1, face, 0, 2.2, 6, 9, TRIM); arched(shape, "y", 1, face + 0.04, 0, 1.6, 6.3, 8.6, "iron");
    for (const x of both) { arched(shape, "y", 1, FRONT + 0.04, x * 4.4, 1.7, 0.2, 4.4, TRIM); arched(shape, "y", 1, FRONT + 0.08, x * 4.4, 1.2, 0.2, 4, "red"); }
    shape.face(steps(20).map((k): Point3 => { const a = k / 20 * 2 * Math.PI; return [-1.25 * Math.cos(a), face + 0.05, 13 + 1.25 * Math.sin(a)]; }), "white").beam([0, face + 0.12, 13], [0, face + 0.12, 13.9], 0.14, "iron").beam([0, face + 0.12, 13], [-0.6, face + 0.12, 13.2], 0.14, "iron");
    shape.lathe([[2.6, 16.8], [2.5, 21.4], [2.9, 21.5], [2.9, 21.9]], 6, WALL, 0, FRONT - 1.4);
    for (const i of steps(6)) { const a = (i + 0.5) * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), at = (u: number, z: number): Point3 => [c * 2.3 - s * u, FRONT - 1.4 + s * 2.3 + c * u, z]; shape.face([at(-0.6, 17.6), at(0.6, 17.6), at(0.6, 19.9), at(0, 20.9), at(-0.6, 19.9)], "iron"); }
    shape.lathe([[3, 21.9], [1.3, 24.4], [0.08, 29.4]], 6, ROOF, 0, FRONT - 1.4).beam([0, FRONT - 1.4, 29.2], [0, FRONT - 1.4, 31], 0.16, "white").beam([-0.55, FRONT - 1.4, 30.3], [0.55, FRONT - 1.4, 30.3], 0.16, "white");
  },
};

/** The great Protestant church on the sea front: rose walls, white frames, a square clock tower at its end. Which end is an estimate. */
const paofai: Landmark = {
  name: "Paofai Temple", at: [-813, -655.8], heading: 246.6, height: 27, clears: 10,
  build(shape) {
    const WALL: Surface = "rose", TRIM: Surface = "marble", ROOF: Surface = "slate", W = 20, L = 38;
    shape.box(W, L, 0, 9, WALL, 0, 0, { roof: null }).gable(W + 1.6, L + 1.2, 8.8, 15.6, ROOF, "y", 0, 0, WALL).box(W + 0.5, L + 0.5, 8.4, 8.9, TRIM, 0, 0, { floor: true, roof: null });
    for (const out of both) for (const i of steps(7)) { const v = -L / 2 + 3.4 + i * 5.2; for (const [low, high] of [[1.2, 4.2], [5.2, 8]]) { arched(shape, "x", out, out * (W / 2 + 0.03), v, 2.2, low, high, TRIM, false); arched(shape, "x", out, out * (W / 2 + 0.07), v, 1.6, low + 0.3, high - 0.3, "iron", false); } }
    const front = L / 2;
    shape.box(6, 6, 0, 19, WALL, 0, front).box(6.7, 6.7, 9, 9.6, TRIM, 0, front, { floor: true }).box(6.9, 6.9, 18.6, 19.3, TRIM, 0, front, { floor: true });
    for (const x of both) for (const v of both) shape.box(0.7, 0.7, 0, 18.7, TRIM, x * 2.95, front + v * 2.95);
    arched(shape, "y", 1, front + 3.05, 0, 3, 0, 5.4, TRIM, false); arched(shape, "y", 1, front + 3.09, 0, 2.2, 0, 4.8, "iron", false);
    for (const out of both) { arched(shape, "x", out, out * 3.05, front, 2, 14.2, 18, "iron", false); if (out > 0) arched(shape, "y", out, front + 3.05, 0, 2, 14.2, 18, "iron", false); }
    shape.face(steps(20).map((k): Point3 => { const a = k / 20 * 2 * Math.PI; return [-1.2 * Math.cos(a), front + 3.08, 11.8 + 1.2 * Math.sin(a)]; }), "white");
    shape.lathe([[4.7, 19.2], [2.6, 21.4], [0.1, 26.2], [0.05, 27]], 4, ROOF, 0, front, 45);
    for (const x of both) { arched(shape, "y", 1, front + 0.04, x * 6.4, 2, 0, 4.6, TRIM, false); arched(shape, "y", 1, front + 0.08, x * 6.4, 1.4, 0, 4.2, "iron", false); }
  },
};

export const papeete: readonly Landmark[] = [cathedral, paofai];
