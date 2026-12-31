import { deckBlocks, decksOver, raisedRoads } from "./viaducts.ts";
import { styleOf } from "./cityStyle.ts";
/**
 * The ground of the 3D city: a plan drawn from OpenStreetMap roads, water and
 * green areas (public/data/cities/, built by scripts/city/build-ground.py),
 * instead of an aerial photograph. The drawing runs in a worker
 * (cityPlanWorker.ts): tens of thousands of outlines take a while.
 */
export interface CityPlan {
  /** Half the plan's side, metres. */
  half: number;
  /** Metres per coordinate unit. */
  unit: number;
  /** The centre, degrees. */
  latitude?: number;
  longitude?: number;
  water: number[][][];
  wooded: number[][][];
  grass: number[][][];
  /** Class (0 motorway … 5 service road), lanes (0 unknown), points. */
  roads: [number, number, number[]][];
  /** Indexed with roads. 1 is one way, 0 two way, -1 excludes motor traffic. */
  trafficRules?: (number | undefined)[];
  footways?: number[][];
  /** Roads that stand above the ground (viaducts.ts), as `roads`, with the height of every corner (units). They are not among `roads`. */
  raised?: [number, number, number[], number[]][];
  rails: number[][];
  /** Mapped trees, as one packed line. */
  trees?: number[];
  /**
   * Top and underside (units), use (1 homes, 2 offices and shops, 3 towers and
   * monuments, 4 public and religious), roof (0 flat, 1 pyramid, 2 gabled,
   * 3 hipped, 4 dome, 5 mansard), roof height (units, 0 unknown), rings. Use
   * 5 stands in for the landmark: it casts the shadow and is not drawn.
   */
  buildings: [number, number, number, number, number, number[][]][];
  /** Colour of bare ground: a launch site in open country, with its concrete pad drawn at the centre. */
  ground?: string;
  /** Lies among mountains (terrain.ts). Set on loading. */
  alpine?: boolean;
  /** A building with a model of its own (eiffelTower.ts), at metres east and north. */
  landmark?: { name: string; at: [number, number] };
}

export function checkPlan(plan: CityPlan): CityPlan {
  if (!(plan?.half > 0) || !(plan.unit > 0) || ![plan.water, plan.wooded, plan.grass, plan.roads, plan.rails, plan.buildings].every(Array.isArray)) throw new Error("Unexpected city plan");
  return plan;
}

/** Points in metres (x east, y north) from a packed line: a first point, then differences. */
export function unpackLine(packed: readonly number[], unit: number): number[] {
  const out = new Array<number>(packed.length);
  let x = 0, y = 0;
  for (let i = 0; i < packed.length; i += 2) { x += packed[i]; y += packed[i + 1]; out[i] = x * unit; out[i + 1] = y * unit; }
  return out;
}

const WIDTHS = [12, 13, 11, 9, 7, 4.5];
export const roadWidth = (kind: number, lanes: number): number => lanes > 0 && kind < 5 ? Math.max(WIDTHS[kind] * 0.7, lanes * 3.4) : WIDTHS[kind] ?? 6;

type Canvas2D = OffscreenCanvasRenderingContext2D;
function trace(context: Canvas2D, points: readonly number[], close: boolean) {
  context.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) context.lineTo(points[i], points[i + 1]);
  if (close) context.closePath();
}

/** A square part of the plan: its middle (metres east and north) and half its side. */
export interface PlanWindow { x: number; y: number; half: number }

/** Whether a line or outline, or anything within `margin` metres of it, shows in the window. */
export function inWindow(points: readonly number[], window: PlanWindow, margin: number): boolean {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    west = Math.min(west, points[i]); east = Math.max(east, points[i]);
    south = Math.min(south, points[i + 1]); north = Math.max(north, points[i + 1]);
  }
  const reach = window.half + margin;
  return west < window.x + reach && east > window.x - reach && south < window.y + reach && north > window.y - reach;
}

/** A square canvas whose drawing units are metres from the site; its first row is the southernmost, as textures are stored. */
function planCanvas(window: PlanWindow, size: number, background: string): [OffscreenCanvas, Canvas2D] {
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext("2d", {
    // Drawn by the processor: on the graphics card so many outlines would hold up the whole page.
    willReadFrequently: true,
  })!;
  context.fillStyle = background;
  context.fillRect(0, 0, size, size);
  const scale = size / (2 * window.half);
  context.setTransform(scale, 0, 0, scale, size / 2 - window.x * scale, size / 2 - window.y * scale);
  context.lineCap = "round";
  context.lineJoin = "round";
  return [canvas, context];
}

function fillAreas(context: Canvas2D, areas: readonly number[][][], unit: number, style: string, window: PlanWindow) {
  context.fillStyle = style;
  for (const rings of areas) {
    const lines = rings.map((ring) => unpackLine(ring, unit));
    if (!inWindow(lines[0], window, 0)) continue;
    context.beginPath();
    for (const line of lines) trace(context, line, true);
    context.fill("evenodd");
  }
}

