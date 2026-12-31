import type { Point3 } from "../cityMesh.ts";

/**
 * Building blocks for landmark models. A model stands around its own origin,
 * metres, z up; its +y side faces the landmark's `heading`. Everything makes
 * flat, convex faces, counter-clockwise from outside.
 */

/** Painted or natural surfaces, floodlit at night; `glaze` mirrors the sky; `lamp` shines at night. The last four have rows of windows, on upright walls only. */
export const MATERIALS = {
  marble: "#f1eee6", limestone: "#d8ccb2", granite: "#a7a199", brick: "#a5543f", copper: "#7ea894", slate: "#55606b", gold: "#d9ab3c", white: "#eceeef", steel: "#8f979d", iron: "#4b5056", orange: "#d4512d", lawn: "#6f8a4c", asphalt: "#55585c", red: "#b5303a", ochre: "#e8c66e", rose: "#dba79c", glaze: "#8fa9b8", lamp: "#ffe2b0",
} as const;
export type Solid = keyof typeof MATERIALS;
export type Windowed = "glass" | "paleGlass" | "stoneWindows" | "brickWindows";
export type Surface = Solid | Windowed;
/** `look` picks the pattern of a windowed wall (facadeLook). */
export interface ModelFace { points: Point3[]; surface: Surface; look: number }

const hash = (x: number, y: number) => {
  const fract = (v: number) => v - Math.floor(v), q = [fract(x * 0.1031), fract(y * 0.1031), fract(x * 0.1031)], d = q[0] * (q[1] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33);
  return fract((q[0] + d + q[1] + d) * (q[2] + d));
};
/** A number whose glass wall (cityFacade.ts) has level bands of windows, upright fins, or a grid; `variant` for another one of the kind. */
export function facadeLook(pattern: "bands" | "fins" | "grid", variant = 0): number {
  const [low, high] = pattern === "bands" ? [0.12, 0.33] : pattern === "fins" ? [0.37, 0.53] : [0.60, 0.98];
  for (let number = 101, found = 0; ; number++) { const seed = hash(number, 7); if (seed > low && seed < high && found++ === variant) return number; }
}

type Outline = readonly (readonly [number, number])[];
/** A regular outline around a point, counter-clockwise. `turn` in degrees. */
export const ringOutline = (radius: number, sides: number, x = 0, y = 0, turn = 0): [number, number][] =>
  Array.from({ length: sides }, (_, i) => { const a = 2 * Math.PI * i / sides + turn * Math.PI / 180; return [x + radius * Math.cos(a), y + radius * Math.sin(a)]; });
export const boxOutline = (wide: number, deep: number, x = 0, y = 0): [number, number][] =>
  [[x - wide / 2, y - deep / 2], [x + wide / 2, y - deep / 2], [x + wide / 2, y + deep / 2], [x - wide / 2, y + deep / 2]];

export class Shape {
  readonly faces: ModelFace[] = [];
  /** For windowed walls made from now on. */
  look = facadeLook("grid");

  /** One flat convex face, counter-clockwise from outside. */
  face(points: readonly Point3[], surface: Surface): this { this.faces.push({ points: [...points], surface, look: this.look }); return this; }

  /** Seen from both sides, for thin sheets. */
  sheet(points: readonly Point3[], surface: Surface): this { return this.face(points, surface).face([...points].reverse(), surface); }

