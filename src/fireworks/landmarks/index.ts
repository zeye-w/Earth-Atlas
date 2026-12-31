import type { Point3 } from "../cityMesh.ts";
import { beijing } from "./beijing.ts";
import { capeTown } from "./capeTown.ts";
import { dubai } from "./dubai.ts";
import { hongKong } from "./hongKong.ts";
import { london } from "./london.ts";
import { manchester } from "./manchester.ts";
import { newYork } from "./newYork.ts";
import { papeete } from "./papeete.ts";
import { paris } from "./paris.ts";
import { reykjavik } from "./reykjavik.ts";
import { shanghai } from "./shanghai.ts";
import { Shape, type Landmark, type ModelFace } from "./shape.ts";
import { sydney } from "./sydney.ts";
import { tokyo } from "./tokyo.ts";
import { washington } from "./washington.ts";
import { zermatt } from "./zermatt.ts";

/** Landmarks modelled by hand in place of their mapped blocks, by the city's middle. The shapes are simplified from public knowledge of the buildings. */
export const LANDMARKS: Readonly<Record<string, readonly Landmark[]>> = { beijing, shanghai, washington, london, paris, tokyo, "new-york": newYork, zermatt, sydney, dubai, "hong-kong": hongKong, reykjavik, manchester, "cape-town": capeTown, papeete };
const MIDDLES: readonly (readonly [string, number, number])[] = [
  ["beijing", 116.4605, 39.9087], ["shanghai", 121.501, 31.237], ["washington", -77.0353, 38.8895], ["london", -0.0837, 51.5138], ["paris", 2.2945, 48.8584], ["tokyo", 139.7671, 35.6812], ["new-york", -74.0113, 40.7075], ["zermatt", 7.7491, 46.0207],
  ["sydney", 151.211, -33.86], ["dubai", 55.276, 25.196], ["hong-kong", 114.162, 22.285], ["reykjavik", -21.933, 64.146], ["manchester", -2.249, 53.477], ["cape-town", 18.42, -33.914], ["papeete", -149.5665, -17.5375],
];
export function landmarksOf(plan: { longitude?: number; latitude?: number }): readonly Landmark[] {
  const { longitude, latitude } = plan;
  if (longitude === undefined || latitude === undefined) return [];
  const city = MIDDLES.find(([, east, north]) => Math.abs(east - longitude) < 0.01 && Math.abs(north - latitude) < 0.01);
  return city ? LANDMARKS[city[0]] : [];
}

/** Round a landmark at the city's edge the streets and houses go on this far, metres. */
const OUTPOST_M = 480;
/** The landmark beyond the ordinary edge (`reach` metres from the middle), if there is one: x, y and radius of its surroundings. */
export function outpostOf(plan: { longitude?: number; latitude?: number }, reach: number): [number, number, number] | null {
  const far = landmarksOf(plan).filter(({ at }) => Math.hypot(...at) > reach * 0.93).sort((a, b) => Math.hypot(...b.at) - Math.hypot(...a.at))[0];
  return far ? [far.at[0], far.at[1], OUTPOST_M] : null;
}

/** Whether a mapped building with its middle at (x, y) gives way. */
export function replaces({ clears, at }: Landmark, x: number, y: number): boolean {
  if (typeof clears === "number") return Math.hypot(x - at[0], y - at[1]) < clears;
  let inside = false;
  for (let i = 0, j = clears.length - 1; i < clears.length; j = i++) {
    const [ax, ay] = clears[i], [bx, by] = clears[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** The model's faces where it stands in the city. */
export function placed({ at, heading, build }: Landmark): ModelFace[] {
  const shape = new Shape(), c = Math.cos(heading * Math.PI / 180), s = Math.sin(heading * Math.PI / 180);
  build(shape);
  return shape.faces.map(({ points, ...rest }) => ({ ...rest, points: points.map(([x, y, z]): Point3 => [at[0] + x * c + y * s, at[1] - x * s + y * c, z]) }));
}