function strokeRoads(context: Canvas2D, plan: CityPlan, kinds: readonly number[], style: string, window: PlanWindow, width: (kind: number, lanes: number) => number, dash: number[] = []) {
  context.strokeStyle = style;
  context.setLineDash(dash);
  for (const [kind, lanes, line] of plan.roads) {
    if (!kinds.includes(kind)) continue;
    const points = unpackLine(line, plan.unit);
    context.lineWidth = width(kind, lanes);
    if (!inWindow(points, window, context.lineWidth)) continue;
    context.beginPath();
    trace(context, points, false);
    context.stroke();
  }
  context.setLineDash([]);
}

function strokeRaised(context: Canvas2D, plan: CityPlan, style: (kind: number) => string, window: PlanWindow, wide: (width: number) => number) {
  for (const { kind, width, points } of raisedRoads(plan)) {
    context.strokeStyle = style(kind); context.lineWidth = wide(width);
    if (!inWindow(points, window, context.lineWidth)) continue;
    context.beginPath(); trace(context, points, false); context.stroke();
  }
}

/** No trees this near a launch pad (metres). */
const PAD_OPEN_M = 480;

export const GROUND_COLOR = "#8f8e89";
/** Stands for natural ground in the drawing of a town among mountains: cityTerrain.ts puts meadow, forest, rock or snow there. */
export const MEADOW_KEY = [64, 192, 64] as const;

/** Open country for a launch pad without mapped surroundings. */
export const emptyPlan = (): CityPlan => ({ source: "", half: 3_300, unit: 0.5, ground: "#a3ad7f", water: [], wooded: [], grass: [], roads: [], rails: [], buildings: [] } as unknown as CityPlan);

/** Concrete, the flame trench and the way in, under src/fireworks/launchComplex.ts. */
function drawPad(context: Canvas2D) {
  const rect = (style: string, x: number, y: number, wide: number, deep: number) => { context.fillStyle = style; context.fillRect(x, y, wide, deep); };
  rect("#8d9196", -9, -620, 18, 500);
  rect("#b4b1a6", -150, -150, 300, 300);
  rect("#9ba0a5", -125, -125, 250, 250);
  // Slabs, a darker ring road, and what the flames have blackened.
  context.strokeStyle = "rgba(70,74,80,.35)"; context.lineWidth = 0.4;
  for (let at = -125; at <= 125; at += 12.5) { context.beginPath(); context.moveTo(at, -125); context.lineTo(at, 125); context.moveTo(-125, at); context.lineTo(125, at); context.stroke(); }
  context.strokeStyle = "#7c8187"; context.lineWidth = 9; context.strokeRect(-108, -108, 216, 216);
  const soot = context.createRadialGradient(0, -20, 8, 0, -35, 95);
  soot.addColorStop(0, "rgba(38,38,40,.85)"); soot.addColorStop(0.5, "rgba(60,60,62,.45)"); soot.addColorStop(1, "rgba(90,90,92,0)");
  context.fillStyle = soot; context.fillRect(-125, -125, 250, 250);
  context.strokeStyle = "#d9b54a"; context.lineWidth = 0.8; context.beginPath(); context.arc(0, 0, 36, 0, 2 * Math.PI); context.stroke();
}

/** Traffic keeps to the left: of the cities here, in Britain, Japan, Hong Kong and Australia. */
export const drivesOnLeft = ({ latitude = 0, longitude = 0 }: Pick<CityPlan, "latitude" | "longitude">): boolean =>
  (longitude > 129 && longitude < 146 && latitude > 30 && latitude < 46) || (longitude > -8 && longitude < 1.8 && latitude > 49.9 && latitude < 59)
  || (longitude > 16 && longitude < 33 && latitude > -35 && latitude < -22) || (longitude > 113.8 && longitude < 114.5 && latitude > 22.1 && latitude < 22.56) || (longitude > 112 && longitude < 154 && latitude > -44 && latitude < -10);

/** A line beside another one, `offset` metres to its right. */
export function besideLine(points: readonly number[], offset: number): number[] {
  const out: number[] = [], last = points.length - 2;
  for (let i = 0; i <= last; i += 2) {
    const a = Math.max(0, i - 2), b = Math.min(last, i + 2);
    let ax = points[i] - points[a], ay = points[i + 1] - points[a + 1], bx = points[b] - points[i], by = points[b + 1] - points[i + 1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la) { ax /= la; ay /= la; } else { ax = bx / (lb || 1); ay = by / (lb || 1); }
    if (lb) { bx /= lb; by /= lb; } else { bx = ax; by = ay; }
    // Along the bisector, a little farther at a bend so that the distance stays the same.
    const nx = ay + by, ny = -ax - bx, square = nx * nx + ny * ny, scale = offset * 2 / Math.max(square, 1.2);
    out.push(points[i] + nx * scale, points[i + 1] + ny * scale);
  }
  return out;
}

/** A zebra crossing: its middle, the direction of the road away from the junction, and the road. */
export interface Crossing { x: number; y: number; dx: number; dy: number; width: number; kind: number }
/** A junction's middle and the radius left free of lane lines. */
export interface Junction { x: number; y: number; radius: number; kind: number }

const CROSSING_M = 3, SHORT_ARM_M = 15, SAME_JUNCTION_M = 26;

