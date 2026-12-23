import type { CityOrbit } from "./cityCamera.ts";
import type { CityPlan } from "./cityPlan.ts";

const degrees = (value: number) => value * Math.PI / 180;
/** What differs in a place among mountains, by city id. */
export interface MountainPlace {
  /** The first look at it: towards its peak, up the valley. */
  start: CityOrbit;
  /** Towards the "day" and the "dusk" Sun (east, north, up): from where the peak's sides in view are lit. */
  day: readonly [number, number, number]; dusk: readonly [number, number, number];
  cars: number; trees: number;
}
export const MOUNTAINS: Readonly<Record<string, MountainPlace>> = {
  // Private cars stay in the valley below: a few small electric ones carry people and goods.
  zermatt: { start: { east: -170, north: -260, distance: 1_250, heading: degrees(235), pitch: degrees(-5) }, day: [0.62, 0.12, 0.62], dusk: [-0.74, 0.62, 0.115], cars: 36, trees: 30_000 },
};
export const terrainUrl = (id: string) => `/data/cities/${id}-terrain.bin`;

/** Streets of a village without cars are mapped as footways and service roads: those among the houses are lit and driven on, tracks out in the meadows are not. */
export function villageRoads({ roads, unit }: Pick<CityPlan, "roads" | "unit">): CityPlan["roads"] {
  return roads.map(([kind, lanes, line]) => kind < 4 ? [kind, lanes, line] : Math.hypot(line[0], line[1]) * unit < 1_250 ? [4, 1, line] : [5, 0, line]);
}
