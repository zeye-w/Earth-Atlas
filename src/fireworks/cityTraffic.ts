import { raisedRoads } from "./viaducts.ts";
import { drivesOnLeft, roadWidth, unpackLine, type CityPlan } from "./cityPlan.ts";

/**
 * Illustrative traffic on the city's mapped streets: `buildNet` (in the
 * worker) joins the streets into a network, `Traffic` drives the cars over it.
 * Pure arithmetic; cityStreets.ts draws them.
 */
export interface StreetNet {
  /** Corners of all streets, metres east and north, and where each street's corners begin. */
  points: Float32Array; starts: Uint32Array;
  kinds: Uint8Array; widths: Float32Array; oneWay: Uint8Array;
  /** What meets a street's first and last corner (entries 2i and 2i + 1): other streets' numbers, and which corner of them. */
  linkStarts: Uint32Array; linkStreets: Uint32Array; linkCorners: Uint32Array;
  /** Which side is driven on: 1 right, -1 left. */
  side: number;
  /** Height of every corner, metres, where some streets stand on viaducts. */
  heights?: Float32Array;
}

/** Streets of kinds 0 to 4 within `reach`, joined where they share a corner; `aloft` with those on viaducts, after the others. */
export function buildNet(plan: CityPlan, reach: number, aloft = false): StreetNet {
  const streets: { kind: number; width: number; points: number[]; keys: string[]; heights?: number[] }[] = [];
  const rules: (number|undefined)[]=[];
  for (const [index,[kind,lanes,line]] of (plan.ground ? [] : plan.roads).entries()) {
    const rule=plan.trafficRules?.[index];
    if (rule===-1) continue;
    if (kind > 4 || line.length < 4) continue;
    const points = unpackLine(line, plan.unit);
    if (Math.hypot(points[0], points[1]) > reach || Math.hypot(points.at(-2)!, points.at(-1)!) > reach) continue;
    rules.push(rule);
    const keys: string[] = [];
    for (let i = 0; i < points.length; i += 2) keys.push(Math.round(points[i]*100) + "," + Math.round(points[i + 1]*100));
    streets.push({ kind, width: roadWidth(kind, lanes), points, keys });
  }
  const below = streets.length;
  if (aloft) for (const { kind, width, points, heights } of raisedRoads(plan)) {
    if (kind > 4 || points.length < 4 || Math.hypot(points[0], points[1]) > reach || Math.hypot(points.at(-2)!, points.at(-1)!) > reach) continue;
    rules.push(undefined);
    // Those that only cross above one another do not meet.
    streets.push({ kind, width, points, heights, keys: heights.map((h, i) => Math.round(points[i * 2] * 100) + "," + Math.round(points[i * 2 + 1] * 100) + (h < 0.5 ? "" : "," + Math.round(h))) });
  }
  const starts = new Uint32Array(streets.length + 1);
  streets.forEach(({ keys }, i) => { starts[i + 1] = starts[i] + keys.length; });
  const points = new Float32Array(starts[streets.length] * 2), meets = new Map<string, [number, number][]>();
  streets.forEach((street, i) => {
    points.set(street.points, starts[i] * 2);
    street.keys.forEach((key, corner) => { const list = meets.get(key); if (list) list.push([i, corner]); else meets.set(key, [[i, corner]]); });
  });
  const linkStarts = new Uint32Array(streets.length * 2 + 1), linkStreets: number[] = [], linkCorners: number[] = [];
  streets.forEach(({ keys }, i) => [keys[0], keys.at(-1)!].forEach((key, end) => {
    for (const [street, corner] of meets.get(key)!) if (street !== i) { linkStreets.push(street); linkCorners.push(corner); }
    linkStarts[2 * i + end + 1] = linkStreets.length;
  }));
  const oneWay=rules.every(r=>r!==undefined) ? new Uint8Array(rules.length) : carriageways(streets);
  rules.forEach((rule,i)=>{ if (rule!==undefined) oneWay[i]=rule; });
  // Slip roads and their bridges are driven one way, as they are drawn.
  streets.forEach(({ kind, heights }, i) => { if (heights && kind === 4) oneWay[i] = 1; });
  return {
    points, starts, kinds: Uint8Array.from(streets, ({ kind }) => kind), widths: Float32Array.from(streets, ({ width }) => width), oneWay,
    linkStarts, linkStreets: Uint32Array.from(linkStreets), linkCorners: Uint32Array.from(linkCorners),
    side: drivesOnLeft(plan) ? -1 : 1,
    ...(streets.length > below ? { heights: Float32Array.from(streets.flatMap(({ keys, heights }) => heights ?? keys.map(() => 0))) } : {}),
  };
}