/** Where three or more streets meet, one of them more than a residential one, and the crossings over them. */
export function findJunctions(plan: CityPlan): { junctions: Junction[]; crossings: Crossing[] } {
  interface Arm { line: number; at: number; step: 1 | -1 }
  if (plan.ground) return { junctions: [], crossings: [] };
  const lines = plan.roads.filter(([kind]) => kind >= 1 && kind <= 4).map(([kind, lanes, packed]) => ({ kind, width: roadWidth(kind, lanes), points: unpackLine(packed, plan.unit) }));
  const side = Math.ceil(plan.half * 4 / plan.unit) + 1, keyOf = (x: number, y: number) => (Math.round(x / plan.unit) + side / 2) * side + Math.round(y / plan.unit) + side / 2;
  const nodes = new Map<number, Arm[]>();
  lines.forEach(({ points }, line) => {
    const last = points.length / 2 - 1;
    for (let at = 0; at <= last; at++) {
      const key = keyOf(points[at * 2], points[at * 2 + 1]);
      let arms = nodes.get(key);
      if (!arms) nodes.set(key, arms = []);
      if (at > 0) arms.push({ line, at, step: -1 });
      if (at < last) arms.push({ line, at, step: 1 });
    }
  });
  const armsAt = (x: number, y: number) => nodes.get(keyOf(x, y)) ?? [];
  /** The point `far` metres along an arm, and how the road runs there; streets are mapped in short pieces, so on through plain joints. */
  const along = (arm: Arm, far: number): { x: number; y: number; dx: number; dy: number } | null => {
    let { line, at, step } = arm;
    for (let hops = 0; hops < 60; hops++) {
      const { points } = lines[line], next = at + step;
      const x = points[at * 2], y = points[at * 2 + 1], nx = points[next * 2], ny = points[next * 2 + 1], length = Math.hypot(nx - x, ny - y);
      if (length >= far) return { x: x + (nx - x) / length * far, y: y + (ny - y) / length * far, dx: (nx - x) / length, dy: (ny - y) / length };
      far -= length;
      const arms = armsAt(nx, ny);
      if (arms.length !== 2) return null;
      const on = arms.find((other) => !(other.line === line && other.at === next && other.step === -step));
      if (!on) return null;
      ({ line, at, step } = on);
    }
    return null;
  };
  const cells = new Map<string, Junction[]>(), cell = (x: number, y: number) => Math.floor(x / 30) + "," + Math.floor(y / 30);
  const around = (x: number, y: number) => [-30, 0, 30].flatMap((dx) => [-30, 0, 30].flatMap((dy) => cells.get(cell(x + dx, y + dy)) ?? []));
  const junctions: Junction[] = [], crossings: Crossing[] = [], placed = new Map<string, Crossing[]>();
  const found = [...nodes.values()].filter((arms) => arms.length >= 3 && arms.some(({ line }) => lines[line].kind <= 3))
    .map((arms) => ({ arms, x: lines[arms[0].line].points[arms[0].at * 2], y: lines[arms[0].line].points[arms[0].at * 2 + 1], width: Math.max(...arms.map(({ line }) => lines[line].width)) }))
    .sort((a, b) => b.width - a.width || b.arms.length - a.arms.length || a.x - b.x);
  for (const { arms, x, y, width } of found) {
    const kind = Math.min(...arms.map(({ line }) => lines[line].kind)), near = around(x, y).some((other) => Math.hypot(other.x - x, other.y - y) < SAME_JUNCTION_M);
    const junction = { x, y, radius: width / 2, kind }, key = cell(x, y);
    junctions.push(junction);
    // A big junction is mapped as several nodes: the widest speaks for all.
    if (near) continue;
    const together = cells.get(key);
    if (together) together.push(junction); else cells.set(key, [junction]);
    const ways = arms.map((arm) => ({ arm, way: along(arm, 6) ?? along(arm, 1) }));
    for (const { arm, way } of ways) {
      if (!way) continue;
      const road = lines[arm.line];
      let back = 0;
      for (const other of ways) {
        if (other.arm === arm || !other.way) continue;
        const cos = way.dx * other.way.dx + way.dy * other.way.dy, sin = Math.abs(way.dx * other.way.dy - way.dy * other.way.dx);
        // Straight on: the same street.
        if (cos < -0.94) continue;
        back = Math.max(back, cos > 0.9 ? 99 : (lines[other.arm.line].width / 2 + road.width / 2 * Math.max(0, cos)) / Math.max(sin, 0.3));
      }
      if (!back || back > 22) continue;
      const middle = back + 2.5 + CROSSING_M / 2, spot = along(arm, middle);
      if (!spot || !along(arm, Math.max(SHORT_ARM_M, middle + 6))) continue;
      const spotKey = cell(spot.x, spot.y), others = [-30, 0, 30].flatMap((dx) => [-30, 0, 30].flatMap((dy) => placed.get(cell(spot.x + dx, spot.y + dy)) ?? []));
      if (others.some((other) => Math.hypot(other.x - spot.x, other.y - spot.y) < (road.width + other.width) / 2)) continue;
      const crossing = { ...spot, width: road.width, kind: road.kind }, list = placed.get(spotKey);
      crossings.push(crossing);
      if (list) list.push(crossing); else placed.set(spotKey, [crossing]);
    }
  }
  return { junctions, crossings };
}

