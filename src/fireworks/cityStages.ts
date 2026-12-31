import { REGIONS } from "../cityViews.ts";
import type { CityOrbit } from "./cityCamera.ts";

/** Where a show is fired in a modelled city (metres east and north of its centre) and how it is first looked at. */
export interface CityStage { east: number; north: number; view: CityOrbit }

const degrees = (value: number) => value * Math.PI / 180;
const stage = (east: number, north: number, lookEast: number, lookNorth: number, distance: number, heading: number, pitch = 4.5): CityStage =>
  ({ east, north, view: { east: lookEast, north: lookNorth, distance, heading: degrees(heading), pitch: degrees(pitch) } });

/** Over open water or a square where there is one, with the skyline behind. */
export const CITY_STAGES: Readonly<Record<string, CityStage>> = {
  beijing: stage(-300, -120, -330, 0, 2_250, 0),
  shanghai: stage(-380, 400, -480, 230, 2_150, 100, 4.5),
  washington: stage(420, 0, 150, 0, 2_050, 88),
  london: stage(-60, -640, -60, -350, 2_150, 12),
  paris: stage(260, -290, 60, -90, 2_000, 135),
  tokyo: stage(-650, 60, -400, 60, 2_250, 78),
  "new-york": stage(-650, -450, -300, -150, 2_450, 40),
  // Over the harbours: Hong Kong Island seen from Kowloon; the bridge and the Opera House before the city; the lake at the foot of the tower.
  "hong-kong": stage(-40, 300, 0, -150, 2_350, 170),
  sydney: stage(130, 600, 60, 420, 2_100, 205),
  dubai: stage(-20, -90, -100, 60, 2_350, 240, 4.2),
  // Over the mouth of the harbour, seen from behind the church: the old town, the bay, and Mount Esja across it.
  reykjavik: stage(200, 800, 190, 60, 1_650, 14, 5),
  // Over the Town Hall, seen past the towers of Deansgate Square.
  manchester: stage(230, 160, -120, -230, 1_450, 42, 5.5),
  // Over the harbour basins, with Table Mountain behind the town.
  "cape-town": stage(60, 250, 40, 60, 2_250, 192, 4.6),
  // Over the harbour, seen from the reef; behind the town the island rises into its mountains.
  papeete: stage(-420, 60, -150, -120, 2_100, 128, 4.6),
  // Up the valley, against the Matterhorn.
  zermatt: stage(-420, -520, -300, -380, 1_500, 235, -5),
};

/** Shells burst higher and wider than in physics.ts, to stand above towers. */
export const CITY_SHOW_SCALE = 1.4;

/** A point of a show (physics.ts: metres east, north and up) in the city's frame; the volleys spread across the first view. */
export function onStage({ east, north, view }: CityStage, x: number, y: number, z: number): [number, number, number] {
  const cos = Math.cos(view.heading) * CITY_SHOW_SCALE, sin = Math.sin(view.heading) * CITY_SHOW_SCALE;
  return [east + x * cos + y * sin, north - x * sin + y * cos, z * CITY_SHOW_SCALE];
}

/** The cities a show can be given in: those with a 3D model. */
export const SHOW_CITIES = REGIONS.map(({ label, model }) => ({ label, latitude: model.lat, longitude: model.lon, city: model.id }));