/** Motorways, and main streets with another of their kind close by drawn the other way: each is one carriageway, drawn in its direction of travel. */
function carriageways(streets: readonly { kind: number; points: number[] }[]): Uint8Array {
  const CELL = 40, cells = new Map<string, [number, number, number, number, number, number][]>();
  const middles = streets.map(({ kind, points }, i) => {
    const at = Math.max(0, Math.floor(points.length / 4) * 2 - 2), dx = points[at + 2] - points[at], dy = points[at + 3] - points[at + 1], length = Math.hypot(dx, dy) || 1;
    const middle: [number, number, number, number, number, number] = [(points[at] + points[at + 2]) / 2, (points[at + 1] + points[at + 3]) / 2, dx / length, dy / length, kind, i];
    return middle;
  });
  streets.forEach(({ kind, points }, i) => {
    if (kind > 3) return;
    for (let k = 0; k + 3 < points.length; k += 2) {
      const dx = points[k + 2] - points[k], dy = points[k + 3] - points[k + 1], length = Math.hypot(dx, dy);
      if (!length) continue;
      for (let along = 0; along <= length; along += 15) {
        const x = points[k] + dx / length * along, y = points[k + 1] + dy / length * along, key = Math.floor(x / CELL) + "," + Math.floor(y / CELL);
        const list = cells.get(key), entry: [number, number, number, number, number, number] = [x, y, dx / length, dy / length, kind, i];
        if (list) list.push(entry); else cells.set(key, [entry]);
      }
    }
  });
  return Uint8Array.from(middles, ([x, y, dx, dy, kind, i]) => {
    if (kind === 0) return 1;
    if (kind > 3) return 0;
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [ox, oy, odx, ody, other, j] of cells.get((cx + a) + "," + (cy + b)) ?? []) {
      const across = Math.abs((ox - x) * dy - (oy - y) * dx), along = Math.abs((ox - x) * dx + (oy - y) * dy);
      if (j !== i && other === kind && dx * odx + dy * ody < -0.9 && across > 5 && across < 35 && along < 12) return 1;
    }
    return 0;
  });
}

const SPEEDS = [17, 12, 11, 10, 8], BUSY = [1.3, 1.2, 1, 0.7, 0.35], LANE_M = 3.3;
/** A car's body, metres: width, length, height, and its paint (cityStreets.ts). */
export const BODY = 4;

export class Traffic {
  readonly count: number;
  /** Per car: east, north, and its direction's sine and cosine (clockwise from north). */
  readonly places: Float32Array;
  readonly bodies: Float32Array;
  /** Per car, where some streets stand on viaducts: how high its road is there, and how much it climbs per metre ahead. */
  readonly lifts: Float32Array | null;
  private readonly net: StreetNet;
  private readonly street: Uint32Array;
  private readonly corner: Uint32Array;
  private readonly forward: Int8Array;
  private readonly done: Float32Array;
  private readonly lane: Float32Array;
  private state = 20261223;
  /** How fast each goes, 1 at its street's usual speed. */
  readonly pace: Float32Array;
  /** The cars near somebody on foot. */
  near: number[] = [];
  /** Passers-by (passersBy.ts); those on the carriageway are waited for. */
  crowd: { count: number; places: Float32Array; crossing: Uint8Array } | null = null;
  /** Somebody on foot: cars stop for them, and near them keep behind each other. */
  walker: { east: number; north: number } | null = null;

  constructor(net: StreetNet, limit: number) {
    this.net = net;
    const streets = net.kinds.length, totals = new Float64Array(streets + 1);
    for (let i = 0; i < streets; i++) {
      let length = 0;
      for (let k = net.starts[i]; k + 1 < net.starts[i + 1]; k++) length += this.length(k);
      totals[i + 1] = totals[i] + length * BUSY[net.kinds[i]];
    }
    const all = totals[streets];
    // At most a car every 22 m of busy street.
    this.count = Math.min(limit, Math.floor(all / 22));
    this.places = new Float32Array(this.count * 4);
    this.bodies = new Float32Array(this.count * BODY);
    this.lifts = net.heights ? new Float32Array(this.count * 2) : null;
    this.street = new Uint32Array(this.count); this.corner = new Uint32Array(this.count); this.forward = new Int8Array(this.count);
    this.pace = new Float32Array(this.count).fill(1);
    this.done = new Float32Array(this.count); this.lane = new Float32Array(this.count);
    for (let car = 0, i = 0; car < this.count; car++) {
      const at = (car + 0.2 + 0.6 * this.random()) / this.count * all;
      while (i + 1 < streets && totals[i + 1] <= at) i++;
      this.put(car, i, (at - totals[i]) / BUSY[net.kinds[i]]);
      const kind = this.random(), long = net.kinds[i] < 4 && kind > 0.93;
      this.bodies.set(long ? [2.5, 11, 3.1, Math.floor(this.random() * 8)] : kind > 0.85 ? [2.0, 5.4, 2.3, Math.floor(this.random() * 4)] : [1.85, 4.3 + 0.6 * this.random(), 1.5, Math.floor(this.random() * 8)], car * BODY);
      this.place(car, 1);
    }
  }