  /** Walls between a lower and an upper loop of as many points each (counter-clockwise from above); quads that are not flat are split in two. */
  loft(low: readonly Point3[], high: readonly Point3[], surface: Surface): this {
    low.forEach((a, i) => {
      const j = (i + 1) % low.length, b = low[j], c = high[j], d = high[i];
      const u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), w = d.map((x, k) => x - a[k]);
      const twist = Math.abs(u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0]));
      if (twist > 0.5) this.face([a, b, c], surface).face([a, c, d], surface); else this.face([a, b, c, d], surface);
    });
    return this;
  }

  /** An upright body over a CONVEX outline; `top` scales the outline at the upper end about its middle. Lids get `roof`. */
  prism(outline: Outline, low: number, high: number, surface: Surface, { roof = surface as Surface | null, top = 1, floor = false }: { roof?: Surface | null; top?: number; floor?: boolean } = {}): this {
    const mx = outline.reduce((s, p) => s + p[0], 0) / outline.length, my = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const lower = outline.map(([x, y]): Point3 => [x, y, low]), upper = outline.map(([x, y]): Point3 => [mx + (x - mx) * top, my + (y - my) * top, high]);
    this.loft(lower, upper, surface);
    if (roof) this.face(upper, roof);
    if (floor) this.face([...lower].reverse(), surface);
    return this;
  }

  box(wide: number, deep: number, low: number, high: number, surface: Surface, x = 0, y = 0, options: Parameters<Shape["prism"]>[4] = {}): this { return this.prism(boxOutline(wide, deep, x, y), low, high, surface, options); }

  /** Turned about an upright axis: a profile of [radius, height] from the bottom up. */
  lathe(profile: readonly (readonly [number, number])[], sides: number, surface: Surface, x = 0, y = 0, turn = 0): this {
    const ring = ([radius, z]: readonly [number, number]) => ringOutline(Math.max(radius, 0.02), sides, x, y, turn).map(([a, b]): Point3 => [a, b, z]);
    for (let i = 0; i + 1 < profile.length; i++) this.loft(ring(profile[i]), ring(profile[i + 1]), surface);
    if (profile.at(-1)![0] > 0.05) this.face(ring(profile.at(-1)!), surface);
    return this;
  }

  /** A dome over a drum: `rise` high on a base of `radius`. */
  dome(radius: number, low: number, rise: number, sides: number, surface: Surface, x = 0, y = 0, rings = 7): this {
    return this.lathe(Array.from({ length: rings + 1 }, (_, i) => { const a = Math.PI / 2 * i / rings; return [radius * Math.cos(a), low + rise * Math.sin(a)] as const; }), sides, surface, x, y);
  }

  /** A gabled roof on a wide × deep base with its ridge along x ("x") or y ("y"), gables included. */
  gable(wide: number, deep: number, low: number, high: number, surface: Surface, ridge: "x" | "y", x = 0, y = 0, ends: Surface = surface): this {
    const [a, b, c, d] = boxOutline(wide, deep, x, y).map(([px, py]): Point3 => [px, py, low]);
    if (ridge === "x") {
      const p: Point3 = [x - wide / 2, y, high], q: Point3 = [x + wide / 2, y, high];
      return this.face([a, b, q, p], surface).face([c, d, p, q], surface).face([b, c, q], ends).face([d, a, p], ends);
    }
    const p: Point3 = [x, y - deep / 2, high], q: Point3 = [x, y + deep / 2, high];
    return this.face([b, c, q, p], surface).face([d, a, p, q], surface).face([a, b, p], ends).face([c, d, q], ends);
  }

  /** A straight bar with a square section. */
  beam(a: Point3, b: Point3, width: number, surface: Surface, end = width): this {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], length = Math.hypot(...d) || 1, [dx, dy, dz] = d.map((v) => v / length);
    const flat = Math.hypot(dx, dy), ux = flat > 1e-3 ? -dy / flat : 1, uy = flat > 1e-3 ? dx / flat : 0;
    const vx = -dz * uy, vy = dz * ux, vz = dx * uy - dy * ux;
    const ring = (p: Point3, r: number): Point3[] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, t]): Point3 => [p[0] + r * (s * ux + t * vx), p[1] + r * (s * uy + t * vy), p[2] + r * t * vz]);
    return this.loft(ring(a, width / 2), ring(b, end / 2), surface);
  }

  /** Bars from point to point. */
  cable(points: readonly Point3[], width: number, surface: Surface): this { for (let i = 0; i + 1 < points.length; i++) this.beam(points[i], points[i + 1], width, surface); return this; }

  /** `count` round columns in a row from a to b. */
  columns(a: readonly [number, number], b: readonly [number, number], count: number, low: number, high: number, radius: number, surface: Surface, sides = 8): this {
    for (let i = 0; i < count; i++) { const t = count > 1 ? i / (count - 1) : 0.5; this.prism(ringOutline(radius, sides, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), low, high, surface, { roof: null, top: 0.86 }); }
    return this;
  }

  /** Another shape set into this one, turned by `turn` degrees counter-clockwise and moved. */
  add(other: Shape, x = 0, y = 0, z = 0, turn = 0): this {
    const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180);
    for (const { points, surface, look } of other.faces) this.faces.push({ surface, look, points: points.map(([a, b, h]): Point3 => [x + a * c - b * s, y + a * s + b * c, z + h]) });
    return this;
  }
}

export interface Landmark {
  /** For people reading the code, and for the preview. */
  name: string;
  /** Where its origin stands: metres east and north of the city's centre. */
  at: readonly [number, number];
  /** Where its +y side faces, degrees clockwise from north. */
  heading: number;
  /** Mapped buildings it replaces: those whose middle lies inside this outline (metres east and north of the city's centre) or this near its origin. */
  clears: number | Outline;
  height: number;
  build(shape: Shape): void;
}