const junctionsOf = new WeakMap<CityPlan, ReturnType<typeof findJunctions>>();
const ASPHALT = ["#55585c", "#595c60", "#5d6063", "#626568", "#6a6c6e"];

/** Finer than this (metres to a pixel) the roads show their wear. */
const WORN_M = 0.3;
/** What years leave on asphalt: tracks of the wheels, dirt in the gutters, mended places, trenches and sealed cracks. The same every time. */
function drawWear(context: Canvas2D, plan: CityPlan, window: PlanWindow) {
  const line = (points: readonly number[], width: number, style: string) => { context.lineWidth = width; context.strokeStyle = style; context.beginPath(); trace(context, points, false); context.stroke(); };
  context.lineCap = "butt"; context.lineJoin = "round";
  plan.roads.forEach(([kind, lanes, packed], index) => {
    if (kind > 4) return;
    const points = unpackLine(packed, plan.unit), width = roadWidth(kind, lanes);
    if (!inWindow(points, window, width)) return;
    const count = lanes || Math.max(2, Math.round(width / 3.4)), lane = width / count, random = randomFrom(index * 7919 + 13);
    for (let i = 0; i < count; i++) for (const wheel of [-0.78, 0.78]) line(besideLine(points, (i + 0.5) * lane - width / 2 + wheel), 0.6, "rgba(24,26,30,.11)");
    for (const edge of [-1, 1]) { line(besideLine(points, edge * (width / 2 - 0.45)), 0.9, "rgba(58,50,40,.13)"); line(besideLine(points, edge * (width / 2 - 0.16)), 0.32, "rgba(44,38,32,.32)"); }
    let next = 30 * random();
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [ax, ay, bx, by] = points.slice(i, i + 4), length = Math.hypot(bx - ax, by - ay);
      if (length < 0.5) continue;
      const ux = (bx - ax) / length, uy = (by - ay) / length, at = (s: number, aside: number): [number, number] => [ax + ux * s + uy * aside, ay + uy * s - ux * aside];
      for (; next < length; next += 9 + 26 * random()) {
        const pick = random(), aside = (random() - 0.5) * (width - 2), [x, y] = at(next, aside), room = length - next;
        // Drawn even off the window, or the ones after it would change.
        const long = pick < 0.42 ? 1.5 + 5 * random() : pick < 0.58 ? 12 + 25 * random() : 3 + 9 * random(), wide = pick < 0.42 ? 0.9 + 1.7 * random() : 0.55, dark = random() < 0.65, wander = Array.from({ length: 9 }, () => random() - 0.5);
        if (Math.abs(x - window.x) > window.half + 40 || Math.abs(y - window.y) > window.half + 40) continue;
        if (pick < 0.58) {
          const end = Math.min(long, room), corners = [...at(next, aside - wide / 2), ...at(next + end, aside - wide / 2), ...at(next + end, aside + wide / 2), ...at(next, aside + wide / 2)];
          context.fillStyle = dark ? "rgba(26,28,32,.30)" : "rgba(150,150,146,.20)"; context.beginPath(); trace(context, corners, true); context.fill();
          context.lineWidth = 0.09; context.strokeStyle = "rgba(18,18,20,.55)"; context.stroke();
        } else {
          // A crack, filled with tar: along the road or across it.
          const over = pick > 0.86, points_ = wander.flatMap((w, k) => over ? at(next + w * 0.9, (k / 8 - 0.5) * (width - 0.4)) : at(next + Math.min(long, room) * k / 8, aside + w * 0.7));
          line(points_, 0.10, "rgba(16,16,18,.62)");
        }
      }
      next -= length;
    }
  });
  context.lineCap = "round";
}

