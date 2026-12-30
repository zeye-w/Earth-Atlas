import type { Point3 } from "../cityMesh.ts";
import { boxOutline, facadeLook, ringOutline, Shape, type Landmark, type Surface } from "./shape.ts";

type Flat = readonly [number, number];

/** A convex figure [across, up], counter-clockwise as drawn, standing `depth` proud of a wall at y = 0 that faces +y; `sides` closes its edges. */
export function plaque(figure: readonly Flat[], depth: number, surface: Surface, sides = true): Shape {
  const shape = new Shape();
  shape.face(figure.map(([x, z]): Point3 => [-x, depth, z]), surface);
  if (sides) figure.forEach(([x, z], i) => { const [u, w] = figure[(i + 1) % figure.length]; shape.face([[-x, 0, z], [-u, 0, w], [-u, depth, w], [-x, depth, z]], surface); });
  return shape;
}
export const oblong = (wide: number, low: number, high: number): Flat[] => [[-wide / 2, low], [wide / 2, low], [wide / 2, high], [-wide / 2, high]];
const arc = (radius: number, spring: number, steps: number): Flat[] => Array.from({ length: steps + 1 }, (_, i) => [radius * Math.cos(Math.PI * i / steps), spring + radius * Math.sin(Math.PI * i / steps)]);
export const arched = (wide: number, low: number, spring: number, steps = 8): Flat[] => [[-wide / 2, low], [wide / 2, low], ...arc(wide / 2, spring, steps)];

/** The same piece in the middle of each of `count` bays of a wall from a to b, or at the joints between them, its +y side outwards (the outside is to the right of the way from a to b). */
export function along(shape: Shape, a: Flat, b: Flat, count: number, piece: Shape, joints = false): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], turn = Math.atan2(-dy, -dx) * 180 / Math.PI;
  for (let i = joints ? 1 : 0.5; i < count; i++) shape.add(piece, a[0] + dx * i / count, a[1] + dy * i / count, 0, turn);
}
/** The same all round a counter-clockwise outline, bays about `bay` wide. */
export const around = (shape: Shape, outline: readonly Flat[], bay: number, piece: Shape, joints = false): void => outline.forEach((a, i) => { const b = outline[(i + 1) % outline.length]; along(shape, a, b, Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / bay)), piece, joints); });

/** Steps down towards +y from a landing of `high` at y = 0. */
export function steps(shape: Shape, wide: number, run: number, low: number, high: number, count: number, x: number, y: number, surface: Surface): void {
  for (let i = 0; i < count; i++) { const deep = run * (count - i) / count; shape.box(wide, deep, low + (high - low) * i / count, low + (high - low) * (i + 1) / count, surface, x, y + deep / 2); }
}

/** A beam with both ends closed, for one that ends in the open. */
export function bar(shape: Shape, a: Point3, b: Point3, width: number, surface: Surface, end = width): void {
  const sides = new Shape().beam(a, b, width, surface, end).faces;
  shape.faces.push(...sides); shape.face(sides.map(({ points }) => points[3]), surface).face(sides.map(({ points }) => points[0]).reverse(), surface);
}

/** A rectangle in a landmark's own metres as an outline in the city's. */
export const area = (at: Flat, heading: number, x0: number, y0: number, x1: number, y1: number): Flat[] => {
  const c = Math.cos(heading * Math.PI / 180), s = Math.sin(heading * Math.PI / 180);
  return ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Flat[]).map(([x, y]): Flat => [at[0] + x * c + y * s, at[1] - x * s + y * c]);
};

/** A wall across x and `thick` deep about y = 0 with a round-headed way through: both faces and the vault, no ends or top. */
function archway(wide: number, low: number, high: number, thick: number, opening: number, spring: number, surface: Surface): Shape {
  const shape = new Shape(), r = opening / 2, w = wide / 2, bow = arc(r, spring, 14);
  for (const side of [1, -1]) {
    const at = (x: number, z: number): Point3 => [side * x, -side * thick / 2, z];
    if (spring > low) shape.face([at(r, low), at(w, low), at(w, spring), at(r, spring)], surface).face([at(-w, low), at(-r, low), at(-r, spring), at(-w, spring)], surface);
    shape.face([at(r, spring), at(w, spring), at(w, high), at(r, high)], surface).face([at(-w, spring), at(-r, spring), at(-r, high), at(-w, high)], surface);
    for (let i = 0; i + 1 < bow.length; i++) shape.face([at(...bow[i + 1]), at(...bow[i]), at(bow[i][0], high), at(bow[i + 1][0], high)], surface);
  }
  const way: Flat[] = spring > low ? [[r, low], ...bow, [-r, low]] : bow;
  for (let i = 0; i + 1 < way.length; i++) { const [[a, b], [c, d]] = [way[i], way[i + 1]]; shape.face([[a, -thick / 2, b], [c, -thick / 2, d], [c, thick / 2, d], [a, thick / 2, b]], surface); }
  return shape;
}

/** The moulding round an arch, proud of a wall at y = 0 that faces +y. */
function archivolt(radius: number, wide: number, spring: number, depth: number, surface: Surface): Shape {
  const shape = new Shape(), inner = arc(radius, spring, 14), outer = arc(radius + wide, spring, 14);
  for (let i = 0; i + 1 < inner.length; i++) shape.add(plaque([inner[i], outer[i], outer[i + 1], inner[i + 1]], depth, surface));
  return shape;
}

