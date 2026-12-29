import type { Point3 } from "../cityMesh.ts";
import { facadeLook, ringOutline, type Landmark, type Shape } from "./shape.ts";

const steps = (count: number) => Array.from({ length: count }, (_, i) => i);

/** Three wings round a six-sided core; their ends step back one after the other in a spiral, until only the core and its spire are left. */
const burjKhalifa: Landmark = {
  name: "Burj Khalifa", at: [-187, 134], heading: 0, clears: 78, height: 828,
  build(shape) {
    const BAYS = 8, WIDE = 19, WINGS = [269, 29, 149], BELTS = [74, 154, 234, 314, 394, 474, 554];
    const far = (bay: number) => 15 + bay * 6.9;
    /** The outermost bays end first, wing after wing. */
    const top = (wing: number, bay: number) => { const k = (BAYS - bay) * WINGS.length + wing + 1; return 70 + 516 * (k / (BAYS * WINGS.length)) ** 0.9; };
    const outline = (angle: number, long: number, grow = 0): [number, number][] => {
      const r = WIDE / 2 + grow, c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180), nose = long - WIDE / 2;
      const own: [number, number][] = [[0, -r], ...steps(9).map((i): [number, number] => { const a = -Math.PI / 2 + Math.PI * i / 8; return [nose + r * Math.cos(a), r * Math.sin(a)]; }), [0, r]];
      return own.map(([x, y]) => [x * c - y * s, x * s + y * c]);
    };
    shape.look = facadeLook("fins");
    WINGS.forEach((angle, wing) => {
      shape.prism(outline(angle, 84, 5), 0, 7, "limestone", { roof: "granite" });
      for (let bay = BAYS; bay > 0; bay--) {
        const low = bay === BAYS ? 0 : top(wing, bay + 1), high = top(wing, bay);
        shape.prism(outline(angle, far(bay)), low, high, "paleGlass", { roof: "steel" });
        // A parapet, and bands of steel at the plant floors.
        shape.prism(outline(angle, far(bay), 0.4), high - 1.4, high + 0.5, "steel", { floor: true });
        for (const z of BELTS) if (z > low + 6 && z < high - 6) shape.prism(outline(angle, far(bay), 0.35), z, z + 4.5, "steel", { floor: true });
        // Two bright tubes run up each nose.
        for (const side of [-1, 1]) {
          const a = (angle + side * 8) * Math.PI / 180, r = far(bay) - 0.2;
          shape.beam([r * Math.cos(a) * 0.985, r * Math.sin(a) * 0.985, low], [r * Math.cos(a) * 0.985, r * Math.sin(a) * 0.985, high], 1.1, "white");
        }
      }
    });
    // The core rises on in steps to the pinnacle.
    const rise: readonly (readonly [number, number, number])[] = [[0, 601, 14.5], [601, 640, 11.6], [640, 676, 9], [676, 708, 6.9], [708, 738, 5], [738, 764, 3.5]];
    for (const [low, high, radius] of rise) shape.prism(ringOutline(radius, 12, 0, 0, 15), low, high, low ? "steel" : "paleGlass", { roof: "steel" }).prism(ringOutline(radius + 0.4, 12, 0, 0, 15), high - 1, high + 0.4, "white", { floor: true });
    shape.lathe([[2.4, 764], [2, 790], [1.1, 791], [0.8, 812], [0.15, 828]], 10, "steel");
    shape.box(1.4, 1.4, 789, 790.6, "lamp", 0, 0, { floor: true });
  },
};

