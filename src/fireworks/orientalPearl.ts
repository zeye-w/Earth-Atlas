import type { Point3 } from "./cityMesh.ts";

/**
 * The Oriental Pearl Tower in Shanghai, 468 m tall: spheres strung on three
 * columns. Map data has it as stacks of discs. Faces are counter-clockwise
 * from outside, metres around its foot; `rose` for the spheres.
 */
export function orientalPearl(): Array<{ face: Point3[]; rose: boolean }> {
  const faces: Array<{ face: Point3[]; rose: boolean }> = [];
  const ring = (x: number, y: number, h: number, radius: number, sides: number): Point3[] =>
    Array.from({ length: sides }, (_, i) => { const a = 2 * Math.PI * i / sides; return [x + radius * Math.cos(a), y + radius * Math.sin(a), h]; });
  const tube = (low: Point3[], high: Point3[], rose = false) => low.forEach((point, i) => {
    const j = (i + 1) % low.length;
    faces.push({ face: [point, low[j], high[j], high[i]], rose });
  });
  const column = (x: number, y: number, radius: number, low: number, high: number, top = radius, sides = 12) => {
    tube(ring(x, y, low, radius, sides), ring(x, y, high, top, sides));
    faces.push({ face: ring(x, y, high, top, sides), rose: false });
  };
  const sphere = (h: number, radius: number, sides: number) => {
    const bands = sides / 2;
    for (let k = 0; k < bands; k++) {
      const at = (step: number) => { const a = Math.PI * (step / bands - 0.5); return ring(0, 0, h + radius * Math.sin(a), Math.max(0.05, radius * Math.cos(a)), sides); };
      tube(at(k), at(k + 1), true);
    }
  };

  for (let k = 0; k < 3; k++) {
    const angle = Math.PI / 2 + k * 2 * Math.PI / 3, cos = Math.cos(angle), sin = Math.sin(angle);
    column(9 * cos, 9 * sin, 4.5, 0, 280);
    // Slanting props from the ground to the lower sphere, between the columns.
    const px = Math.cos(angle + Math.PI / 3), py = Math.sin(angle + Math.PI / 3);
    tube(ring(56 * px, 56 * py, 0, 3.8, 10), ring(12 * px, 12 * py, 82, 3.8, 10));
  }
  column(0, 0, 30, 0, 9, 27, 32);
  sphere(97, 25, 28);
  for (const h of [138, 160, 182, 204, 226]) sphere(h, 6.5, 12);
  sphere(272, 22.5, 28);
  column(0, 0, 5, 290, 336, 4);
  sphere(342, 8, 16);
  column(0, 0, 3, 349, 400, 2);
  column(0, 0, 1.6, 400, 440, 1.1, 8);
  column(0, 0, 0.8, 440, 468, 0.4, 6);
  return faces;
}