const arcDeTriomphe: Landmark = {
  name: "Arc de Triomphe", at: [39.5, 1710.3], heading: 115, clears: 35, height: 49.5,
  build(shape) {
    const wide = 45, deep = 22.4, way = 14.6, pier = (wide - way) / 2, spring = 21.9;
    shape.box(56, 34, 0, 0.3, "granite");
    for (const side of [1, -1]) {
      const x = side * (way + pier) / 2;
      // A pier: the small arch runs through it along the long axis, the big one between the two.
      shape.add(archway(deep, 0.3, spring, pier, 8.4, 14.5, "limestone"), x, 0, 0, 90);
      for (const face of [1, -1]) {
        shape.add(plaque(oblong(pier, 0.3, spring), 0, "limestone", false), x, face * deep / 2, 0, face > 0 ? 0 : 180);
        shape.box(pier + 0.9, 7.4, 0.3, 2, "limestone", x, face * 7.7);
        shape.box(pier + 0.9, 1, 20.6, spring, "limestone", x, face * deep / 2, { floor: true });
      }
      shape.box(1, deep + 1, 20.6, spring, "limestone", side * (wide / 2), 0, { floor: true }).box(1, deep, 20.6, spring, "limestone", side * way / 2, 0, { floor: true });
      shape.face(side > 0 ? [[wide / 2, -deep / 2, spring], [wide / 2, deep / 2, spring], [wide / 2, deep / 2, 31], [wide / 2, -deep / 2, 31]] : [[-wide / 2, deep / 2, spring], [-wide / 2, -deep / 2, spring], [-wide / 2, -deep / 2, 31], [-wide / 2, deep / 2, 31]], "limestone");
      const end = new Shape().add(archivolt(4.2, 0.9, 14.5, 0.3, "limestone")).add(plaque(oblong(12, 23.3, 28), 0.35, "marble"));
      shape.add(end, side * wide / 2, 0, 0, side > 0 ? -90 : 90);
    }
    shape.add(archway(wide, spring, 31, deep, way, spring, "limestone"));
    const front = new Shape().add(archivolt(way / 2, 1.2, spring, 0.4, "limestone")).add(plaque([[-0.7, 28.6], [0.7, 28.6], [1.1, 30.9], [-1.1, 30.9]], 0.9, "marble"));
    for (const side of [1, -1]) {
      const x = side * 14.9;
      // Winged figures beside the arch, a relief, and a group on its pedestal.
      front.add(plaque(side > 0 ? [[-7.1, 28.3], [-5.9, 27.9], [-5.4, 30.4], [-8.4, 30.4]] : [[5.9, 27.9], [7.1, 28.3], [8.4, 30.4], [5.4, 30.4]], 0.4, "marble"));
      front.add(plaque(oblong(10, 23.3, 28.2), 0.3, "limestone"), x).add(plaque(oblong(9.2, 23.7, 27.8), 0.5, "marble"), x);
      for (let i = 0; i < 6; i++) front.box(0.9, 0.5, 24, 26.3 + (i * 7 % 3) * 0.4, "marble", x - 3.7 + i * 1.48, 0.7);
      front.box(8.2, 2.8, 0.3, 5.2, "limestone", x, 1.4).box(8.8, 3.2, 5.2, 5.9, "limestone", x, 1.5, { floor: true });
      front.box(5.6, 1.4, 5.9, 11, "marble", x, 0.8, { top: 0.85 }).box(2, 1.8, 5.9, 13.6, "marble", x, 1.6, { top: 0.6 }).box(1.5, 1.5, 5.9, 10.6, "marble", x - 2.1, 1.9, { top: 0.6 }).box(1.6, 1.5, 5.9, 10, "marble", x + 2.2, 1.9, { top: 0.6 }).box(1.2, 1.3, 5.9, 8.6, "marble", x + 0.9, 2.5, { top: 0.7 });
      front.add(plaque([[-0.8, 11], [1, 11], [3.6, 15.4], [2.4, 16.9], [-0.4, 14.6]], 1, "marble"), x).add(plaque([[-1, 11], [0.8, 11], [0.2, 14], [-2.5, 15.6], [-3.4, 14]], 0.8, "marble"), x);
    }
    shape.add(front, 0, deep / 2).add(front, 0, -deep / 2, 0, 180);
    // Entablature with its long frieze, the great cornice, the attic of shields, the parapet.
    shape.box(wide + 0.9, deep + 0.9, 31, 32.6, "limestone", 0, 0, { floor: true }).box(wide + 0.4, deep + 0.4, 32.6, 35, "marble");
    shape.box(wide + 1.6, deep + 1.6, 35, 35.8, "limestone", 0, 0, { floor: true }).box(wide + 4, deep + 4, 35.8, 37.2, "limestone", 0, 0, { floor: true });
    shape.box(wide - 0.6, deep - 0.6, 37.2, 46, "limestone");
    const attic = boxOutline(wide - 0.6, deep - 0.6), shield = plaque(ringOutline(1.25, 10, 0, 42.2), 0.45, "marble"), strip = plaque(oblong(1.1, 38.2, 45.2), 0.4, "limestone");
    shape.box(wide, deep, 37.2, 38.2, "limestone");
    attic.forEach((a, i) => { const b = attic[(i + 1) % 4], bays = i % 2 ? 5 : 10; along(shape, a, b, bays, shield); along(shape, a, b, bays, strip, true); });
    shape.box(wide + 1.2, deep + 1.2, 46, 47.1, "limestone", 0, 0, { floor: true });
    for (const side of [1, -1]) shape.box(wide - 0.2, 0.8, 47.1, 48.6, "limestone", 0, side * (deep / 2 - 0.5)).box(0.8, deep - 1.8, 47.1, 48.6, "limestone", side * (wide / 2 - 0.5), 0);
    shape.box(23, 10, 47.1, 49.5, "limestone");
  },
};

