import { REGIONS } from "../cityViews.ts";
import type { CityOrbit } from "./cityCamera.ts";

/** Where a show is fired in a modelled city (metres east and north of its centre) and how it is first looked at. */
export interface CityStage { east: number; north: number; view: CityOrbit }

const degrees = (value: number) => value * Math.PI / 180;
const stage = (east: number, north: number, lookEast: number, lookNorth: number, distance: number, heading: number, pitch = 6): CityStage =>
  ({ east, north, view: { east: lookEast, north: lookNorth, distance, heading: degrees(heading), pitch: degrees(pitch) } });

/** Over open water or a square where there is one, with the skyline behind. */
export const CITY_STAGES: Readonly<Record<string, CityStage>> = {
  beijing: stage(-420, -120, -250, 0, 2_100, 0),
  shanghai: stage(-900, 60, -550, 150, 2_100, 72),
  washington: stage(420, 0, 150, 0, 1_900, 88),
  london: stage(-60, -640, 0, -350, 1_900, 12),
  paris: stage(260, -290, 60, -90, 1_900, 135),
  tokyo: stage(-650, 60, -400, 60, 2_000, 78),
  "new-york": stage(-650, -450, -300, -150, 2_300, 40),
};

/** Shells burst higher and wider than in physics.ts, to stand above towers. */
export const CITY_SHOW_SCALE = 1.55;

/** The cities a show can be given in: those with a 3D model. */
export const SHOW_CITIES = REGIONS.map(({ label, model }) => ({ label, latitude: model.lat, longitude: model.lon, city: model.id }));
