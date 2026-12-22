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
  water: number[][][];
  wooded: number[][][];
  grass: number[][][];
  /** Class (0 motorway … 5 service road), lanes (0 unknown), points. */
  roads: [number, number, number[]][];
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

/** A square canvas whose drawing units are metres from the site; its first row is the southernmost, as textures are stored. */
function planCanvas(plan: CityPlan, size: number, background: string): [OffscreenCanvas, Canvas2D] {
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext("2d", {
    // Drawn by the processor: on the graphics card so many outlines would hold up the whole page.
    willReadFrequently: true,
  })!;
  context.fillStyle = background;
  context.fillRect(0, 0, size, size);
  const scale = size / (2 * plan.half);
  context.setTransform(scale, 0, 0, scale, size / 2, size / 2);
  context.lineCap = "round";
  context.lineJoin = "round";
  return [canvas, context];
}

function fillAreas(context: Canvas2D, areas: readonly number[][][], unit: number, style: string) {
  context.fillStyle = style;
  for (const rings of areas) {
    context.beginPath();
    for (const ring of rings) trace(context, unpackLine(ring, unit), true);
    context.fill("evenodd");
  }
}

function strokeRoads(context: Canvas2D, plan: CityPlan, kinds: readonly number[], style: string, width: (kind: number, lanes: number) => number, dash: number[] = []) {
  context.strokeStyle = style;
  context.setLineDash(dash);
  for (const [kind, lanes, line] of plan.roads) {
    if (!kinds.includes(kind)) continue;
    context.lineWidth = width(kind, lanes);
    context.beginPath();
    trace(context, unpackLine(line, plan.unit), false);
    context.stroke();
  }
  context.setLineDash([]);
}

export const GROUND_COLOR = "#cbc7bd";

/** Streets, water and green in plain colours. */
export function drawPlan(plan: CityPlan, size: number): OffscreenCanvas {
  const [canvas, context] = planCanvas(plan, size, GROUND_COLOR);
  fillAreas(context, plan.grass, plan.unit, "#a5b586");
  fillAreas(context, plan.wooded, plan.unit, "#8ea473");
  fillAreas(context, plan.water, plan.unit, "#5f8aa3");
  context.strokeStyle = "#a59d92"; context.lineWidth = 4;
  for (const rail of plan.rails) { context.beginPath(); trace(context, unpackLine(rail, plan.unit), false); context.stroke(); }
  // Pavements first, all of them, so that crossings stay open.
  strokeRoads(context, plan, [5], "#bcb8ae", roadWidth);
  strokeRoads(context, plan, [4, 3, 2, 1, 0], "#dedad1", (kind, lanes) => roadWidth(kind, lanes) + 5);
  for (const kind of [4, 3, 2, 1, 0]) strokeRoads(context, plan, [kind], ["#74787d", "#7a7e82", "#7f8387", "#868a8d", "#8e9194"][kind], roadWidth);
  strokeRoads(context, plan, [0, 1, 2], "rgba(255,255,255,.55)", () => 0.7, [6, 9]);
  return canvas;
}

/**
 * Light on the ground, one kind per colour channel: red, the buildings'
 * shadows (`shadow`: metres east and north per metre of height; null for
 * none); green, the dimmer ground at their feet; blue, street lighting.
 */