const invalides: Landmark = {
  name: "Les Invalides, Dome church", at: [1323.8, -375.2], heading: 184, clears: [[1290, -415], [1358, -415], [1358, -350], [1290, -350]], height: 107,
  build(shape) {
    // Two storeys on a square plan, a bay forward in the middle of each side.
    const plan: Flat[] = boxOutline(50, 50), tiers = [[1.6, 13.6], [16, 26]] as const;
    const pilaster = new Shape(), windows = new Shape();
    for (const [low, high] of tiers) { pilaster.add(plaque(oblong(1.4, low, high), 0.7, "limestone")); windows.add(plaque(arched(2.6, low + 2.6, high - 4), 0.18, "slate", false)); }
    const storeys = (outline: readonly Flat[], grow: number) => {
      const mx = outline.reduce((s, p) => s + p[0], 0) / outline.length, my = outline.reduce((s, p) => s + p[1], 0) / outline.length;
      const wider = (d: number) => outline.map(([x, y]): Flat => [x + Math.sign(x - mx) * d, y + Math.sign(y - my) * d]);
      shape.prism(wider(0.8), 0, 1.6, "granite").prism(outline, 1.6, 28, "limestone").prism(wider(0.6), 13.6, 15, "limestone", { floor: true }).prism(wider(1.3), 15, 16, "limestone", { floor: true });
      shape.prism(wider(0.6), 26, 27.2, "limestone", { floor: true }).prism(wider(1.4 + grow), 27.2, 28.2, "limestone", { floor: true });
    };
    storeys(plan, 0); storeys(boxOutline(27, 6, 0, 27.4), 0.1); storeys(boxOutline(3, 18, 26, 0), 0.1); storeys(boxOutline(3, 18, -26, 0), 0.1);
    plan.forEach((a, i) => {
      const b = plan[(i + 1) % 4], at = (t: number): Flat => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], wing = i % 2 ? 0.32 : 0.23;
      if (i === 0) { along(shape, a, b, 9, windows); return; }
      for (const [s, t] of [[0, wing], [1 - wing, 1]]) { along(shape, at(s), at(t), 1, windows); for (const u of [s + 0.03, t - 0.03]) shape.add(pilaster, ...at(u), 0, [180, -90, 0, 90][i]); }
    });
    for (const side of [1, -1]) { for (const y of [-7, -2.6, 2.6, 7]) shape.add(pilaster, side * 27.5, y, 0, side > 0 ? -90 : 90); shape.add(windows, side * 27.5, 0, 0, side > 0 ? -90 : 90); }
    for (const x of [-10.6, 10.6]) shape.add(windows, x, 30.4).add(pilaster, x - 2.4, 30.4).add(pilaster, x + 2.4, 30.4);
    // The portico: columns over columns under a pediment.
    shape.add(plaque(arched(3.6, 1.6, 9.4), 0.2, "iron", false), 0, 30.4).add(plaque(arched(3.2, 17, 22.6), 0.2, "slate", false), 0, 30.4);
    for (const [low, high] of tiers) { for (const x of [-6.6, -4, 4, 6.6]) shape.prism(ringOutline(0.75, 10, x, 32.2), low, high, "limestone", { roof: null, top: 0.88 }).box(1.8, 1.8, high - 0.6, high, "limestone", x, 32.2, { floor: true }); shape.box(16.4, 4, high, high + 2.4, "limestone", 0, 31.8, { floor: true }); }
    shape.box(16, 4.4, 0, 1.6, "granite", 0, 32.2); steps(shape, 14, 3, 0, 1.6, 4, 0, 34.4, "granite");
    shape.gable(17.6, 5, 28.4, 32.6, "limestone", "y", 0, 31.6);
    // Parapet and roofs, urns at the corners.
    for (const side of [1, -1]) shape.box(49, 0.7, 28.2, 29.7, "limestone", 0, side * 24.6).box(0.7, 48, 28.2, 29.7, "limestone", side * 24.6, 0);
    shape.box(47, 47, 28.2, 30.6, "slate", 0, 0, { top: 0.76 });
    for (const x of [-24.4, 24.4]) for (const y of [-24.4, 24.4]) shape.lathe([[0.5, 29.7], [1, 30.6], [0.9, 31.6], [0.2, 32.6]], 8, "limestone", x, y);
    // Drum: paired columns before tall windows, eight buttresses, then a lighter storey.
    shape.lathe([[17.6, 28.2], [17.6, 33], [16.8, 33.6]], 40, "limestone").lathe([[13.4, 33.6], [13.4, 45]], 40, "limestone");
    const spots = (count: number, radius: number, start: number, piece: Shape) => { for (let i = 0; i < count; i++) { const turn = start + 360 * i / count, a = turn * Math.PI / 180; shape.add(piece, -radius * Math.sin(a), radius * Math.cos(a), 0, turn); } };
    const column = new Shape().prism(ringOutline(0.62, 8), 33.6, 44.2, "limestone", { roof: null, top: 0.86 }).box(1.5, 1.5, 43.6, 44.4, "limestone", 0, 0, { floor: true });
    spots(12, 13.35, 15, plaque(arched(2.6, 35, 41.2), 0.2, "slate", false));
    for (const turn of [-4.2, 4.2]) spots(12, 15.6, turn, column);
    spots(8, 15.2, 22.5, new Shape().box(1.5, 3.6, 33.6, 44.2, "limestone"));
    shape.lathe([[13.4, 44.2], [16.5, 44.2], [16.5, 45.6], [17.3, 45.8], [17.3, 46.6], [15, 46.8]], 40, "limestone");
    shape.lathe([[13.6, 46.7], [13.6, 52.4], [14.7, 52.8], [14.7, 53.6], [13.7, 53.8]], 40, "limestone");
    spots(12, 13.5, 15, plaque(arched(2.2, 48, 50.4), 0.2, "slate", false));
    spots(12, 13.4, 0, new Shape().add(plaque(oblong(1.3, 46.8, 52), 0.8, "limestone")).add(plaque([[-0.6, 46.8], [0.6, 46.8], [0.6, 49], [-0.6, 49]], 2.2, "limestone")));
    // The gilded dome and its ribs, trophies between them; lantern and spire.
    const curve = Array.from({ length: 9 }, (_, i): Flat => { const a = Math.PI / 2 * i / 8 * 0.86; return [13.6 * Math.cos(a) ** 0.92, 53.8 + 20.2 * Math.sin(a) / Math.sin(Math.PI / 2 * 0.86)]; });
    shape.lathe(curve, 36, "gold");
    for (let i = 0; i < 12; i++) { const a = Math.PI * i / 6; shape.cable(curve.map(([r, z]): Point3 => [(r + 0.3) * Math.cos(a), (r + 0.3) * Math.sin(a), z]), 0.9, "gold"); }
    spots(12, 13.0, 0, new Shape().add(plaque(ringOutline(0.75, 8, 0, 59.2), 0.35, "slate")));
    const top = curve.at(-1)![0];
    shape.lathe([[top + 0.4, 73.6], [top + 1, 74.4], [top + 1, 75.2], [2.4, 75.4]], 16, "gold").lathe([[1.9, 75.3], [1.9, 83]], 12, "slate");
    spots(8, 2.6, 22.5, new Shape().prism(ringOutline(0.42, 6), 75.3, 82.4, "gold", { roof: null }));
    shape.lathe([[1.9, 82.4], [3.5, 82.4], [3.5, 83.4], [2.6, 83.8], [2.3, 85.6], [1.5, 87.4], [1.3, 88.2], [0.9, 95], [0.35, 103]], 12, "gold").lathe([[0.3, 103], [0.75, 103.6], [0.3, 104.3]], 8, "gold");
    shape.box(0.35, 0.35, 104, 107, "gold").box(1.7, 0.35, 105.4, 105.8, "gold", 0, 0, { floor: true });
  },
};