/** Lane and edge lines, then zebra crossings with their stop lines. */
function drawMarkings(context: Canvas2D, plan: CityPlan, window: PlanWindow) {
  let found = junctionsOf.get(plan);
  if (!found) junctionsOf.set(plan, found = findJunctions(plan));
  const line = (points: readonly number[]) => { context.beginPath(); trace(context, points, false); context.stroke(); };
  context.lineCap = "butt";
  for (const [kind, lanes, packed] of plan.roads) {
    if (kind > 2) continue;
    const points = unpackLine(packed, plan.unit), width = roadWidth(kind, lanes);
    if (!inWindow(points, window, width)) continue;
    const count = lanes || Math.max(2, Math.round(width / 3.4)), lane = width / count;
    context.setLineDash([6, 9]);
    for (let i = 1; i < count; i++) {
      const offset = i * lane - width / 2, middle = Math.abs(offset) < 0.1;
      context.lineWidth = middle ? 0.35 : 0.22;
      context.strokeStyle = middle ? "rgba(255,255,255,.8)" : "rgba(255,255,255,.6)";
      line(middle ? points : besideLine(points, offset));
    }
    context.setLineDash([]);
    if (kind > 1) continue;
    context.lineWidth = 0.18; context.strokeStyle = "rgba(255,255,255,.5)";
    for (const edge of [-1, 1]) line(besideLine(points, edge * (width / 2 - 0.4)));
  }
  // No lines across a junction.
  for (const { x, y, radius, kind } of found.junctions) {
    if (Math.abs(x - window.x) > window.half + 20 || Math.abs(y - window.y) > window.half + 20) continue;
    context.fillStyle = ASPHALT[kind];
    context.beginPath(); context.arc(x, y, radius - 0.3, 0, 2 * Math.PI); context.fill();
  }
  const side = drivesOnLeft(plan) ? 1 : -1;
  for (const { x, y, dx, dy, width, kind } of found.crossings) {
    if (Math.abs(x - window.x) > window.half + 20 || Math.abs(y - window.y) > window.half + 20) continue;
    // Right of the way out of the junction.
    const rx = dy, ry = -dx, wide = width / 2 - 0.3;
    const across = (from: number, to: number, out: number) => line([x + rx * from + dx * out, y + ry * from + dy * out, x + rx * to + dx * out, y + ry * to + dy * out]);
    context.strokeStyle = ASPHALT[kind]; context.lineWidth = CROSSING_M + 3;
    across(-wide, wide, 0.9);
    context.strokeStyle = "rgba(255,255,255,.72)"; context.lineWidth = CROSSING_M;
    // Whole stripes, the same gap at both kerbs.
    const stripes = Math.max(3, Math.floor(wide * 2 - 0.5)), start = -(stripes - 0.5) / 2;
    context.setLineDash([0.5, 0.5]);
    across(start, start + stripes - 0.5, 0);
    context.setLineDash([]);
    // Where traffic coming in waits.
    context.strokeStyle = "rgba(255,255,255,.65)"; context.lineWidth = 0.35;
    across(side * 0.3, side * wide, CROSSING_M / 2 + 1.5);
  }
  context.lineCap = "round";
}

const wholePlan = (plan: CityPlan): PlanWindow => ({ x: 0, y: 0, half: plan.half });

/** A lawn or bed beside a house: its middle, the way it runs, half its length and half its width. */
export interface Yard { x: number; y: number; ux: number; uy: number; long: number; wide: number; tree: boolean }
const yards = new WeakMap<CityPlan, Yard[]>();
/** Greenery between the houses that the map does not show: along some of their walls, as much as is usual in that city. Streets are drawn over it, houses stand on it. */
export function yardsOf(plan: CityPlan): Yard[] {
  let found = yards.get(plan);
  if (found) return found;
  yards.set(plan, found = []);
  if (plan.ground || plan.alpine) return found;
  const { green } = styleOf(plan), random = randomFrom(plan.buildings.length * 31 + 7);
  for (const [, base, kind, , , rings] of plan.buildings) {
    if (base || kind === 5 || random() > green) continue;
    const outer = unpackLine(rings[0], plan.unit);
    let area = 0;
    for (let i = 0; i < outer.length; i += 2) { const j = (i + 2) % outer.length; area += outer[i] * outer[j + 1] - outer[j] * outer[i + 1]; }
    for (let tries = 0; tries < 2; tries++) {
      const i = Math.floor(random() * outer.length / 2) * 2, j = (i + 2) % outer.length, dx = outer[j] - outer[i], dy = outer[j + 1] - outer[i + 1], length = Math.hypot(dx, dy);
      if (length < 7) continue;
      const side = Math.sign(area), wide = 2 + random() * 5, away = wide + 1.6 + random() * 2, nx = dy / length * side, ny = -dx / length * side;
      found.push({ x: (outer[i] + outer[j]) / 2 + nx * away, y: (outer[i + 1] + outer[j + 1]) / 2 + ny * away, ux: dx / length, uy: dy / length, long: Math.min(26, length * (0.32 + 0.16 * random())), wide, tree: random() < 0.75 });
    }
  }
  return found;
}
function drawYards(context: Canvas2D, plan: CityPlan, window: PlanWindow) {
  for (const { x, y, ux, uy, long, wide } of yardsOf(plan)) {
    if (Math.abs(x - window.x) > window.half + 30 || Math.abs(y - window.y) > window.half + 30) continue;
    const corner = (a: number, b: number): [number, number] => [x + ux * a - uy * b, y + uy * a + ux * b];
    for (const [style, grow] of [["#a3a19a", 0.35], ["#6b7a50", 0]] as const) {
      context.fillStyle = style;
      context.beginPath();
      context.moveTo(...corner(-long - grow, -wide - grow)); context.lineTo(...corner(long + grow, -wide - grow)); context.lineTo(...corner(long + grow, wide + grow)); context.lineTo(...corner(-long - grow, wide + grow));
      context.closePath(); context.fill();
    }
  }
}

