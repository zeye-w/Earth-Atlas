import { AreaGrid, roadCheck } from "./cityFurniture.ts";
import { landmarkBlocks, gabledRoof, mansardRoof, MASONRY, PLAIN, tintOf } from "./cityMesh.ts";
import { styleOf } from "./cityStyle.ts";
import { FOLK } from "./settled.ts";
import { drivesOnLeft, findJunctions, roadWidth, unpackLine, type CityPlan } from "./cityPlan.ts";

/** Kinds of things on a pavement. */
export const THINGS = ["kerb", "parked", "bench", "bin", "bollard", "bicycles", "planter", "awning", "cafe", "cornice", "balcony", "unit", "cover", "drain", "pit", "folk"] as const;
export type Thing = typeof THINGS[number];
/** Five numbers each: x, y (metres east and north), heading (radians clockwise from north), length or width in metres, and a number from 0 to 1 of its own; for what hangs on a wall (HUNG) that is packed by `hung`. "folk" is where people stand about: its size is one of FOLK (settled.ts). */
export type StreetSet = Record<Thing, Float32Array>;
export const THING = 5;
export const HUNG: ReadonlySet<Thing> = new Set<Thing>(["cornice", "balcony", "unit"]);
/** Height in metres and the wall's tint (cityMesh.ts: WALL_TINTS) in one number. */
export const hung = (z: number, tint: number): number => Math.round(z * 20) * 64 + tint;
export const unhung = (own: number): [number, number] => [Math.floor(own / 64) / 20, own % 64];

const f = Math.fround, part = (v: number) => f(v - Math.floor(v));
/** cityHash of cityFacade.ts, in the graphics card's precision. */
export function facadeHash(x: number, y: number): number {
  const k = f(0.1031), a = part(f(f(x) * k)), b = part(f(f(y) * k)), dot = f(f(f(a * f(b + f(33.33))) + f(b * f(a + f(33.33)))) + f(a * f(a + f(33.33))));
  const p = f(a + dot), q = f(b + dot);
  return part(f(f(p + q) * f(a + dot)));
}
/** Whether a glass building has a lobby at its foot instead of shops (cityHasLobby of cityFacade.ts); `top` in metres. */
export const lobbyOf = (number: number, top: number): boolean => top > 24 && facadeHash(number & 0xffff, 71) < f(0.66);
/** Whether a building has shops at its foot at all, and in the given two bays of a wall (cityHasShop of cityFacade.ts). */
export const shopsIn = (number: number): boolean => facadeHash(number & 0xffff, 89) < f(0.5);
export const shopAt = (number: number, pair: number): boolean => shopsIn(number) && facadeHash(number & 0xffff, 97 + pair) < f(0.70);
/** Finds walls of houses without shops: mapped houses share walls, and of two in one place either may be the one that shows. */
function bareWalls(plan: CityPlan, reach: number, gone: ReadonlySet<number>): (x: number, y: number) => boolean {
  // One may stand a little out in front of the other.
  const CELL = 24, NEAR = 1.3, cells = new Map<string, number[][]>();
  plan.buildings.forEach(([, base, kind, , , rings], index) => {
    if (base || kind === 5 || gone.has(index) || shopsIn(index)) return;
    const outer = unpackLine(rings[0], plan.unit);
    if (Math.hypot(outer[0], outer[1]) > reach + 200) return;
    for (let i = 0; i < outer.length; i += 2) {
      const j = (i + 2) % outer.length, wall = [outer[i], outer[i + 1], outer[j], outer[j + 1]], at = (k: number, edge: number) => Math.floor((edge < 0 ? Math.min(wall[k], wall[k + 2]) - NEAR : Math.max(wall[k], wall[k + 2]) + NEAR) / CELL);
      for (let cx = at(0, -1); cx <= at(0, 1); cx++) for (let cy = at(1, -1); cy <= at(1, 1); cy++) { const key = cx + "," + cy, list = cells.get(key); if (list) list.push(wall); else cells.set(key, [wall]); }
    }
  });
  return (x, y) => cells.get(Math.floor(x / CELL) + "," + Math.floor(y / CELL))?.some(([ax, ay, bx, by]) => {
    const dx = bx - ax, dy = by - ay, square = dx * dx + dy * dy, t = square ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / square)) : 0;
    return Math.hypot(ax + dx * t - x, ay + dy * t - y) < NEAR;
  }) ?? false;
}
/** Where a masonry wall's windows are (cityFacade.ts): bays, their width, the first storey's floor and the storeys' height; none if there are none. */
export function windowsOf(long: number, top: number, number: number, french: boolean): { bays: number; wide: number; foot: number; storeys: number; high: number } | null {
  const seed = facadeHash(number, 7), module = french ? 2.35 + 0.5 * seed : 2.6 + 1.2 * seed, bays = Math.max(1, Math.floor(long / module + 0.5)), foot = 4.2, room = top - 0.75 - foot, storeys = Math.floor(room / 3.2 + 0.5);
  return long > 1.5 && storeys > 0 ? { bays, wide: long / bays, foot, storeys, high: room / storeys } : null;
}