const montparnasse: Landmark = {
  name: "Tour Montparnasse", at: [2016.3, -1811.2], heading: 309, clears: 8, height: 210,
  build(shape) {
    // Long sides that bulge, ends drawn in to a dark slot.
    const side: Flat[] = [[30.9, 13], [23, 15.8], [12, 18.1], [0, 19.2], [-12, 18.1], [-23, 15.8], [-30.9, 13]], slot: Flat[] = [[-27.2, 2.3], [-27.2, -2.3]];
    const outline: Flat[] = [...side, ...slot, ...side.map(([x, y]): Flat => [-x, -y]), ...slot.map(([x, y]): Flat => [-x, -y])];
    const ring = (z: number): Point3[] => outline.map(([x, y]) => [x, y, z]);
    const lid = (z: number, surface: Surface) => {
      const p = ring(z);
      shape.face([...p.slice(1, 6), p[7], p[8], ...p.slice(10, 15), p[16], p[17]], surface);
      for (const [a, b, c] of [[17, 0, 1], [5, 6, 7], [8, 9, 10], [14, 15, 16]]) shape.face([p[a], p[b], p[c]], surface);
    };
    shape.look = facadeLook("bands", 1);
        for (const [low, high] of [[7, 58], [62, 150], [154, 201]]) shape.loft(ring(low), ring(high), "glass");
    for (const [low, high] of [[0, 7], [58, 62], [150, 154], [201, 208.6]]) shape.loft(ring(low), ring(high), "iron");
    lid(208.6, "slate");
    // Bronze mullions the whole height, dense as they are what makes it dark.
    const mullion = new Shape().box(0.5, 0.9, 7, 208.6, "iron", 0, 0.1, { floor: true });
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length];
      if (Math.abs(a[1]) > 5 || Math.abs(b[1]) > 5) along(shape, a, b, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2), mullion);
    });
    for (const end of [1, -1]) shape.box(0.5, 4.2, 0, 208.6, "iron", end * 27.3, 0);
    // The roof terrace: plant, glazed deck, window-cleaning rails, landing pad.
    shape.box(40, 20, 208.6, 209.5, "steel").box(12, 9, 209.5, 210, "granite");
  },
};

/** Half an ellipse over a span: [across, up], from the right side to the left. */
const bow = (half: number, low: number, rise: number, parts: number): Flat[] => Array.from({ length: parts + 1 }, (_, i) => [half * Math.cos(Math.PI * i / parts), low + rise * Math.sin(Math.PI * i / parts)]);

/** A glazed barrel vault along x from -long/2 to long/2, iron arches every `bay` metres, its ends closing as half domes `end` long (0: open there). */
function glassVault(long: number, half: number, low: number, rise: number, bay: number, ends: readonly [number, number]): Shape {
  const shape = new Shape(), profile = bow(half, low, rise, 12), section = (x: number, grow = 0): Point3[] => profile.map(([y, z]) => [x, y * (1 + grow / half), z + (z - low) / rise * grow]), bays = Math.round(long / bay);
  const left = section(-long / 2), right = section(long / 2);
  for (let i = 0; i < 12; i++) shape.face([left[i], left[i + 1], right[i + 1], right[i]], "glaze");
  for (let k = 0; k <= bays; k++) shape.cable(section(-long / 2 + long * k / bays, 0.1), 0.6, "steel");
  for (const i of [3, 6, 9]) { const a = section(-long / 2, 0.1)[i], b = section(long / 2, 0.1)[i]; bar(shape, a, b, i === 6 ? 1.6 : 0.5, "steel"); }
  ends.forEach((end, e) => {
    if (!end) return;
    const sign = e ? 1 : -1, slices = 8, at = (i: number, k: number, grow = 0): Point3 => {
      const a = Math.PI * i / 12, b = Math.PI / 2 * k / slices, across = (half + grow) * Math.cos(a), up = Math.sin(a);
      return [sign * (long / 2 + (end + grow) * up * Math.sin(b)), across, low + (rise + grow) * up * Math.cos(b)];
    };
    for (let k = 0; k < slices; k++) for (let i = 0; i < 12; i++) {
      const quad = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)], facing = sign < 0 ? quad : quad.reverse();
      shape.face([facing[0], facing[1], facing[2]], "glaze").face([facing[0], facing[2], facing[3]], "glaze");
    }
    for (const k of [2, 4, 6]) shape.cable(Array.from({ length: 13 }, (_, i) => at(i, k, 0.1)), 0.45, "steel");
  });
  return shape;
}