/** Streets, water and green in plain colours; of a small window, with finer road markings. */
export function drawPlan(plan: CityPlan, size: number, window = wholePlan(plan)): OffscreenCanvas {
  const [canvas, context] = planCanvas(window, size, plan.alpine ? `rgb(${MEADOW_KEY.join(",")})` : plan.ground ?? GROUND_COLOR), fine = 2 * window.half / size < 1;
  if (!plan.alpine) {
    fillAreas(context, plan.grass, plan.unit, "#6e7c57", window);
    fillAreas(context, plan.wooded, plan.unit, "#6c8052", window);
  }
  if (!plan.alpine && !plan.ground) drawYards(context, plan, window);
  fillAreas(context, plan.water, plan.unit, "#3f5a6a", window);
  context.strokeStyle = "#a59d92"; context.lineWidth = 4;
  for (const rail of plan.rails) {
    const points = unpackLine(rail, plan.unit);
    if (!inWindow(points, window, 4)) continue;
    context.beginPath(); trace(context, points, false); context.stroke();
  }
  // Bare ground under the viaducts.
  strokeRaised(context, plan, () => "#85847f", window, (width) => width + 3);
  // Pavements first, all of them, so that crossings stay open.
  strokeRoads(context, plan, [5], "#8b8b88", window, roadWidth);
  // A kerb, then the pavement inside it.
  if (fine) strokeRoads(context, plan, [4, 3, 2, 1, 0], "#868683", window, (kind, lanes) => roadWidth(kind, lanes) + 5.8);
  strokeRoads(context, plan, [4, 3, 2, 1, 0], "#b0afac", window, (kind, lanes) => roadWidth(kind, lanes) + 5);
  for (const kind of [4, 3, 2, 1, 0]) strokeRoads(context, plan, [kind], ASPHALT[kind], window, roadWidth);
  if (!plan.ground && !plan.alpine && 2 * window.half / size < WORN_M) drawWear(context, plan, window);
  if (fine && !plan.ground) drawMarkings(context, plan, window);
  else strokeRoads(context, plan, [0, 1, 2], fine ? "rgba(255,255,255,.8)" : "rgba(255,255,255,.55)", window, () => fine ? 0.35 : 0.7, [6, 9]);
  if (plan.ground) drawPad(context);
  return canvas;
}

/** A map to find one's way by, not a likeness: dark ground, lighter blocks, light streets. The first row is the southernmost, as in all plans here. */
export function drawMap(plan: CityPlan, size: number, window = wholePlan(plan), streets = false): OffscreenCanvas {
  const [canvas, context] = planCanvas(window, size, "#20262d"), least = 1.6 * 2 * window.half / size;
  const wide = (more: number) => (kind: number, lanes: number) => Math.max(roadWidth(kind, lanes) * 1.15 + more, least + more);
  fillAreas(context, plan.grass, plan.unit, "#2c3f33", window);
  fillAreas(context, plan.wooded, plan.unit, "#2c3f33", window);
  fillAreas(context, plan.water, plan.unit, "#28506b", window);
  fillAreas(context, plan.buildings.map(([, , , , , rings]) => rings), plan.unit, "#39424c", window);
  if (streets) {
    // Neutral asphalt also identifies road pixels to the night shader.
    const width = (kind:number, lanes:number) => Math.max(roadWidth(kind,lanes),least*.72);
    strokeRoads(context,plan,[0,1,2,3,4,5],"#757779",window,(k,l)=>width(k,l)+2.4);
    strokeRoads(context,plan,[5,4,3],"#414141",window,width);
    strokeRoads(context,plan,[2,1,0],"#505050",window,width);
    strokeRoads(context,plan,[2,1,0],"#b5afa0",window,()=>.55,[5,8]);
    return canvas;
  }
  strokeRoads(context, plan, [5], "#4c5661", window, wide(0));
  strokeRoads(context, plan, [4, 3], "#78838f", window, wide(0));
  strokeRoads(context, plan, [2, 1, 0], "#a9b3bd", window, wide(0));
  strokeRaised(context, plan, (kind) => kind > 2 ? "#78838f" : "#a9b3bd", window, (width) => Math.max(width * 1.15, least));
  return canvas;
}

/**
 * Light on the ground, one kind per colour channel: red, the buildings'
 * shadows (`shadow`: metres east and north per metre of height; null for
 * none); green, the dimmer ground at their feet; blue, street lighting.
 */