export function drawLight(plan: CityPlan, size: number, shadow: readonly [number, number] | null): OffscreenCanvas {
  const [canvas, context] = planCanvas(plan, size, "#000");
  context.globalCompositeOperation = "lighter";
  strokeRoads(context, plan, [4, 3, 2, 1, 0], "rgb(0,0,26)", (kind, lanes) => roadWidth(kind, lanes) * 3.2);
  strokeRoads(context, plan, [4, 3], "rgb(0,0,60)", roadWidth);
  strokeRoads(context, plan, [2, 1, 0], "rgb(0,0,125)", roadWidth);
  const outlines = plan.buildings.map((building) => unpackLine(building[5][0], plan.unit));
  for (const [width, level] of [[16, 45], [7, 70]]) {
    context.strokeStyle = `rgb(0,${level},0)`; context.lineWidth = width;
    // One path each: a single path of them all takes minutes to stroke.
    outlines.forEach((outline, index) => { if (plan.buildings[index][1] < 6) { context.beginPath(); trace(context, outline, true); context.stroke(); } });
  }
  if (shadow) {
    context.fillStyle = "rgb(255,0,0)";
    outlines.forEach((ground, index) => {
      // From where the underside's shadow falls to where the top's does.
      const [top, base] = plan.buildings[index], reach = (top - base) * plan.unit, dx = shadow[0] * reach, dy = shadow[1] * reach;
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

const ROOF_GRID = 1024, ROOF_STEP_M = 2.5;
/** Roof heights on a grid over the plan, a few metres around each building included: where the camera must not go. */
export function roofLevels(plan: CityPlan): Uint8Array {
  const [, context] = planCanvas(plan, ROOF_GRID, "#000");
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
export function plantTrees(plan: CityPlan, limit: number, reach: number): Tree[] {
  const size = 2048, scale = size / (2 * plan.half);
  // Green: where trees may be scattered; red: where none may stand.
  const [, context] = planCanvas(plan, size, "#000");
  fillAreas(context, plan.wooded, plan.unit, "#0f0");
  fillAreas(context, plan.water, plan.unit, "#f00");
  context.fillStyle = "#f00";
  for (const [, base, , , , rings] of plan.buildings) if (base < 6) { context.beginPath(); trace(context, unpackLine(rings[0], plan.unit), true); context.fill(); }
  strokeRoads(context, plan, [5, 4, 3, 2, 1, 0], "#f00", roadWidth);
  const mask = context.getImageData(0, 0, size, size).data;
  const at = (x: number, y: number, channel: number) => {
    const column = Math.floor((x + plan.half) * scale), row = Math.floor((y + plan.half) * scale);
    return column >= 0 && row >= 0 && column < size && row < size ? mask[(row * size + column) * 4 + channel] : channel === 0 ? 255 : 0;
  };
  const random = randomFrom(plan.buildings.length + plan.roads.length * 7919);
  const inside = (x: number, y: number) => Math.hypot(x, y) < reach;
  const street: Tree[] = [], park: Tree[] = [];
  const mapped = unpackLine(plan.trees ?? [], plan.unit);
  for (let i = 0; i < mapped.length; i += 2) if (inside(mapped[i], mapped[i + 1])) street.push({ x: mapped[i], y: mapped[i + 1], height: 7 + random() * 6, tone: random() });
  for (const [kind, lanes, line] of street.length > 1500 ? [] : plan.roads) {
    if (kind < 1 || kind > 4) continue;
    const points = unpackLine(line, plan.unit), aside = roadWidth(kind, lanes) / 2 + 2.6;
    let next = 6;
    for (let i = 0; i + 3 < points.length; i += 2) {
      const dx = points[i + 2] - points[i], dy = points[i + 3] - points[i + 1], length = Math.hypot(dx, dy);
      if (length < 0.1) continue;
      for (; next < length; next += 13 + random() * 9) {
        for (const side of [-1, 1]) {
          const x = points[i] + dx / length * next - side * dy / length * aside, y = points[i + 1] + dy / length * next + side * dx / length * aside;
          if (random() < 0.75 && inside(x, y) && at(x, y, 0) < 60) street.push({ x, y, height: 7 + random() * 5, tone: random() });
        }
      }
      next -= length;
    }
  }
  for (let tries = 0; tries < 140_000 && park.length < limit; tries++) {
    const x = (random() * 2 - 1) * reach, y = (random() * 2 - 1) * reach;
    if (inside(x, y) && at(x, y, 1) > 200 && at(x, y, 0) < 60) park.push({ x, y, height: 8 + random() * 9, tone: random() });
  }
  // Too many: keep an even sample of both.
  const all = [...street, ...park], keep = Math.min(1, limit / Math.max(1, all.length));
  return all.filter(() => random() < keep);
}
