import type { CityPlan } from "./cityPlan.ts";

/**
 * What the houses of a city are like where the map does not say: the colours
 * of their walls, their roofs, and how green the ground between them is.
 * Typical of the place, not of any one house.
 */
export interface CityStyle {
  /** For the shader (cityFacade.ts): 1 for tall Parisian windows, balconies and zinc roofs, 2 for slate and sash windows, 3 for the same with slate on every pitched roof, 0 for neither. */
  look: 0 | 1 | 2 | 3;
  /** Wall colours, by index into TINTS.masonry; repeated ones are commoner. */
  walls: readonly number[];
  /** Share of the older houses with a steep roof storey, and how high such houses are, metres. */
  mansards: number; mansardFrom: number; mansardTo: number;
  /** Tall blocks of flats are of glass and metal rather than render and stone. */
  glassy?: boolean;
  /** Share of the small houses with a pitched roof (painted iron, or slate for look 3) where the map gives none. */
  gabled?: number;
  /** Chimney stacks instead of plant rooms on low roofs. */
  chimneys: boolean;
  /** Lawns and beds: share of houses that have one. */
  green: number;
  /** Where trees are few and low: shares of the usual number along streets, in parks and in gardens, and their height beside the usual. No blossom, no red leaves: birch, willow and spruce. */
  trees?: { street: number; park: number; garden: number; tall: number; /** None that lose their leaves. */ evergreen?: boolean };
  /** Cars on the streets and along the kerbs beside those of a great city: 1 where not given. */
  cars?: number;
}

const PLAIN: CityStyle = { look: 0, walls: [0, 1, 2, 3, 4, 5], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.35 };
/** Indices from 9 on: TINTS.masonry in cityMesh.ts. */
const STYLES: ReadonlyArray<{ lat: number; lon: number; style: CityStyle }> = [
  // Cream limestone and grey zinc.
  { lat: 48.86, lon: 2.3, style: { look: 1, walls: [9, 9, 10, 10, 11, 11, 9, 3, 0], mansards: 0.86, mansardFrom: 11, mansardTo: 34, chimneys: true, green: 0.30 } },
  // Yellow and red stock brick, Portland stone, white stucco.
  { lat: 51.51, lon: -0.09, style: { look: 2, walls: [12, 12, 13, 13, 14, 2, 15, 3], mansards: 0.45, mansardFrom: 8, mansardTo: 24, chimneys: true, green: 0.40 } },
  // Red brick of mills, warehouses and terraces, some of it sooty; buff and cream stone.
  { lat: 53.48, lon: -2.25, style: { look: 3, glassy: true, gabled: 0.93, walls: [13, 13, 13, 16, 16, 1, 12, 14, 3], mansards: 0.30, mansardFrom: 8, mansardTo: 22, chimneys: true, green: 0.38, cars: 0.7 } },
  // Red and brown brick, limestone.
  { lat: 40.71, lon: -74.01, style: { look: 0, walls: [16, 13, 17, 16, 4, 0, 18, 3], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.12 } },
  { lat: 38.89, lon: -77.03, style: { look: 0, walls: [16, 13, 2, 3, 0, 5, 4], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.55 } },
  // White and grey tile and paint.
  { lat: 35.68, lon: 139.77, style: { look: 0, walls: [19, 19, 20, 20, 21, 22, 5, 0], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.22 } },
  { lat: 31.24, lon: 121.5, style: { look: 0, walls: [19, 21, 21, 20, 1, 5, 22], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.85 } },
  { lat: 39.91, lon: 116.46, style: { look: 0, walls: [20, 21, 1, 22, 20, 13, 5], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.70 } },
  // Tiled and painted concrete, close together.
  { lat: 22.29, lon: 114.16, style: { look: 0, walls: [19, 21, 21, 20, 1, 22, 5, 3], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.14 } },
  // Sand and white render.
  { lat: 25.2, lon: 55.28, style: { look: 0, walls: [9, 9, 10, 0, 1, 3, 15], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.12 } },
  // Sandstone, red brick, white paint.
  { lat: -33.86, lon: 151.21, style: { look: 0, walls: [9, 13, 16, 0, 15, 3, 13, 19], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: true, green: 0.55 } },
  // White and pastel render, some in strong colours, tin roofs on the older cottages.
  { lat: -33.91, lon: 18.42, style: { look: 0, walls: [5, 5, 15, 19, 19, 3, 2, 0, 14, 25, 24, 4], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.40, gabled: 0.45, cars: 0.8, trees: { street: 0.45, park: 0.35, garden: 0.7, tall: 0.8, evergreen: true } } },
  // Low houses of white and cream under roofs of painted sheet iron, deep in green.
  { lat: -17.54, lon: -149.57, style: { look: 0, walls: [5, 5, 15, 19, 14, 2, 25, 11, 4], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: false, green: 0.72, gabled: 0.90, cars: 0.55, trees: { street: 0.8, park: 1, garden: 1, tall: 0.95, evergreen: true } } },
  // White render and painted corrugated iron.
  { lat: 64.15, lon: -21.93, style: { look: 0, walls: [5, 14, 19, 20, 3, 5, 23, 24, 25, 21], mansards: 0, mansardFrom: 0, mansardTo: 0, chimneys: true, green: 0.42, cars: 0.18, gabled: 0.86, trees: { street: 0.05, park: 0.45, garden: 0.28, tall: 0.6 } } },
];

export function styleOf({ latitude, longitude }: Pick<CityPlan, "latitude" | "longitude">): CityStyle {
  return STYLES.find(({ lat, lon }) => Math.abs(lat - (latitude ?? 99)) < 0.4 && Math.abs(lon - (longitude ?? 999)) < 0.5)?.style ?? PLAIN;
}