const grandPalais: Landmark = {
  name: "Grand Palais", at: [1323.5, 864], heading: 94.5, clears: 60, height: 57,
  build(shape) {
    const half: Flat[] = [[102, -40.6], [109, -36], [114.5, -18], [116.8, 0], [114.5, 18], [109, 36], [102, 40]], outline: Flat[] = [...half, ...half.map(([x, y]): Flat => [-x, -y])];
    const inside = (d: number) => outline.map(([x, y]): Flat => [x - Math.sign(x) * d, y - Math.sign(y) * Math.min(d, Math.abs(y))]);
    // Stone round the glass: podium, colonnade before a dark painted frieze, entablature, balustrade.
    shape.prism(outline, 0, 4, "limestone").prism(inside(3.4), 4, 16, "limestone").prism(outline, 16, 18.2, "limestone", { floor: true }).prism(inside(-0.7), 18.2, 19, "limestone", { floor: true }).prism(inside(0.6), 19, 20.3, "limestone");
    const wall = inside(3.4), column = new Shape().prism(ringOutline(0.75, 8), 4, 16, "limestone", { roof: null, top: 0.88 }).box(1.9, 1.9, 15.2, 16, "limestone", 0, 0, { floor: true });
    const window = new Shape().add(plaque(oblong(2.6, 5.2, 10.6), 0.2, "slate", false)).add(plaque(oblong(4.4, 12, 14.4), 0.2, "brick", false));
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length], edge = inside(1.5), c = wall[i], d = wall[(i + 1) % wall.length];
      if (a[1] < -30 && b[1] < -30) return;
      const count = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
      along(shape, edge[i], edge[(i + 1) % edge.length], count + (count > 10 ? 1 : 0), column); along(shape, c, d, count, window);
    });
    // The wing towards the Palais de la Découverte.
    shape.box(102, 58, 0, 19, "limestone", 2.2, -69.6).box(103, 59, 19, 20, "limestone", 2.2, -69.6, { floor: true }).box(90, 26, 20, 23, "slate", 2.2, -84, { top: 0.8 });
    for (const [a, b] of [[[-48.8, -41], [-48.8, -98.6]], [[53.2, -98.6], [53.2, -41]]] as const) { along(shape, a, b, 11, plaque(arched(2.8, 3, 11.5), 0.2, "slate", false)); along(shape, a, b, 11, plaque(oblong(0.9, 2, 19), 0.4, "limestone"), true); }
    // The porch: three great arches between paired columns, groups on the pylons.
    shape.box(50, 12, 0, 21, "limestone", 0, 38.5).box(51.6, 13.6, 21, 22.2, "limestone", 0, 38.5, { floor: true }).box(48, 10, 22.2, 24.6, "limestone", 0, 38.5);
    for (const x of [-12.5, 0, 12.5]) shape.add(plaque(arched(7.2, 3, 12.4, 10), 0.2, "iron", false), x, 44.5).add(archivolt(3.6, 0.8, 12.4, 0.5, "limestone"), x, 44.5).add(plaque(oblong(0.5, 3, 15.8), 0.4, "steel"), x, 44.5).add(plaque(oblong(7, 9, 9.6), 0.4, "steel"), x, 44.5);
    for (const x of [-19.8, -17.4, -7.45, -5.05, 5.05, 7.45, 17.4, 19.8]) shape.prism(ringOutline(0.9, 10, x, 46.4), 3, 17.4, "limestone", { roof: null, top: 0.88 }).box(2.2, 2.2, 17.4, 18.4, "limestone", x, 46.4, { floor: true });
    for (const x of [-18.6, -6.25, 6.25, 18.6]) shape.box(5.4, 4, 18.4, 21, "limestone", x, 46.2, { floor: true }).box(5, 3.6, 0, 3, "limestone", x, 46.4).box(2.4, 1.8, 21, 25.4, "marble", x, 46.2, { top: 0.6 });
    steps(shape, 36, 7, 0, 3, 6, 0, 44.4, "granite");
    // The chariots at the ends of the porch, in green bronze: horses rearing out of a car.
    for (const side of [1, -1]) {
      const x = side * 24.5;
      shape.box(9, 9, 0, 22, "limestone", x, 38).box(10, 10, 22, 23, "limestone", x, 38, { floor: true }).box(7, 7, 23, 25.6, "limestone", x, 38);
      shape.box(3, 3, 25.6, 27.6, "copper", x, 36.6).box(1.3, 1.2, 27.6, 31.6, "copper", x, 36.6, { top: 0.5 });
      for (const k of [-1.5, -0.5, 0.5, 1.5]) { const reach = x + k * 1.6 + side * 0.8; bar(shape, [x + k, 37.5, 26.8], [reach, 41.4, 29], 1.1, "copper"); bar(shape, [reach, 41.2, 28.8], [reach, 42.3, 31], 0.8, "copper", 0.5); bar(shape, [reach, 41, 28.6], [reach, 42.8, 27.4], 0.5, "copper"); }
      bar(shape, [x, 36.8, 30.6], [x + side * 1.8, 37.6, 33], 0.6, "copper");
    }
    // Glass and iron.
    shape.box(190, 45, 20, 25.2, "steel").box(45, 88, 20, 25.2, "steel", 0, -5).box(44, 26, 20, 25.2, "steel", 0, -56);
    for (const side of [1, -1]) shape.prism(side > 0 ? [[95, -22.5], [101, -18], [106.6, -8], [106.6, 8], [101, 18], [95, 22.5]] : [[-95, 22.5], [-101, 18], [-106.6, 8], [-106.6, -8], [-101, -18], [-95, -22.5]], 20, 25.2, "steel");
    shape.add(glassVault(190, 21.8, 25.2, 15.8, 9.5, [11.5, 11.5]));
    shape.add(glassVault(88, 21.4, 25.2, 15.2, 9, [19, 0]), 0, -4.6, 0, 90);
    const fan = bow(21.4, 25.2, 15.2, 12);
    shape.add(plaque(fan, 0, "glaze", false), 0, 39.4);
    for (let i = 1; i < 12; i++) shape.beam([0, 39.6, 25.4], [fan[i][0], 39.6, fan[i][1]], 0.4, "steel");
    for (const scale of [0.33, 0.66]) shape.cable(fan.map(([x, z]): Point3 => [x * scale, 39.6, 25.2 + (z - 25.2) * scale]), 0.4, "steel");
    const dome = Array.from({ length: 9 }, (_, i): Flat => { const a = Math.PI / 2 * (0.3 + 0.62 * i / 8); return [35 * Math.cos(a), 25.2 + 25 * Math.sin(a)]; });
    shape.lathe(dome, 32, "glaze");
    for (let i = 0; i < 16; i++) { const a = Math.PI * (i + 0.5) / 8; shape.cable(dome.map(([r, z]): Point3 => [(r + 0.1) * Math.cos(a), (r + 0.1) * Math.sin(a), z + 0.1]), 0.6, "steel"); }
    for (const k of [2, 4, 6]) shape.lathe([[dome[k][0] + 0.1, dome[k][1] - 0.3], [dome[k][0] + 0.4, dome[k][1] - 0.2], [dome[k][0] + 0.2, dome[k][1] + 0.5]], 32, "steel");
    shape.lathe([[5.2, 49], [5.2, 50.6], [4.2, 50.8]], 16, "steel").lathe([[3.6, 50.6], [3.6, 52.4]], 16, "glaze").lathe([[3.5, 52.4], [4.3, 52.4], [2.8, 53.6], [0.8, 54.4], [0.25, 57]], 16, "steel");
  },
};