export function drawLight(plan: CityPlan, size: number, shadow: readonly [number, number] | null, window = wholePlan(plan), trees: readonly Tree[] = []): OffscreenCanvas {
  const [canvas, context] = planCanvas(window, size, "#000");
  context.globalCompositeOperation = "lighter";
  strokeRoads(context, plan, [4, 3, 2, 1, 0], "rgb(0,0,26)", window, (kind, lanes) => roadWidth(kind, lanes) * 3.2);
  strokeRoads(context, plan, [4, 3], "rgb(0,0,60)", window, roadWidth);
  strokeRoads(context, plan, [2, 1, 0], "rgb(0,0,125)", window, roadWidth);
  // The decks of viaducts cast shadows as buildings do.
  const solids = [...plan.buildings, ...deckBlocks(plan)], outlines = solids.map((building) => unpackLine(building[5][0], plan.unit));
  for (const [width, level] of [[16, 45], [7, 70]]) {
    context.strokeStyle = `rgb(0,${level},0)`; context.lineWidth = width;
    // One path each: a single path of them all takes minutes to stroke.
    outlines.forEach((outline, index) => { if (solids[index][1] < 6 && inWindow(outline, window, 16)) { context.beginPath(); trace(context, outline, true); context.stroke(); } });
  }
  // The dim ground under a tree, and its shadow.
  for (const { x, y, height } of trees) {
    if (!inWindow([x, y], window, height * 2)) continue;
    const spot = (style: string, dx: number, dy: number, radius: number) => { context.fillStyle = style; context.beginPath(); context.arc(x + dx, y + dy, radius, 0, 2 * Math.PI); context.fill(); };
    spot("rgb(0,90,0)", 0, 0, height * 0.24);
    if (shadow) for (const [up, radius] of [[0.45, 0.30], [0.75, 0.24]]) spot("rgb(130,0,0)", shadow[0] * height * up, shadow[1] * height * up, height * radius);
  }
  if (shadow) {
    context.fillStyle = "rgb(255,0,0)";
    outlines.forEach((ground, index) => {
      // From where the underside's shadow falls to where the top's does.
      const [top, base] = solids[index], reach = (top - base) * plan.unit, dx = shadow[0] * reach, dy = shadow[1] * reach;
      if (!inWindow(ground, window, Math.hypot(...shadow) * top * plan.unit)) return;
      const outline = base ? ground.map((value, i) => value + shadow[i % 2] * base * plan.unit) : ground;
      context.beginPath();
      trace(context, outline, true);
      trace(context, outline.map((value, i) => value + (i % 2 ? dy : dx)), true);
      context.fill();
      // The sides, all wound one way so that they add up instead of cancelling.
      context.beginPath();
      for (let i = 0; i < outline.length; i += 2) {
        const ax = outline[i], ay = outline[i + 1], j = (i + 2) % outline.length, bx = outline[j], by = outline[j + 1];
        const quad = [ax, ay, bx, by, bx + dx, by + dy, ax + dx, ay + dy];
        trace(context, (bx - ax) * dy - (by - ay) * dx >= 0 ? quad : [ax, ay, ax + dx, ay + dy, bx + dx, by + dy, bx, by], true);
      }
      context.fill();
    });
  }
  return canvas;
}

/** Roof heights without margins, for the shader (cityFacade.ts: HEIGHTS_GLSL): red, 2.5 m a step. */
export function drawHeights(plan: CityPlan, size: number, gone: ReadonlySet<number> = new Set(), faces: readonly { points: readonly (readonly [number, number, number])[] }[] = []): OffscreenCanvas {
  const [canvas, context] = planCanvas(wholePlan(plan), size, "#000");
  for (const [top, , , , , rings] of plan.buildings.filter((_, index) => !gone.has(index)).sort((a, b) => a[0] - b[0])) {
    context.fillStyle = `rgb(${Math.min(255, Math.round(top * plan.unit / ROOF_STEP_M))},0,0)`;
    context.beginPath();
    for (const ring of rings) trace(context, unpackLine(ring, plan.unit), true);
    context.fill("evenodd");
  }
  // Landmark models, seen from above, their highest parts last.
  const lids = faces.map(({ points }) => ({ points, high: points.reduce((sum, point) => sum + point[2], 0) / points.length })).sort((a, b) => a.high - b.high);
  for (const { points, high } of lids) {
    context.fillStyle = `rgb(${Math.min(255, Math.max(0, Math.round(high / ROOF_STEP_M)))},0,0)`;
    context.beginPath();
    trace(context, points.flatMap(([x, y]) => [x, y]), true);
    context.fill();
  }
  return canvas;
}

const ROOF_GRID = 1024, ROOF_STEP_M = 2.5;
/** Roof heights on a grid over the plan, a few metres around each building included: where the camera must not go. */
export function roofLevels(plan: CityPlan): Uint8Array {
  const [, context] = planCanvas(wholePlan(plan), ROOF_GRID, "#000");
  context.lineWidth = 16;
  // Lower first, so that the tallest wins where margins overlap.
  for (const [top, , , , , rings] of [...plan.buildings].sort((a, b) => a[0] - b[0])) {
    context.fillStyle = context.strokeStyle = `rgb(${Math.min(255, Math.ceil(top * plan.unit / ROOF_STEP_M))},0,0)`;
    context.beginPath();
    trace(context, unpackLine(rings[0], plan.unit), true);
    context.fill();
    context.stroke();
  }
  const pixels = context.getImageData(0, 0, ROOF_GRID, ROOF_GRID).data;
  return Uint8Array.from({ length: ROOF_GRID * ROOF_GRID }, (_, i) => pixels[i * 4]);
}

/** Roof height (metres) at a point (metres east and north); 0 outside the plan. */
export function roofLookup(levels: Uint8Array, half: number): (x: number, y: number) => number {
  const cell = 2 * half / ROOF_GRID;
  return (x, y) => {
    const column = Math.floor((x + half) / cell), row = Math.floor((y + half) / cell);
    return column >= 0 && row >= 0 && column < ROOF_GRID && row < ROOF_GRID ? levels[row * ROOF_GRID + column] * ROOF_STEP_M : 0;
  };
}

export interface Tree { x: number; y: number; height: number; tone: number }

/** Deterministic, so that a city always looks the same. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

/**
 * Up to `limit` trees: the mapped ones, then illustrative ones scattered over
 * wooded areas and, where hardly any are mapped, lining the middling streets;
 * none of these on a road, in water or in a building.
 */