  private random(): number { this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0; return this.state / 4294967296; }

  /** Of the piece from corner `k` to the next. */
  private length(k: number): number { const { points } = this.net; return Math.hypot(points[k * 2 + 2] - points[k * 2], points[k * 2 + 3] - points[k * 2 + 1]); }

  /** Puts a car on a street, `along` metres from its first corner. */
  private put(car: number, street: number, along: number): void {
    const { net } = this;
    let k = net.starts[street];
    while (k + 2 < net.starts[street + 1] && along > this.length(k)) along -= this.length(k++);
    const forward = net.oneWay[street] || this.random() < 0.5 ? 1 : -1, length = this.length(k);
    along = Math.min(along, length);
    this.street[car] = street; this.corner[car] = k; this.forward[car] = forward;
    this.done[car] = forward > 0 ? along : length - along;
    this.lane[car] = this.random();
  }

  /** Metres to the driver's right of the street's middle. */
  private aside(car: number): number {
    const street = this.street[car], width = this.net.widths[street];
    if (this.net.oneWay[street]) { const lanes = Math.max(1, Math.floor(width / LANE_M)); return (Math.floor(this.lane[car] * lanes) + 0.5) * width / lanes - width / 2; }
    const lanes = Math.max(1, Math.floor(width / 2 / LANE_M));
    return this.net.side * (Math.floor(this.lane[car] * lanes) + 0.5) * width / 2 / lanes;
  }

  /** Moves the car's picture `share` of the way to where it is: corners are rounded off. */
  private place(car: number, share: number): void {
    const { points } = this.net, k = this.corner[car], length = this.length(k) || 1, forward = this.forward[car];
    const dx = (points[k * 2 + 2] - points[k * 2]) / length * forward, dy = (points[k * 2 + 3] - points[k * 2 + 1]) / length * forward;
    const from = forward > 0 ? k : k + 1, aside = this.aside(car), { places } = this, at = car * 4;
    const x = points[from * 2] + dx * this.done[car] + dy * aside, y = points[from * 2 + 1] + dy * this.done[car] - dx * aside;
    if (Math.hypot(x - places[at], y - places[at + 1]) > 30) share = 1;
    places[at] += (x - places[at]) * share;
    places[at + 1] += (y - places[at + 1]) * share;
    const { heights } = this.net, { lifts } = this;
    if (heights && lifts) {
      const [low, high] = forward > 0 ? [heights[k], heights[k + 1]] : [heights[k + 1], heights[k]], z = low + (high - low) * Math.min(1, this.done[car] / length);
      const near = Math.abs(z - lifts[car * 2]) > 3 ? 1 : share;
      lifts[car * 2] += (z - lifts[car * 2]) * near;
      lifts[car * 2 + 1] += ((high - low) / length - lifts[car * 2 + 1]) * near;
    }
    // Turned by angle: between opposite directions there is no in-between to scale up.
    const cross = places[at + 3] * dx - places[at + 2] * dy, dot = places[at + 2] * dx + places[at + 3] * dy;
    const heading = share === 1 ? Math.atan2(dx, dy) : Math.atan2(places[at + 2], places[at + 3]) + Math.atan2(cross, dot) * share;
    places[at + 2] = Math.sin(heading);
    places[at + 3] = Math.cos(heading);
  }