const chaillotAt: Flat = [-453.4, 424.6];
const chaillot: Landmark = {
  name: "Palais de Chaillot", at: chaillotAt, heading: 135, clears: area(chaillotAt, 135, -96, -50, 96, 14), height: 32.6,
  build(shape) {
    // One side, x > 0; the other mirrors it. Inner is the hollow side, towards the gardens and the river.
    const inner: Flat[] = [[69, -2], [89, -0.4], [108, 2.2], [124, 6], [140, 12.6], [152, 18.6], [162, 26], [168, 32.6], [172, 39.5], [175, 48], [176.6, 56]];
    const outer: Flat[] = [[69, -30.4], [89, -28.4], [108, -26], [130, -20.8], [151, -12], [168, -3.4], [180, 5], [188, 13.6], [195, 23.4], [200.6, 34], [204.4, 47]];
    const half = new Shape(), wing = new Shape(), top = 23, tall = plaque(oblong(2.1, 5.4, 18.6), 0.2, "slate", false).add(plaque(oblong(2.1, 1.2, 4), 0.2, "slate", false)), pier = plaque(oblong(1.1, 0, 20), 0.6, "limestone");
    const at = ([x, y]: Flat, z: number): Point3 => [x, y, z];
    const band = (low: number, high: number, grow: number, surface: Surface) => {
      for (let i = 0; i + 1 < inner.length; i++) {
        const move = (line: readonly Flat[], k: number, sign: number): Flat => { const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [line[k][0] - sign * (b[1] - a[1]) / l * grow, line[k][1] + sign * (b[0] - a[0]) / l * grow]; };
        const a = move(outer, i, -1), b = move(outer, i + 1, -1), c = move(inner, i + 1, 1), d = move(inner, i, 1);
        wing.face([at(a, low), at(b, low), at(b, high), at(a, high)], surface).face([at(c, low), at(d, low), at(d, high), at(c, high)], surface).face([at(a, high), at(b, high), at(c, high)], surface).face([at(a, high), at(c, high), at(d, high)], surface);
        if (grow > 0) wing.face([at(c, low), at(b, low), at(a, low)], surface).face([at(d, low), at(c, low), at(a, low)], surface);
      }
    };
    band(0, 20, 0, "limestone"); band(20, 21.4, 0.7, "limestone"); band(21.4, top, -0.6, "limestone");
    const bays = (a: Flat, b: Flat) => { const count = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4.2)), piece = new Shape().add(tall).add(pier, 2.1); along(wing, a, b, count, piece); };
    for (let i = 0; i + 1 < inner.length; i++) { bays(outer[i], outer[i + 1]); bays(inner[i + 1], inner[i]); }
    half.add(wing);
    const block = (outline: Flat[], high: number, bay: number) => {
      const mx = outline.reduce((s, p) => s + p[0], 0) / outline.length, my = outline.reduce((s, p) => s + p[1], 0) / outline.length, grown = (d: number) => outline.map(([x, y]): Flat => { const l = Math.hypot(x - mx, y - my); return [x + (x - mx) / l * d, y + (y - my) / l * d]; });
      half.prism(outline, 0, high - 3, "limestone").prism(grown(1), high - 3, high - 1.4, "limestone", { floor: true }).prism(grown(-0.7), high - 1.4, high, "limestone");
      around(half, outline, bay, new Shape().add(plaque(oblong(2.4, 7, high - 5.4), 0.2, "slate", false)).add(plaque(oblong(2.4, 1, 5), 0.2, "slate", false)));
      around(half, outline, bay, plaque(oblong(1.4, 0, high - 3), 0.8, "limestone"), true);
    };
    // The end pavilion, then the great one beside the esplanade with its bays forward and back.
    block([[177, 50], [205, 46.6], [212, 49], [212, 75], [206.5, 80], [189, 80], [178.5, 75]], 26, 4.6);
    block(boxOutline(42, 45, 49.3, -23.5), 30, 5.2);
    block([[37.6, -51.6], [62, -51.6], [62, -45], [37.6, -45]], 27, 4.9);
    block([[35.4, -2], [64, -2], [64, 3.6], [59.4, 6.6], [40, 6.6], [35.4, 3.6]], 27, 4.8);
    half.box(22, 24, 30, 32.6, "limestone", 49.3, -23.5);
    // Gilded figures along the esplanade.
    for (const y of [-36, -26, -16, -6]) half.box(1.7, 1.7, 0.6, 2.8, "granite", 24.3, y).box(1.1, 1, 2.8, 5.4, "gold", 24.3, y, { top: 0.7 }).box(0.5, 0.5, 5.4, 6, "gold", 24.3, y);
    shape.add(half);
    for (const { points, surface, look } of half.faces) shape.faces.push({ surface, look, points: points.map(([x, y, z]): Point3 => [-x, y, z]).reverse() });
    shape.box(56, 46, 0, 0.6, "granite", 0, -21);
  },
};

/** A winged horse held by a figure of Fame, in gilded bronze, walking towards +x. */
function pegasus(): Shape {
  const shape = new Shape();
  shape.lathe([[0.1, -1.7], [0.75, -1.3], [0.85, -0.4], [0.72, 0.4], [0.85, 1.1], [0.3, 1.7]], 8, "gold");
  // The body was turned upright; lay it along x.
  const body = shape.faces.splice(0).map(({ points, surface, look }) => ({ surface, look, points: points.map(([x, y, z]): Point3 => [z, y, 2.6 - x + z * 0.12]) }));
  shape.faces.push(...body);
  shape.beam([1.3, 0, 3], [2.1, 0, 4.4], 0.95, "gold", 0.6); bar(shape, [1.9, 0, 4.5], [2.9, 0, 4], 0.6, "gold", 0.36); shape.cable([[-1.6, 0, 2.6], [-2.3, 0, 2.3], [-2.4, 0, 1]], 0.35, "gold");
  for (const [x, y, forward] of [[1.1, 0.45, 0.9], [1.1, -0.45, -0.1], [-1.2, 0.45, -0.5], [-1.2, -0.45, 0.3]]) shape.beam([x, y, 2.4], [x + forward, y, forward > 0.5 ? 1.7 : 1.2], 0.5, "gold", 0.32).beam([x + forward, y, forward > 0.5 ? 1.7 : 1.2], [x + forward * 0.8, y, forward > 0.5 ? 0.8 : 0], 0.32, "gold", 0.26);
  for (const side of [1, -1]) { const wing: Point3[] = [[0.7, side * 0.6, 3], [0.2, side * 1.5, 4.9], [-1.4, side * 2, 5.5], [-1.1, side * 0.9, 3.4]]; for (const t of [[0, 1, 2], [0, 2, 3]]) shape.sheet(t.map((i) => wing[i]), "gold"); }
  // Fame at its shoulder, one arm raised with the trumpet.
  shape.lathe([[0.7, 0], [0.5, 1.4], [0.42, 2.3], [0.2, 2.6], [0.32, 2.9], [0.05, 3.3]], 8, "gold", 0.9, -1.4);
  shape.cable([[0.9, -1.4, 2.2], [1.4, -1.5, 3.4], [2.5, -1.5, 4]], 0.26, "gold");
  return shape;
}