export function plantTrees(plan: CityPlan, limit: number, reach: number, streamed = false): Tree[] {
  const size = streamed ? 768 : 2048, scale = size / (2 * plan.half);
  // Green: where trees may be scattered; red: where none may stand.
  const [, context] = planCanvas(wholePlan(plan), size, "#000");
  fillAreas(context, plan.wooded, plan.unit, "#0f0", wholePlan(plan));
  fillAreas(context, plan.water, plan.unit, "#f00", wholePlan(plan));
  context.fillStyle = "#f00";
  for (const [, base, , , , rings] of plan.buildings) if (base < 6) { context.beginPath(); trace(context, unpackLine(rings[0], plan.unit), true); context.fill(); }
  strokeRoads(context, plan, [5, 4, 3, 2, 1, 0], "#f00", wholePlan(plan), roadWidth);
  // Nor under a viaduct, or with its crown through the deck.
  strokeRaised(context, plan, () => "#f00", wholePlan(plan), (width) => width + 7);
  const mask = context.getImageData(0, 0, size, size).data;
  const at = (x: number, y: number, channel: number) => {
    const column = Math.floor((x + plan.half) * scale), row = Math.floor((y + plan.half) * scale);
    return column >= 0 && row >= 0 && column < size && row < size ? mask[(row * size + column) * 4 + channel] : channel === 0 ? 255 : 0;
  };
  const random = randomFrom(plan.buildings.length + plan.roads.length * 7919);
  // Launch pads stand clear, and roads in open country are not avenues.
  const inside = (x: number, y: number) => { const away = Math.hypot(x, y); return away < reach && (!plan.ground || away > PAD_OPEN_M); };
  const { trees: few } = styleOf(plan), street: Tree[] = [], park: Tree[] = [];
  const under = decksOver(raisedRoads(plan)), mapped = unpackLine(plan.trees ?? [], plan.unit);
  for (let i = 0; i < mapped.length; i += 2) if (inside(mapped[i], mapped[i + 1]) && !under(mapped[i], mapped[i + 1], 2.5).length && (!streamed || at(mapped[i],mapped[i+1],0)<125)) street.push({ x: mapped[i], y: mapped[i + 1], height: 7 + random() * 6, tone: random() });
  const mappedCount=street.length;
  const sample=(trees:Tree[],count:number)=>Array.from({length:Math.min(count,trees.length)},(_,i)=>trees[Math.floor(i*trees.length/Math.min(count,trees.length))]);
  if (streamed && mappedCount>=limit) return sample(street,limit);
  for (const [kind, lanes, line] of street.length > 1500 || plan.ground ? [] : plan.roads) {
    if (kind < 1 || kind > 4) continue;
    const points = unpackLine(line, plan.unit), aside = roadWidth(kind, lanes) / 2 + 2.6;
    let next = 6;
    for (let i = 0; i + 3 < points.length; i += 2) {
      const dx = points[i + 2] - points[i], dy = points[i + 3] - points[i + 1], length = Math.hypot(dx, dy);
      if (length < 0.1) continue;
      for (; next < length; next += 13 + random() * 9) {
        for (const side of [-1, 1]) {
          const x = points[i] + dx / length * next - side * dy / length * aside, y = points[i + 1] + dy / length * next + side * dx / length * aside;
          if (random() < 0.75 * (few?.street ?? 1) && inside(x, y) && at(x, y, 0) < 60) street.push({ x, y, height: 7 + random() * 5, tone: random() });
        }
      }
      next -= length;
    }
  }
  const attempts=streamed ? (plan.wooded.length ? limit*12 : 0) : Math.max(140_000, limit*12);
  for (let tries = 0; tries < attempts && park.length < limit; tries++) {
    const x = (random() * 2 - 1) * reach, y = (random() * 2 - 1) * reach;
    if (inside(x, y) && at(x, y, 1) > 200 && at(x, y, 0) < 60) park.push({ x, y, height: 8 + random() * 9, tone: random() });
  }
  if (streamed) return [...street.slice(0,mappedCount),...sample([...street.slice(mappedCount),...park],limit-mappedCount)];
  // In the greenery between the houses.
  const garden = yardsOf(plan).filter(({ x, y, tree }) => tree && inside(x, y) && at(x, y, 0) < 60).map(({ x, y }): Tree => ({ x, y, height: 5 + random() * 6, tone: random() }));
  // Too many: keep an even sample of all.
  const share = (trees: Tree[], part = 1) => part < 1 ? trees.filter(() => random() < part) : trees;
  const all = [...street, ...share(park, few?.park), ...share(garden, few?.garden)], keep = Math.min(1, limit / Math.max(1, all.length));
  const kept = all.filter(() => random() < keep);
  // The shader (cityStreets.ts) tells the kind of tree by its tone: here evergreens, and those that turn yellow.
  return few ? kept.map((tree) => ({ ...tree, height: tree.height * few.tall, tone: (Math.floor(tree.tone * 70) + 0.02 + (few.evergreen ? 0.18 : 0.33) * random()) / 71.7 })) : kept;
}