  /** On from the end of a street: mostly straight ahead, never against a carriageway; back where there is no other way. */
  private turn(car: number): void {
    const { net } = this, street = this.street[car], forward = this.forward[car], k = this.corner[car], { points } = net;
    const length = this.length(k) || 1, dx = (points[k * 2 + 2] - points[k * 2]) / length * forward, dy = (points[k * 2 + 3] - points[k * 2 + 1]) / length * forward;
    const end = 2 * street + (forward > 0 ? 1 : 0);
    let best = 0, next = -1, way = 0;
    for (let link = net.linkStarts[end]; link < net.linkStarts[end + 1]; link++) {
      const other = net.linkStreets[link], corner = net.starts[other] + net.linkCorners[link];
      for (const direction of net.oneWay[other] ? [1] : [1, -1]) {
        const piece = direction > 0 ? corner : corner - 1;
        if (piece < net.starts[other] || piece + 1 >= net.starts[other + 1]) continue;
        const long = this.length(piece) || 1, straight = ((points[piece * 2 + 2] - points[piece * 2]) * dx + (points[piece * 2 + 3] - points[piece * 2 + 1]) * dy) / long * direction;
        if (straight < -0.6) continue;
        const wish = (straight + 1.2) * (0.35 + this.random()) * BUSY[net.kinds[other]];
        if (wish > best) { best = wish; next = piece; way = direction; this.street[car] = other; }
      }
    }
    if (next >= 0) { this.corner[car] = next; this.forward[car] = way; this.done[car] = 0; return; }
    this.street[car] = street;
    if (!net.oneWay[street]) { this.forward[car] = -forward; this.done[car] = 0; return; }
    // Off the edge of the map: in again somewhere else.
    this.put(car, Math.floor(this.random() * net.kinds.length), 0);
  }

  private watch(seconds: number): void {
    const { walker, places, bodies, pace, crowd } = this, near: number[] = [];
    for (let car = 0; car < this.count; car++) if (walker && !(this.lifts && this.lifts[car * 2] > 2.2) && Math.abs(places[car * 4] - walker.east) < 140 && Math.abs(places[car * 4 + 1] - walker.north) < 140) near.push(car); else pace[car] = 1;
    this.near = near;
    const afoot: number[] = [];
    if (walker && crowd) for (let i = 0; i < crowd.count; i++) if (crowd.crossing[i]) afoot.push(i);
    for (const car of near) {
      const at = car * 4, [x, y, sin, cos] = [places[at], places[at + 1], places[at + 2], places[at + 3]], front = bodies[car * BODY + 1] / 2;
      let wish = 1;
      const meet = (east: number, north: number, gap: number, wide: number, beside = front) => { const dx = east - x, dy = north - y, ahead = dx * sin + dy * cos - front; if (ahead > -beside && ahead < gap + 9 && Math.abs(dx * cos - dy * sin) < wide) wish = Math.min(wish, Math.max(0, (ahead - gap) / 8)); };
      meet(walker!.east, walker!.north, 2.2, 1.7);
      for (const i of afoot) meet(crowd!.places[i * 4], crowd!.places[i * 4 + 1], 2.0, 1.75, 0.4);
      for (const other of near) if (other !== car && places[other * 4 + 2] * sin + places[other * 4 + 3] * cos > 0.4) meet(places[other * 4] - places[other * 4 + 2] * bodies[other * BODY + 1] / 2, places[other * 4 + 1] - places[other * 4 + 3] * bodies[other * BODY + 1] / 2, 1.6, 1.3);
      pace[car] += (wish - pace[car]) * (1 - Math.exp(-(wish < pace[car] ? 7 : 1.4) * seconds));
    }
  }

  stopLines?: {speed:(x:number,y:number,dx:number,dy:number,front:number,time:number)=>number};
  advance(seconds: number,time=0): void {
    if (!(seconds > 0)) return;
    this.watch(seconds);
    const { net } = this, share = 1 - Math.exp(-5 * seconds);
    for (let car = 0; car < this.count; car++) {
      if(this.stopLines) {
        const a=car*4,p=this.places;
        this.pace[car]=Math.min(this.pace[car],this.stopLines.speed(p[a],p[a+1],p[a+2],p[a+3],this.bodies[car*BODY+1]/2,time));
      }
      this.done[car] += SPEEDS[net.kinds[this.street[car]]] * this.pace[car] * seconds;
      for (let pieces = 0; pieces < 12; pieces++) {
        const k = this.corner[car], length = this.length(k);
        if (this.done[car] < length) break;
        const left = this.done[car] - length, forward = this.forward[car], onward = k + forward, street = this.street[car];
        if (onward >= net.starts[street] && onward + 1 < net.starts[street + 1]) this.corner[car] = onward; else this.turn(car);
        this.done[car] = left;
      }
      this.place(car, share);
    }
  }
}