const alexandreAt: Flat = [1396.5, 584];
/** Pont Alexandre III. In the scene its road lies at street level: what shows are the parapets with their lamps, and the four pylons with gilded horses. */
const alexandre: Landmark = {
  name: "Pont Alexandre III", at: alexandreAt, heading: 4.4, clears: area(alexandreAt, 4.4, -30, -74, 30, 74), height: 22.6,
  build(shape) {
    const HALF = 20, END = 60, horse = pegasus();
    for (const side of [1, -1]) {
      const x = side * HALF;
      // Pavement, a cast-iron edge with gilded garlands, and the balustrade.
      shape.box(8.6, 2 * END, 0, 0.35, "limestone", side * 15.7, 0).box(0.5, 2 * END, 0, 0.5, "steel", x + side * 0.2, 0);
      shape.box(0.7, 2 * END, 0.35, 0.7, "limestone", x, 0).box(0.9, 2 * END, 1.3, 1.6, "limestone", x, 0, { floor: true });
      for (let i = 0; i < 36; i++) shape.prism(ringOutline(0.26, 4, x, -END + 1.5 + i * (2 * END - 3) / 35), 0.7, 1.3, "limestone", { roof: null });
      // Eight tall lamps a side, each with a ring of globes; children dance round the four at the ends.
      for (let i = 0; i < 8; i++) {
        const y = (i - 3.5) * 15.4;
        shape.box(1.5, 1.7, 0.35, 2, "limestone", x, y).lathe([[0.6, 2], [0.34, 2.6], [0.2, 3.2], [0.17, 5.6], [0.4, 5.9], [0.1, 6.2]], 6, "iron", x, y);
        for (const [a, b] of ringOutline(0.95, 5, x, y)) { shape.beam([x, y, 5], [a, b, 5.5], 0.14, "gold"); shape.lathe([[0.06, 5.5], [0.36, 5.95], [0.06, 6.4]], 6, "lamp", a, b); }
        shape.lathe([[0.06, 6.2], [0.36, 6.6], [0.36, 6.9], [0.06, 7.2]], 6, "lamp", x, y);
        if (i === 0 || i === 7) for (const [a, b] of ringOutline(0.8, 4, x, y, 45)) shape.lathe([[0.3, 2], [0.26, 2.7], [0.14, 2.9], [0.18, 3.1], [0.03, 3.3]], 6, "gold", a, b);
      }
      // The nymphs over the keystone.
      shape.box(1.2, 5, 0, 1.9, "copper", x + side * 0.7, 0).lathe([[0.2, 0.6], [1, 1.1], [0.8, 1.9], [0.2, 2.6]], 8, "gold", x + side * 1.2, 0);
    }
    // The pylons, where the map has them: a column at each corner, a deep cornice, and the horses on top.
    for (const [x, y] of [[-24.3, 63.3], [24.4, 68], [24.3, -63.3], [-24.4, -68]]) {
      const stone = new Shape().box(6.6, 6.6, 0, 0.8, "granite").box(6, 6, 0.8, 3.6, "limestone").box(6.4, 6.4, 3.6, 4.1, "marble", 0, 0, { floor: true }).box(3.9, 3.9, 4.1, 13.2, "limestone", 0, 0, { roof: null });
      for (const [a, b] of boxOutline(4.7, 4.7)) stone.lathe([[0.66, 4.1], [0.66, 4.5], [0.5, 4.6], [0.43, 12], [0.7, 12.9], [0.7, 13.2]], 10, "marble", a, b);
      stone.box(6, 6, 13.2, 14.4, "limestone", 0, 0, { floor: true }).box(6.9, 6.9, 14.4, 15.2, "marble", 0, 0, { floor: true }).box(5.4, 5.4, 15.2, 17, "limestone").box(5.8, 5.8, 16.7, 17.1, "marble", 0, 0, { floor: true });
      for (const turn of [0, 90, 180, 270]) stone.add(new Shape().add(plaque(arched(1.8, 5, 9.6), 0.12, "granite", false)).add(plaque(ringOutline(0.7, 8, 0, 11.9), 0.3, "gold")), -1.95 * Math.sin(turn * Math.PI / 180), 1.95 * Math.cos(turn * Math.PI / 180), 0, turn);
      // A seated France at the foot, towards the road's end.
      const out = Math.sign(y); stone.box(2.6, 1.8, 0, 2.6, "limestone", 0, out * 3.9).lathe([[1, 2.6], [0.9, 3.6], [0.6, 4.6], [0.25, 5.1], [0.36, 5.5], [0.05, 6]], 8, "marble", 0, out * 3.7);
      shape.add(stone, x, y).add(horse, x, y, 17.1, x > 0 ? 180 : 0);
    }
  },
};