/**
 * Pits of the trees that stand on paving. Paved for certain is only the strip
 * that drawPlan (cityPlan.ts) lays along streets, 2.5 m wide; so a pit needs
 * its tree beside a street, at most a hand beyond that strip, and neither in
 * grass or a wood nor so near a street, a house or water that it would reach
 * into them. Trees on squares go without.
 */
function pits(plan: CityPlan, reach: number, trees: ReadonlyArray<{ x: number; y: number }>, taken: AreaGrid): number[] {
  const out: number[] = [], CELL = 24, SLACK = 2.75, cells = new Map<string, number[]>(), green = new AreaGrid(Math.min(plan.half, reach + 60), 1), { unit } = plan, streets = plan.roads.filter(([kind]) => kind < 5), onRoad = roadCheck({ ...plan, roads: streets }, reach), done = new Set<number>();
  for (const rings of [...plan.grass, ...plan.wooded]) green.fill(rings.map((ring) => unpackLine(ring, unit)));
  trees.forEach(({ x, y }, i) => { if (Math.hypot(x, y) > reach) return; const key = Math.floor(x / CELL) + "," + Math.floor(y / CELL), cell = cells.get(key); if (cell) cell.push(i); else cells.set(key, [i]); });
  for (const [kind, lanes, packed] of streets) {
    const points = unpackLine(packed, unit), half = roadWidth(kind, lanes) / 2, wide = half + SLACK;
    if (kind) for (let i = 0; i + 3 < points.length; i += 2) {
      const [ax, ay, bx, by] = points.slice(i, i + 4), long = Math.hypot(bx - ax, by - ay);
      if (long < 0.3 || Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)) > reach + long) continue;
      for (let a = Math.floor((Math.min(ax, bx) - wide) / CELL); a <= Math.floor((Math.max(ax, bx) + wide) / CELL); a++) for (let b = Math.floor((Math.min(ay, by) - wide) / CELL); b <= Math.floor((Math.max(ay, by) + wide) / CELL); b++) for (const k of cells.get(a + "," + b) ?? []) {
        const { x, y } = trees[k], ux = (bx - ax) / long, uy = (by - ay) / long, ahead = (x - ax) * ux + (y - ay) * uy, aside = Math.abs((x - ax) * uy - (y - ay) * ux);
        if (done.has(k) || ahead < 0 || ahead > long || aside > wide || aside < half + 0.95 || green.at(x, y) || onRoad(x, y, 0.9)) continue;
        if ([-0.65, 0.65].some((u) => [-0.65, 0.65].some((v) => taken.at(x + ux * u + uy * v, y + uy * u - ux * v)))) continue;
        done.add(k); out.push(x, y, Math.atan2(ux, uy), 1, (x * 0.37 + y * 0.73) % 1 * 0.5 + 0.5);
      }
    }
  }
  return out;
}

