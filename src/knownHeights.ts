import type { CityPlan } from "./fireworks/cityPlan.ts";

/**
 * Towers whose outline is on the map but not their height, so that they would stand there as sheds:
 * middle of the outline (degrees), metres. For the city models and the global scene.
 * Beijing's CBD core, as reported when they were completed; Tokyo's as published, over the whole of its block.
 */
export const KNOWN_HEIGHTS: readonly (readonly [name: string, longitude: number, latitude: number, height: number])[] = [
  ["Sunshine Financial Center (Z2a)", 116.45731, 39.91081, 243],
  ["Jintong Port Center (Z3)", 116.45702, 39.90986, 140],
  ["China Minsheng Bank (Z4)", 116.45847, 39.90984, 140],
  ["Dajia Future Center (Z5)", 116.45740, 39.90896, 160],
  ["Vision Place (Z6)", 116.45853, 39.90893, 160],
  ["Taikang Group Tower (Z12)", 116.46169, 39.90993, 220],
  ["Tokyo Midtown Yaesu", 139.76907, 35.67925, 240],
];
/** As tall as a map without heights makes a building at most, metres; and how far its middle may lie from ours. */
const UNTOLD_M = 30, NEAR_M = 15;

/** Gives the buildings of a plan around a place their known heights. A height from the map is kept. */
export function withKnownHeights(plan: CityPlan, longitude: number, latitude: number): void {
  const reach = plan.half + 50, east = 111_320 * Math.cos(latitude * Math.PI / 180);
  for (const [, lon, lat, height] of KNOWN_HEIGHTS) {
    const x = (lon - longitude) * east, y = (lat - latitude) * 111_100;
    if (Math.abs(x) > reach || Math.abs(y) > reach) continue;
    for (const b of plan.buildings) {
      if (b[0] * plan.unit > UNTOLD_M || b[1]) continue;
      const ring = b[5][0];
      let px = 0, py = 0, west = Infinity, right = -Infinity, south = Infinity, north = -Infinity;
      for (let i = 0; i < ring.length; i += 2) {
        px += ring[i] * plan.unit; py += ring[i + 1] * plan.unit;
        west = Math.min(west, px); right = Math.max(right, px); south = Math.min(south, py); north = Math.max(north, py);
      }
      // Towers only, not the huts beside them.
      if (right - west > 25 && north - south > 25 && Math.hypot((west + right) / 2 - x, (south + north) / 2 - y) < NEAR_M) b[0] = height / plan.unit;
    }
  }
}
