import { AreaGrid, roadCheck } from "./cityFurniture.ts";
import { styleOf } from "./cityStyle.ts";
import { chaletRoof, gabledRoof } from "./cityMesh.ts";
import { roadWidth, unpackLine, type CityPlan } from "./cityPlan.ts";
import type { FestiveTowers } from "./festiveTowers.ts";
import { footing, groundAt, type Terrain } from "./terrain.ts";

/**
 * Feasts that a 3D city is decorated for. "live" follows the scene's date;
 * where the decorations stand is illustrative. Without a canvas, so that it
 * runs in the worker, on the page and in tests.
 */
export type Festival = "christmas" | "lunar";
export type CityFestival = "live" | "none" | Festival;
export const CITY_FESTIVALS: readonly CityFestival[] = ["live", "none", "christmas", "lunar"];

/** Lunar New Year's Day by Beijing's calendar. A table: browsers' own Chinese calendar is a day off where the new moon falls near midnight (2027, 2030). */
const LUNAR_NEW_YEARS = ["2024-02-10", "2025-01-29", "2026-02-17", "2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03", "2031-01-23", "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08"].map((day) => Date.parse(day + "T00:00:00+08:00"));
const DAY = 86_400_000;
/** Cities that keep the lunar New Year. */
const LUNAR_CITIES = ["beijing", "shanghai", "hong-kong"];

/** The day at a place by its longitude: near enough for a season of weeks. */
const localDay = (time: number, longitude: number) => { const day = new Date(time + longitude / 15 * 3_600_000); return { month: day.getUTCMonth() + 1, day: day.getUTCDate() }; };

/** Christmas from the first of December to Epiphany; the lunar New Year from a week before it to the Lantern Festival. */
export function festivalAt(time: number, city: string, longitude: number): Festival | null {
  if (LUNAR_CITIES.includes(city) && LUNAR_NEW_YEARS.some((first) => time >= first - 7 * DAY && time < first + 15 * DAY)) return "lunar";
  const { month, day } = localDay(time, longitude);
  return month === 12 || (month === 1 && day <= 6) ? "christmas" : null;
}
/** Christmas Eve and Christmas Day. */
export const sleighAt = (time: number, longitude: number): boolean => { const { month, day } = localDay(time, longitude); return month === 12 && (day === 24 || day === 25); };

/**
 * Metres east and north. `strings`: lights hung between two points, six
 * numbers each: middle, heading (radians clockwise from north), length, height
 * above the ground there, sag; the first `across` of them span streets.
 * `stalls`: place and heading of the way they open.
 */
export interface FestivePlaces { spot: { x: number; y: number; clear: number }; strings: Float32Array; across: number; stalls: Float32Array; towers?: FestiveTowers }

/** Where the great tree should stand, if there is room: the nearest open ground is taken. Others: the middle. */
const WISHED: Readonly<Record<string, readonly [longitude: number, latitude: number]>> = {
  // The Ellipse; Trafalgar Square's tree is out of reach, so by the Tower; the Champ de Mars; before Tokyo Station; the Battery.
  washington: [-77.0365, 38.8937], paris: [2.2972, 48.8560], tokyo: [139.7645, 35.6812], zermatt: [7.7470, 46.0205],
  // Tamar Park; the park by the lake; First Fleet Park at Circular Quay; Austurvöllur, where the tree from Oslo stands.
  "hong-kong": [114.1655, 22.2822], dubai: [55.2752, 25.1934], sydney: [151.2093, -33.8598], reykjavik: [-21.9398, 64.1475],
  // Albert Square, before the Town Hall.
  manchester: [-2.2457, 53.4794],
  // The Grand Parade before the City Hall; the gardens on the sea front.
  "cape-town": [18.4254, -33.9246], papeete: [-149.5715, -17.5402],
};
const METRES = 111_320;
export const wishedSpot = ({ lat, lon }: { lat: number; lon: number }, id: string): [number, number] => { const at = WISHED[id]; return at ? [(at[0] - lon) * METRES * Math.cos(lat * Math.PI / 180), (at[1] - lat) * METRES] : [0, 0]; };