/** Of the places to park, those taken in a great city. */
const PARKED_SHARE = 0.5;
/** Illustrative street furniture, parked cars, kerbs and awnings; none of it is mapped. */
export function streetSet(plan: CityPlan, reach: number, trees: ReadonlyArray<{ x: number; y: number }> = []): StreetSet {
  const out: Record<Thing, number[]> = { kerb: [], parked: [], bench: [], bin: [], bollard: [], bicycles: [], planter: [], awning: [], cafe: [], cornice: [], balcony: [], unit: [], cover: [], drain: [], pit: [], folk: [] };
  const style = styleOf(plan), asian = (plan.longitude ?? 0) > 90;
  if (!plan.ground) {
    const taken = new AreaGrid(Math.min(plan.half, reach + 60), 1), onRoad = roadCheck(plan, reach + 60), { unit } = plan, gone = landmarkBlocks(plan);
    for (const rings of plan.water) taken.fill(rings.map((ring) => unpackLine(ring, unit)));
    for (const [, base, , , , rings] of plan.buildings) if (base * unit < 3) taken.fill([unpackLine(rings[0], unit)]);
    if (!plan.alpine) out.pit = pits(plan, reach, trees, taken);
    let state = 90210;
    const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
    const free = (x: number, y: number, r: number) => ![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => taken.at(x + a, y + b));
    const { crossings, junctions } = findJunctions(plan), CELL = 24, near = new Map<string, Array<[number, number, number]>>();
    const note = (x: number, y: number, r: number) => { const key = Math.floor(x / CELL) + "," + Math.floor(y / CELL), list = near.get(key); if (list) list.push([x, y, r]); else near.set(key, [[x, y, r]]); };
    for (const { x, y, dx, dy, width } of crossings) for (const side of [-1, 1]) note(x + dy * width / 2 * side, y - dx * width / 2 * side, 2.2);
    const corners = new Map<string, Array<[number, number, number]>>();
    for (const { x, y, radius } of junctions) { const key = Math.floor(x / CELL) + "," + Math.floor(y / CELL), list = corners.get(key); if (list) list.push([x, y, radius]); else corners.set(key, [[x, y, radius]]); }
    const close = (map: Map<string, Array<[number, number, number]>>, x: number, y: number, more: number) => {
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [u, v, r] of map.get((Math.floor(x / CELL) + a) + "," + (Math.floor(y / CELL) + b)) ?? []) if (Math.hypot(u - x, v - y) < r + more) return true;
      return false;
    };
    const flow = drivesOnLeft(plan) ? -1 : 1, quiet = Math.min(1, 2 * (styleOf(plan).cars ?? 1));
    let places = 0, parked = 0;
    for (const [kind, lanes, packed] of plan.roads) {
      if (kind < 1 || kind > 4) continue;
      const points = unpackLine(packed, unit), half = roadWidth(kind, lanes) / 2;
      for (const side of [1, -1]) {
        let next = 4 * random(), park = 3 + 5 * random();
        for (let i = 0; i + 3 < points.length; i += 2) {
          const [ax, ay] = [points[i], points[i + 1]], dx = points[i + 2] - ax, dy = points[i + 3] - ay, long = Math.hypot(dx, dy);
          if (long < 0.3 || Math.min(Math.hypot(ax, ay), Math.hypot(ax + dx, ay + dy)) > reach) continue;
          const ux = dx / long, uy = dy / long, nx = uy * side, ny = -ux * side, at = (along: number, aside: number): [number, number] => [ax + ux * along + nx * aside, ay + uy * along + ny * aside], heading = Math.atan2(ux, uy);
          if (!plan.alpine) {
            const pieces = Math.max(1, Math.round(long / 5)), piece = long / pieces;
            for (let k = 0; k < pieces; k++) { const [x, y] = at((k + 0.5) * piece, half + 0.13); if (!onRoad(x, y, -0.2) && [-0.5, 0.5].every((v) => !onRoad(...at((k + 0.5 + v) * piece, half + 0.13), -0.2)) && !taken.at(x, y) && !close(near, x, y, 1.2)) out.kerb.push(x, y, heading, piece + 0.02, random()); }
          }
          for (; next < long; next += 7 + 9 * random()) {
            const pick = random(), [x, y] = at(next, half + 1.0);
            if (!free(x, y, 0.8) || onRoad(x, y, 0.5) || close(near, x, y, 1.5)) continue;
            // They face the houses, or stand along the kerb.
            const inward = Math.atan2(nx, ny);
            if (pick < 0.16) out.bin.push(x, y, inward, 1, random());
            else if (pick < 0.32 && kind < 4 && free(...at(next, half + 1.7), 0.6) && !onRoad(...at(next, half + 1.25), 0.4)) {
              const own = random(), spot = at(next + 2.4, half + 2.1);
              out.bench.push(...at(next, half + 1.25), inward, 1, own);
              if (own * 41 % 1 < 0.25 && free(...spot, 1) && !onRoad(...spot, 1.1) && !close(near, ...spot, 1.5)) out.folk.push(...spot, inward, FOLK.GROUP, own);
            }
            else if (pick < 0.42) out.bicycles.push(...at(next, half + 1.15), inward, 1, random());
            else if (pick < 0.62) for (let k = -1; k <= 1; k++) { const post = at(next + k * 1.6, half + 0.55); if (!onRoad(...post, 0.3) && !taken.at(...post)) out.bollard.push(...post, heading, 1, random()); }
          }
          next -= long;
          // No cars are left standing in a village without any.
          if (kind < 3 || plan.alpine || (kind === 4 && side < 0)) continue;
          for (; park < long; park += 5.9 + (random() < 0.4 ? 6 * random() : 0)) {
            const [x, y] = at(park, half + 0.25);
            if (random() < 0.30 || close(corners, x, y, 9) || close(near, x, y, 4) || !free(x, y, 1.2) || [-2.3, 2.3].some((v) => { const [a, b] = at(park + v, half + 0.9); return taken.at(a, b) || onRoad(a, b, 0.1); })) continue;
            // Some of the places stay empty in a quiet town.
            if ((places += quiet) < 1) continue;
            places -= 1;
            const size = 4.3 + 0.5 * random(), own = random(); // The dice fall for those left out too, so that everything else stays where it was.
            if ((parked += PARKED_SHARE) < 1) continue;
            parked -= 1;
            out.parked.push(x, y, heading + (side * flow > 0 ? 0 : Math.PI), size, own);
          }
          park -= long;
        }
      }
    }
    // Covers in the lanes and grates in the gutters, by chances of their own so that everything else stays where it was.
    if (!plan.alpine) plan.roads.forEach(([kind, lanes, packed], index) => {
      if (kind < 1 || kind > 4) return;
      const points = unpackLine(packed, unit), width = roadWidth(kind, lanes);
      let from = 0;
      for (let i = 0; i + 3 < points.length; i += 2) {
        const [ax, ay, bx, by] = points.slice(i, i + 4), long = Math.hypot(bx - ax, by - ay);
        if (long < 0.3) continue;
        const ux = (bx - ax) / long, uy = (by - ay) / long, heading = Math.atan2(ux, uy);
        for (let k = Math.ceil(from / 13); k * 13 < from + long; k++) {
          const s = k * 13 - from, own = facadeHash(index * 3.7 + k, 5), aside = k % 2 ? (own > 0.5 ? 1 : -1) * (width / 2 - 0.22) : (own - 0.5) * (width - 2.4), x = ax + ux * s + uy * aside, y = ay + uy * s - ux * aside;
          if (Math.hypot(x, y) > reach || taken.at(x, y) || close(near, x, y, 2)) continue;
          if (k % 2 ? !close(corners, x, y, 1) : own < 0.7) out[k % 2 ? "drain" : "cover"].push(x, y, heading, 1, own);
        }
        from += long;
      }
    });
    const bare = plan.alpine ? () => false : bareWalls(plan, reach, gone);
    if (!plan.alpine) plan.buildings.forEach(([top, base, kind, roof, , rings], index) => {
      if (base || kind === 5 || gone.has(index) || top * unit < 7) return;
      const trades = shopsIn(index);
      const outer = unpackLine(rings[0], unit);
      if (Math.hypot(outer[0], outer[1]) > reach) return;
      let area = 0;
      for (let i = 0; i < outer.length; i += 2) { const j = (i + 2) % outer.length; area += outer[i] * outer[j + 1] - outer[j] * outer[i + 1]; }
      const way = Math.sign(area) || 1, dye = random();
      // What hangs on walls of stone or brick: cornices, balconies, air conditioners.
      const tint = tintOf(kind, top * unit, index, style.walls, style.glassy), flat = !roof && kind !== 3 && tint >= MASONRY && tint < PLAIN && Math.abs(area) > 120 && top * unit < 60, french = style.look === 1;
      // No awnings and tables before a lobby; the dice fall as if there were.
      const shops = tint < MASONRY && lobbyOf(index, top * unit) ? { awning: [], cafe: [], planter: [] } as Record<"awning" | "cafe" | "planter", number[]> : out;
      const outline = way > 0 ? outer : outer.reduceRight<number[]>((list, _, k) => { if (k % 2 === 0) list.push(outer[k], outer[k + 1]); return list; }, []);
      const eaves = flat ? (gabledRoof(style, outline, top * unit, kind, index) ?? (kind < 2 ? mansardRoof(style, [outline], top * unit, index) : null))?.eaves ?? top * unit : 0, homely = facadeHash(index, 83);
      for (let i = 0; i < outer.length; i += 2) {
        const j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], long = Math.hypot(dx, dy);
        if (long < 5) continue;
        const nx = dy / long * way, ny = -dx / long * way;
        if (!onRoad((outer[i] + outer[j]) / 2 + nx * 7, (outer[i + 1] + outer[j + 1]) / 2 + ny * 7, 2)) continue;
        if (flat && eaves > 6) {
          const heading = Math.atan2(nx, ny), spot = (s: number): [number, number] => [outer[i] + dx * s / long, outer[i + 1] + dy * s / long];
          out.cornice.push(...spot(long / 2), heading, long + 0.5, hung(eaves, tint));
          const windows = french || style.look >= 2 || facadeHash(index, 7) >= 0.25 ? windowsOf(long, eaves, index, french) : null; // Nothing hangs before windows that run right along the wall.
          if (windows) for (let storey = 0; storey < Math.min(windows.storeys, 9); storey++) for (let bay = 0; bay < windows.bays; bay++) {
            const z = windows.foot + storey * windows.high, middle = spot((bay + 0.5) * windows.wide);
            if (french ? storey === 1 || storey === 4 : homely < 0.30 && kind < 2 && storey > 0 && windows.wide > 2.4 && (bay + (homely < 0.1 ? 0 : index)) % (homely < 0.1 ? 1 : 2) === 0) out.balcony.push(...middle, heading, french || homely < 0.1 ? windows.wide : windows.wide * 0.86, hung(z, tint));
            else if (!french && bay && homely > (asian ? 0.35 : 0.80) && random() < (asian ? 0.42 : 0.16)) out.unit.push(...spot(bay * windows.wide), heading, 1, hung(z + 0.35 + 0.5 * random(), tint));
          }
        }
        if (!trades) continue;
        // The bays of the shop fronts in cityFacade.ts.
        const ax = dx / long, ay = dy / long, bays = Math.max(1, Math.floor(long / 4.4 + 0.5)), wide = long / bays;
        for (let bay = 0; bay < bays; bay++) {
          // Along the wall as the shader counts, which is round the house against the clock.
          if (random() > 0.6 || !shopAt(index, Math.floor((way > 0 ? bay : bays - 1 - bay) / 2))) continue;
          const s = (bay + 0.5) * wide, x = outer[i] + ax * s, y = outer[i + 1] + ay * s, heading = Math.atan2(nx, ny);
          if (bare(x, y) || taken.at(x + nx * 1.8, y + ny * 1.8) || onRoad(x + nx * 1.4, y + ny * 1.4, 0.2)) continue;
          shops.awning.push(x + nx * 0.03, y + ny * 0.03, heading, 3.9 * wide / 4.4, dye);
          const extra = random(), clear = !onRoad(x + nx * 2.6, y + ny * 2.6, 0.3) && !taken.at(x + nx * 2.4, y + ny * 2.4);
          if (extra < 0.30 && clear) for (const v of [-1, 1]) shops.cafe.push(x + nx * 1.0 + ax * v * 1.05, y + ny * 1.0 + ay * v * 1.05, heading + 0.3 * (random() - 0.5), 1, random());
          else if (extra < 0.55) for (const v of [-1.6, 1.6]) shops.planter.push(x + nx * 0.45 + ax * v, y + ny * 0.45 + ay * v, heading, 1, random());
          else {
            // At the glass, telephoning beside it, or talking where the pavement is wide.
            const lot = (extra - 0.55) / 0.45, own = lot * 91 % 1, aside = 1.6 * (own - 0.5), from = (away: number): [number, number] => [x + nx * away + ax * aside, y + ny * away + ay * aside];
            if (lot < 0.17 && !onRoad(...from(1.0), 0.3)) out.folk.push(...from(1.0), heading + Math.PI, FOLK.WINDOW, own);
            else if (lot >= 0.17 && lot < 0.27) out.folk.push(...from(0.75), heading, FOLK.PHONE, own);
            else if (lot >= 0.27 && lot < 0.42 && !onRoad(...from(2.3), 1.3) && free(...from(2.3), 1)) out.folk.push(...from(2.3), heading, FOLK.GROUP, own);
          }
        }
      }
    });
  }
  // Cars stand half on the pavement: the kerb is flush there.
  const cars = new Map<string, Array<[number, number]>>(), key = (x: number, y: number) => Math.floor(x / 8) + "," + Math.floor(y / 8);
  for (let i = 0; i < out.parked.length; i += THING) { const at = key(out.parked[i], out.parked[i + 1]), list = cars.get(at), car: [number, number] = [out.parked[i], out.parked[i + 1]]; if (list) list.push(car); else cars.set(at, [car]); }
  const kerbs: number[] = [];
  for (let i = 0; i < out.kerb.length; i += THING) {
    const x = out.kerb[i], y = out.kerb[i + 1]; let clear = true;
    for (const dx of [-4, 4]) for (const dy of [-4, 4]) if (cars.get(key(x + dx, y + dy))?.some(([a, b]) => Math.hypot(a - x, b - y) < 3.6)) clear = false;
    if (clear) for (let k = 0; k < THING; k++) kerbs.push(out.kerb[i + k]);
  }
  out.kerb = kerbs;
  // Nor does anything stand where one of them is parked.
  for (const thing of ["bench", "bin", "bicycles", "bollard"] as const) {
    const room = thing === "bench" || thing === "bicycles" ? 3.4 : 2.7, left: number[] = [];
    for (let i = 0; i < out[thing].length; i += THING) {
      const [x, y] = [out[thing][i], out[thing][i + 1]];
      if (![-4, 4].some((dx) => [-4, 4].some((dy) => cars.get(key(x + dx, y + dy))?.some(([a, b]) => Math.hypot(a - x, b - y) < room)))) left.push(...out[thing].slice(i, i + THING));
    }
    out[thing] = left;
  }
  return Object.fromEntries(THINGS.map((thing) => [thing, Float32Array.from(out[thing])])) as StreetSet;
}