const militaireAt: Flat = [650.5, -648];
/** École Militaire: the long front that closes the Champ de Mars, a portico and a square dome in its middle. The wings behind stay as mapped. */
const ecoleMilitaire: Landmark = {
  name: "École Militaire", at: militaireAt, heading: 315.5, clears: area(militaireAt, 315.5, -52, -22, 52, 16), height: 37,
  build(shape) {
    const FRONT = 10.6, BACK = -9.8;
    const low = plaque(arched(1.7, 1.4, 4.4, 6), 0.12, "slate", false), high = plaque(oblong(1.6, 7.6, 11), 0.12, "slate", false).add(plaque(oblong(2.2, 11.2, 11.6), 0.4, "marble")), pier = plaque(oblong(0.8, 6.6, 13), 0.3, "limestone");
    /** Two storeys of stone with a slate roof, on a rectangle [x0, x1, y0, y1]. */
    const house = (x0: number, x1: number, y0: number, y1: number, eaves: number, ridge: number, bays: boolean) => {
      const x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = x1 - x0, d = y1 - y0;
      shape.box(w + 0.4, d + 0.4, 0, 1, "granite", x, y).box(w, d, 1, eaves, "limestone", x, y, { roof: null }).box(w + 0.5, d + 0.5, 6, 6.5, "marble", x, y, { floor: true }).box(w + 1.2, d + 1.2, eaves, eaves + 0.7, "marble", x, y, { floor: true });
      const eave = boxOutline(w, d, x, y), top = w > d ? boxOutline(w - d * 0.7, 0.8, x, y) : boxOutline(0.8, Math.max(0.8, d - w * 0.7), x, y);
      shape.loft(eave.map(([a, b]): Point3 => [a, b, eaves + 0.7]), top.map(([a, b]): Point3 => [a, b, ridge]), "slate").face(top.map(([a, b]): Point3 => [a, b, ridge]), "slate");
      if (bays) for (const [a, b] of [[[x1, y1], [x0, y1]], [[x0, y0], [x1, y0]]] as [Flat, Flat][]) { const count = Math.round(w / 3.6); along(shape, a, b, count, low); along(shape, a, b, count, high); along(shape, a, b, count, pier, true); }
    };
    house(-36, -8.6, BACK, FRONT, 13.4, 19, true); house(8.6, 36, BACK, FRONT, 13.4, 19, true);
    // Pavilions at both ends, a little forward of the front.
    for (const side of [1, -1]) {
      house(side > 0 ? 35.8 : -50.2, side > 0 ? 50.2 : -35.8, -19, FRONT + 1, 13.8, 21.4, true);
      for (const y of [-13, -5, 4]) for (const piece of [low, high]) shape.add(piece, side * 50.2, y, 0, side > 0 ? -90 : 90);
      for (const x of [14, 20, 26, 32]) for (const s of [1, -1]) shape.box(1.6, 1.6, 14.1, 16.4, "limestone", side * x, 0.4 + s * 8.8).gable(2, 2.6, 16.4, 17.6, "slate", "y", side * x, 0.4 + s * 8.4);
      for (const x of [16, 30]) shape.box(1.4, 2.6, 16, 21, "limestone", side * x, 0.4);
    }
    // The middle: eight giant columns before the wall, a pediment, and the attic under the dome.
    const M = 8.8;
    shape.box(2 * M + 0.6, 24.6, 0, 1.2, "granite", 0, 1.2).box(2 * M, 20.4, 1.2, 19.4, "limestone", 0, 0.6);
    for (const [y, face] of [[12.6, 1], [-11.6, -1]]) {
      const piece = (p: Shape, x: number, z = 0) => shape.add(p, x, face > 0 ? 10.8 : -9.6, z, face > 0 ? 0 : 180);
      for (const x of [-6.2, 0, 6.2]) { piece(plaque(arched(2.1, 1.2, 5, 6), 0.12, "iron", false), x); piece(plaque(oblong(2, 8.4, 12.4), 0.12, "slate", false), x); }
      for (const x of [-7.9, -3.9, 3.9, 7.9]) shape.box(1.8, 1.8, 1.2, 2, "marble", x, y).lathe([[0.82, 2], [0.78, 3], [0.68, 13.2], [1, 14.4], [1, 14.8]], 12, "marble", x, y);
      shape.box(2 * M + 1, 3.4, 14.8, 16.4, "limestone", 0, y - face * 0.7, { floor: true }).box(2 * M + 2, 4.2, 16.4, 17.2, "marble", 0, y - face * 0.6, { floor: true });
      shape.gable(2 * M + 1.6, 4, 17.2, 20.6, "marble", "y", 0, y - face * 0.6, "limestone");
      shape.add(plaque([[-6, 17.8], [6, 17.8], [0, 19.8]], 0.2, "granite", false), 0, y + face * 1.4, 0, face > 0 ? 0 : 180);
    }
    shape.box(2 * M + 1, 21, 19.4, 20.2, "marble", 0, 0.6, { floor: true }).box(15.4, 15.4, 20.2, 23.2, "limestone", 0, 0.6).box(16.4, 16.4, 23.2, 24, "marble", 0, 0.6, { floor: true });
    // Four curved sides of slate, ribbed at the edges, a round light in each, and the lantern.
    const profile = Array.from({ length: 8 }, (_, i): Flat => { const a = i / 7 * 1.22; return [7.5 * Math.cos(a), 24 + 8.4 * Math.sin(a) / Math.sin(1.22)]; });
    for (let i = 0; i + 1 < profile.length; i++) { const [a, z] = profile[i], [b, w] = profile[i + 1]; shape.loft(boxOutline(2 * a, 2 * a, 0, 0.6).map(([x, y]): Point3 => [x, y, z]), boxOutline(2 * b, 2 * b, 0, 0.6).map(([x, y]): Point3 => [x, y, w]), "slate"); }
    for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) shape.cable(profile.map(([r, z]): Point3 => [sx * r, 0.6 + sy * r, z + 0.1]), 0.5, "gold");
    for (const turn of [0, 90, 180, 270]) { const a = turn * Math.PI / 180, dormer = new Shape().box(3, 2.2, 24, 27.4, "limestone", 0, -1).add(plaque(ringOutline(0.95, 12, 0, 26), 0.2, "marble"), 0, 0.1).add(plaque(ringOutline(0.7, 12, 0, 26), 0.25, "iron", false), 0, 0.1).gable(3.6, 2.6, 27.4, 28.6, "marble", "y", 0, -0.9); shape.add(dormer, -7.4 * Math.sin(a), 0.6 + 7.4 * Math.cos(a), 0, turn); }
    shape.box(6.2, 6.2, 32.3, 33, "marble", 0, 0.6, { floor: true }).box(2.4, 2.4, 33, 34.8, "slate", 0, 0.6).lathe([[0.5, 34.8], [0.7, 35.3], [0.2, 35.8], [0.1, 37]], 8, "gold", 0, 0.6);
  },
};

export const paris: readonly Landmark[] = [arcDeTriomphe, invalides, montparnasse, grandPalais, chaillot, alexandre, ecoleMilitaire];