/** Metres around the great tree: the ring of stalls as wide as the open ground allows, the tree within it. */
export function treeSize(clear: number): { ring: number; wide: number; high: number } {
  const ring = Math.max(11, Math.min(24, clear - 4)), wide = Math.min(15, (ring - 2.6) / 1.2);
  return { ring, wide, high: wide * 3.7 };
}

const TREE_ROOM_M = 28, FAR_COSTS = 0.02, STRINGS_REACH_M = 1_300, ARCH_EVERY_M = 44, ARCH_HEIGHT_M = 8.4, GARLAND_HEIGHT_M = 4.7;
const chance = (x: number, y: number) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };

export function festivePlaces(plan: CityPlan, wished: readonly [number, number], terrain: Terrain | null = null, limits = { across: 560, garlands: 2_400 }): FestivePlaces {
  const half = Math.min(plan.half, 3_050), taken = new AreaGrid(half, 2), onRoad = roadCheck(plan, 3_000), ground = (x: number, y: number) => terrain ? groundAt(terrain, x, y) : 0;
  for (const rings of plan.water) taken.fill(rings.map((ring) => unpackLine(ring, plan.unit)));
  for (const [, base, , , , rings] of plan.buildings) if (base * plan.unit < 12) taken.fill([unpackLine(rings[0], plan.unit)]);
  const free = (x: number, y: number) => !taken.at(x, y) && !onRoad(x, y, 1);
  const room = (x: number, y: number) => {
    if (!free(x, y)) return 0;
    for (let r = 4; r <= 40; r += 3) for (let i = 0; i < 20; i++) if (!free(x + Math.cos(i * Math.PI / 10) * r, y + Math.sin(i * Math.PI / 10) * r)) return r - 3;
    return 40;
  };
  // Rings around the wished place: room for a great tree counts most, but a smaller square close by wins over a large one far away.
  let spot = { x: wished[0], y: wished[1], clear: 0 }, best = -Infinity;
  const enough = TREE_ROOM_M - (terrain ? 6 : 0);
  for (let r = 0; r <= 900 && enough - r * FAR_COSTS > best; r += 9) for (let i = 0, n = Math.max(1, Math.round(r * 0.7)); i < n; i++) {
    const x = wished[0] + Math.cos(i / n * 2 * Math.PI) * r, y = wished[1] + Math.sin(i / n * 2 * Math.PI) * r;
    const steep = terrain ? Math.abs(ground(x + 12, y) - ground(x - 12, y)) + Math.abs(ground(x, y + 12) - ground(x, y - 12)) : 0;
    if (steep > 3.2) continue;
    const clear = room(x, y);
    const worth = Math.min(clear, enough) - r * FAR_COSTS;
    if (worth > best) { best = worth; spot = { x, y, clear }; }
  }
  const away = (x: number, y: number) => Math.hypot(x - spot.x, y - spot.y);

  // A market around the tree, open towards it.
  const stalls: number[] = [], strings: number[][] = [], { ring } = treeSize(spot.clear);
  const COUNT = ring > 19 ? 21 : 14, corner = (i: number): [number, number] => [spot.x + Math.sin(i / COUNT * 2 * Math.PI) * ring, spot.y + Math.cos(i / COUNT * 2 * Math.PI) * ring];
  for (let i = 0; i < COUNT; i++) {
    const [x, y] = corner(i), [u, v] = corner(i + 1), heading = Math.atan2(spot.x - x, spot.y - y);
    // Two ways in.
    if (i % 7 !== 3 && free(x, y)) stalls.push(x, y, heading);
    strings.push([(x + u) / 2, (y + v) / 2, Math.atan2(u - x, v - y), Math.hypot(u - x, v - y), 3.9, 0.5]);
  }

  const arches: Array<[number, number[]]> = [];
  for (const [kind, lanes, packed] of plan.roads) {
    if (kind < 1 || kind > 4) continue;
    const points = unpackLine(packed, plan.unit), wide = roadWidth(kind, lanes) + 2.4;
    if (wide > 34) continue;
    let next = ARCH_EVERY_M / 2;
    for (let i = 0; i + 3 < points.length; i += 2) {
      const dx = points[i + 2] - points[i], dy = points[i + 3] - points[i + 1], length = Math.hypot(dx, dy);
      if (length < 0.1) continue;
      for (; next < length; next += ARCH_EVERY_M) {
        const x = points[i] + dx / length * next, y = points[i + 1] + dy / length * next, far = away(x, y), nx = dy / length * wide / 2, ny = -dx / length * wide / 2;
        // Not in the middle of a crossing: both ends stand off the road.
        if (far > STRINGS_REACH_M || taken.at(x, y) || onRoad(x + nx, y + ny, 0) || onRoad(x - nx, y - ny, 0)) continue;
        arches.push([far, [x, y, Math.atan2(nx, ny), wide, ARCH_HEIGHT_M, wide * 0.085]]);
      }
      next -= length;
    }
  }
  arches.sort((a, b) => a[0] - b[0]).splice(limits.across);

  // Garlands along houses: over the shops of a city, under a chalet's eaves.
  const garlands: Array<[number, number[]]> = [];
  const style = styleOf(plan);
  for (const [index, [topUnits, base, kind, roof, , rings]] of plan.buildings.entries()) {
    const outer = unpackLine(rings[0], plan.unit), top = topUnits * plan.unit;
    if (base > 0 || top < 6 || away(outer[0], outer[1]) > STRINGS_REACH_M || chance(outer[0], outer[1]) > 0.62) continue;
    const add = (ax: number, ay: number, bx: number, by: number, z: number) => {
      const x = (ax + bx) / 2, y = (ay + by) / 2, long = Math.hypot(bx - ax, by - ay);
      if (long >= 5 && long < 90) garlands.push([away(x, y), [x, y, Math.atan2(bx - ax, by - ay), long, z - ground(x, y), 0.12]]);
    };
    if (terrain) {
      const { low, mean } = footing(terrain, outer), chalet = kind === 4 ? null : chaletRoof(outer, top + Math.min(mean - low, 12));
      for (const [a, b] of chalet?.faces.slice(0, 2) ?? []) add(a[0], a[1], b[0], b[1], low + a[2] - 0.35);
      continue;
    }
    // Too low under the eaves.
    if (!roof && (gabledRoof(style, outer, top, kind, index)?.eaves ?? top) < GARLAND_HEIGHT_M + 0.2) continue;
    let area = 0;
    for (let i = 0; i < outer.length; i += 2) { const j = (i + 2) % outer.length; area += outer[i] * outer[j + 1] - outer[j] * outer[i + 1]; }
    for (let i = 0; i < outer.length; i += 2) {
      const j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], long = Math.hypot(dx, dy) || 1, out = 0.4 * Math.sign(area);
      // Only on walls towards a street.
      const nx = dy / long * out, ny = -dx / long * out, mx = (outer[i] + outer[j]) / 2, my = (outer[i + 1] + outer[j + 1]) / 2;
      if (onRoad(mx + nx * 30, my + ny * 30, 2)) add(outer[i] + nx, outer[i + 1] + ny, outer[j] + nx, outer[j + 1] + ny, GARLAND_HEIGHT_M);
    }
  }
  garlands.sort((a, b) => a[0] - b[0]).splice(limits.garlands);
  return { spot, across: arches.length, stalls: Float32Array.from(stalls), strings: Float32Array.from([...arches.map(([, string]) => string), ...strings, ...garlands.map(([, string]) => string)].flat()) };
}