/** An upright ring of steel, open in the middle, on a green mound; the script across it is its windows. */
const museumOfTheFuture: Landmark = {
  name: "Museum of the Future", at: [586, 2558], heading: 315, clears: 30, height: 77,
  build(shape) {
    // The mound.
    const oval = (long: number, deep: number, z: number) => steps(28).map((i): Point3 => { const a = 2 * Math.PI * i / 28; return [long * Math.cos(a), deep * Math.sin(a), z]; });
    const mound = [oval(66, 27, 0), oval(61, 24, 5), oval(53, 20, 10), oval(43, 16, 14), oval(34, 13, 16.5)];
    for (const i of steps(mound.length - 1)) shape.loft(mound[i], mound[i + 1], "copper");
    shape.face(mound.at(-1)!, "copper");
    // The ring: round it by `u`, about its tube by `v`; thicker below and at the shoulders.
    const ROUND = 60, ABOUT = 20, point = (i: number, k: number, out = 0): Point3 => {
      const u = 2 * Math.PI * i / ROUND, v = 2 * Math.PI * k / ABOUT, thick = 10.5 + 1.8 * Math.cos(2 * u) - 0.8 * Math.sin(u) + out, deep = 14.5 - 2.5 * Math.sin(u) + out;
      // The opening sits a little to one side.
      const x = 28 * Math.cos(u) + 2 * Math.sin(u), z = 46 + 22.5 * Math.sin(u);
      return [x + thick * Math.cos(v) * Math.cos(u), deep * Math.sin(v), Math.max(15, Math.min(77, z + thick * Math.cos(v) * Math.sin(u)))];
    };
    const face = (a: Point3, b: Point3, c: Point3, d: Point3, surface: "steel" | "white" | "glaze" | "lamp") => { shape.face([a, b, c], surface).face([a, c, d], surface); };
    for (const i of steps(ROUND)) for (const k of steps(ABOUT)) face(point(i, k), point(i, k + 1), point(i + 1, k + 1), point(i + 1, k), "steel");
    // Flowing strokes: arcs that wander across the skin, front and back.
    const stroke = (from: number, to: number, height: (t: number) => number, wide: number) => {
      const n = Math.max(3, Math.round(Math.abs(to - from) * 1.4));
      for (const s of steps(n)) {
        const [t, t1] = [s / n, (s + 1) / n], [i, j] = [from + (to - from) * t, from + (to - from) * t1], fade = (q: number) => wide * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, 0.08 + q * 0.84)));
        face(point(i, height(t) - fade(t), 0.25), point(i, height(t) + fade(t), 0.25), point(j, height(t1) + fade(t1), 0.25), point(j, height(t1) - fade(t1), 0.25), "lamp");
      }
    };
    for (const side of [5, 15]) for (const line of steps(4)) for (const word of steps(13)) {
      const wave = Math.sin(word * 2.3 + line * 1.7 + side), from = (word + 0.35 * line) * ROUND / 13, at = side + (line - 1.5) * 1.75, long = 2.6 + 1.6 * Math.abs(wave);
      stroke(from, from + long, (t) => at + 0.5 * wave * Math.sin(t * Math.PI * 1.6), 0.2);
      if ((word + line) % 3) stroke(from + 0.8, from + 1.3, (t) => at + 0.95 - t * 1.3, 0.2);
      if ((word + line) % 3 === 1) stroke(from + 2.1, from + 2.6, (t) => at - 0.75 + t * 0.2, 0.16);
    }
  },
};

/** One of a pair: a three-sided shaft with a slanting top and a mast. `turn`: where its highest corner points. */
function emirates(shape: Shape, radius: number, low: number, high: number, mast: number, turn: number): void {
  const corners = ringOutline(radius, 3, 0, 0, turn), cut = 0.1;
  // The corners are cut off: six sides.
  const plan = corners.flatMap(([x, y], i): [number, number][] => { const a = corners[(i + 2) % 3], b = corners[(i + 1) % 3]; return [[x + (a[0] - x) * cut, y + (a[1] - y) * cut], [x + (b[0] - x) * cut, y + (b[1] - y) * cut]]; });
  const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), roof = ([x, y]: readonly [number, number]) => low + (high - low) * ((x * c + y * s) / radius + 0.5) / 1.5;
  shape.look = facadeLook("bands", 1);
  shape.prism(plan.map(([x, y]): [number, number] => [x * 1.25, y * 1.25]), 0, 12, "granite");
  const levels = [12, low * 0.34, low * 0.66, low - 14];
  for (const i of steps(3)) {
    shape.prism(plan, levels[i], levels[i + 1] - 4, "glass", { roof: null }).prism(plan.map(([x, y]): [number, number] => [x * 1.015, y * 1.015]), levels[i + 1] - 4, levels[i + 1], "steel", { floor: true });
  }
  const from = levels[3], foot = plan.map(([x, y]): Point3 => [x, y, from]), head = plan.map((p): Point3 => [p[0], p[1], roof(p)]);
  shape.loft(foot, head, "glaze").face(head, "steel");
  // Ribs up the cut corners and along the slanting edge.
  for (const i of steps(3)) { const p = plan[i * 2], q = plan[i * 2 + 1], m: [number, number] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; shape.beam([m[0], m[1], 0], [m[0], m[1], roof(m)], 2.4, "steel"); }
  shape.cable([...head, head[0]], 1.4, "white");
  const tip = corners[0], x = tip[0] * 0.62, y = tip[1] * 0.62;
  shape.lathe([[1.5, roof([x, y]) - 1], [0.9, high + 6], [0.15, mast]], 8, "white", x, y);
}
const emiratesOffice: Landmark = { name: "Emirates Office Tower", at: [769.3, 2394.7], heading: 0, clears: 12, height: 355, build(shape) { emirates(shape, 31.5, 268, 318, 355, 270); } };
const emiratesHotel: Landmark = { name: "Jumeirah Emirates Towers Hotel", at: [642.7, 2390.7], heading: 0, clears: 24, height: 309, build(shape) { emirates(shape, 31, 226, 272, 309, 87); } };

export const dubai: readonly Landmark[] = [burjKhalifa, museumOfTheFuture, emiratesOffice, emiratesHotel];
