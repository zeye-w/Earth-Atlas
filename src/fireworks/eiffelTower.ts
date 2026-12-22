import type { Point3 } from "./cityMesh.ts";

/**
 * The Eiffel Tower as an open iron frame, 330 m tall. Map data has it as a few
 * solid blocks. Faces are counter-clockwise from outside, metres around its
 * foot; its sides stand at 45 degrees to north.
 */
const outer = (h: number) => 59 * Math.exp(-h / 80) + 3.5;
const legWidth = (h: number) => 25 * Math.exp(-h / 115);
const LEG_LEVELS = [0, 14, 28, 42, 57, 72, 86, 100, 115];
const SHAFT_LEVELS = [115, 132, 149, 166, 183, 200, 216, 232, 247, 262, 276];

const turn = ([x, y, z]: Point3): Point3 => [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2, z];

export function eiffelTower(): Point3[][] {
  const faces: Point3[][] = [];
  /** Four sides between two outlines, and a lid. */
  const tube = (low: Point3[], high: Point3[], lid = false) => {
    low.forEach((point, i) => { const j = (i + 1) % low.length; faces.push([point, low[j], high[j], high[i]]); });
    if (lid) faces.push(high);
  };
  const square = (x: number, y: number, half: number, h: number): Point3[] => [[x - half, y - half, h], [x + half, y - half, h], [x + half, y + half, h], [x - half, y + half, h]];
  const box = (x: number, y: number, halfX: number, halfY: number, low: number, high: number) => {
    const at = (h: number): Point3[] => [[x - halfX, y - halfY, h], [x + halfX, y - halfY, h], [x + halfX, y + halfY, h], [x - halfX, y + halfY, h]];
    tube(at(low), at(high), true);
    faces.push(at(low).reverse());
  };
  const beam = (a: Point3, b: Point3, width: number) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], length = Math.hypot(...d), [dx, dy, dz] = d.map((v) => v / length);
    // u is level and square to the beam, v = d x u.
    const flat = Math.hypot(dx, dy), ux = flat > 1e-3 ? -dy / flat : 1, uy = flat > 1e-3 ? dx / flat : 0;
    const vx = -dz * uy, vy = dz * ux, vz = dx * uy - dy * ux, r = width / 2;
    const ring = (p: Point3): Point3[] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, t]) => [p[0] + r * (s * ux + t * vx), p[1] + r * (s * uy + t * vy), p[2] + r * t * vz]);
    tube(ring(a), ring(b));
  };
  /** Corner posts, crossed braces and a slim solid core through a stack of squares. */
  const lattice = (stack: Point3[][], post: number, brace: number, core: number) => {
    for (let k = 0; k + 1 < stack.length; k++) {
      const low = stack[k], high = stack[k + 1];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        beam(low[i], high[i], post);
        beam(low[i], high[j], brace); beam(low[j], high[i], brace);
        beam(high[i], high[j], brace);
      }
      const inner = (points: Point3[]): Point3[] => {
        const x = (points[0][0] + points[2][0]) / 2, y = (points[0][1] + points[2][1]) / 2;
        return points.map((p) => [x + (p[0] - x) * core, y + (p[1] - y) * core, p[2]]);
      };
      tube(inner(low), inner(high));
    }
  };

  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    lattice(LEG_LEVELS.map((h) => { const half = legWidth(h) / 2, at = outer(h) - half; return square(sx * at, sy * at, half, h); }), 2.6, 1.3, 0.4);
    box(sx * 50, sy * 50, 14.5, 14.5, 0, 4);
  }
  lattice(SHAFT_LEVELS.map((h) => square(0, 0, outer(h), h)), 2.2, 1.1, 0.4);

  // The arches between the legs.
  const arch = (angle: number): Point3 => { const h = 8 + 41 * Math.sin(angle); return [38 * Math.cos(angle), -outer(h) + 1, h]; };
  const rotated = ([x, y, z]: Point3, side: number): Point3 => side === 0 ? [x, y, z] : side === 1 ? [-y, x, z] : side === 2 ? [-x, -y, z] : [y, -x, z];
  for (let side = 0; side < 4; side++) for (let k = 0; k < 12; k++) beam(rotated(arch(Math.PI * k / 12), side), rotated(arch(Math.PI * (k + 1) / 12), side), 2.6);

  // First floor: a gallery around an open middle. Then the second, the third and the top.
  for (const s of [1, -1]) { box(0, s * 27, 36, 9, 55, 61); box(s * 27, 0, 9, 18, 55, 61); }
  box(0, 0, 20.5, 20.5, 113, 119);
  box(0, 0, 8.5, 8.5, 274, 280);
  box(0, 0, 5, 5, 280, 293);
  box(0, 0, 2.6, 2.6, 293, 304);
  box(0, 0, 0.9, 0.9, 304, 330);
  return faces.map((face) => face.map(turn));
}
