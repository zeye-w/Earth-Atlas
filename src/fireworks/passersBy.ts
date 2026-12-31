import type { StreetNet } from "./cityTraffic.ts";
import type { Blocked } from "./cityWalk.ts";
import { SETTLED } from "./settled.ts";

const CELL = 60, STRIDE_M = 1.5, ROAD_CELL_M = 40;
/** How far from the walker they come and go, unless told otherwise. */
const NEAREST_M = 70, FARTHEST_M = 125;
/** Metres beyond a street's edge that one may walk, the widest first. */
const ASIDES = [3.3, 2.7, 2.1, 1.6] as const;
/** A piece of street this short may lie within a broader one it opens into: it is crossed in one go. */
const WITHIN_M = 16;
/** Nobody steps out this close before a car, metres; nor waits longer than this, seconds. */
const CLEAR_M = 15, PATIENCE_S = 25;
/** They come in at least this far from one another, keep this far apart, and do not join as many as this at a kerb within so many metres. */
const SPACED_M = 13, APART_M = 1.5, WAITING = 1, KERB_M = 4;

/** Cars around the one who walks, as Traffic has them: places as here, and lengths in every fourth number from the second. */
export interface Cars { near: readonly number[]; places: Float32Array; bodies: Float32Array; pace: Float32Array }
/** A piece of street seen from one of its ends: its first corner, 1 where one leaves in the order of the corners, and the way out. */
interface Arm { piece: number; way: 1 | -1; x: number; y: number; half: number; kind: number }

/** Whether a place lies on a carriageway, or within `margin` metres of one. */
export function carriageways({ points, starts, widths }: Pick<StreetNet, "points" | "starts" | "widths">): (x: number, y: number, margin: number) => boolean {
  const cells = new Map<number, number[]>(), key = (x: number, y: number) => (Math.floor(x / ROAD_CELL_M) + 4_096) * 8_192 + Math.floor(y / ROAD_CELL_M) + 4_096;
  for (let street = 0; street + 1 < starts.length; street++) for (let k = starts[street]; k + 1 < starts[street + 1]; k++) {
    const [ax, ay, bx, by] = [points[k * 2], points[k * 2 + 1], points[k * 2 + 2], points[k * 2 + 3]], half = widths[street] / 2, pad = half + 1;
    for (let x = Math.floor((Math.min(ax, bx) - pad) / ROAD_CELL_M); x <= Math.floor((Math.max(ax, bx) + pad) / ROAD_CELL_M); x++) for (let y = Math.floor((Math.min(ay, by) - pad) / ROAD_CELL_M); y <= Math.floor((Math.max(ay, by) + pad) / ROAD_CELL_M); y++) {
      const at = (x + 4_096) * 8_192 + y + 4_096, list = cells.get(at);
      if (list) list.push(k, half); else cells.set(at, [k, half]);
    }
  }
  return (x, y, margin) => {
    const list = cells.get(key(x, y));
    if (list) for (let i = 0; i < list.length; i += 2) {
      const at = list[i] * 2, ux = points[at + 2] - points[at], uy = points[at + 3] - points[at + 1], square = ux * ux + uy * uy;
      const t = square ? Math.min(1, Math.max(0, ((x - points[at]) * ux + (y - points[at + 1]) * uy) / square)) : 0, dx = x - points[at] - ux * t, dy = y - points[at + 1] - uy * t, near = list[i + 1] + margin;
      if (near > 0 && dx * dx + dy * dy < near * near) return true;
    }
    return false;
  };
}

/**
 * Illustrative people on the pavements around somebody on foot. Pure
 * arithmetic: each goes from street corner to street corner along the edge of
 * a street, round the corner or across, where they wait for a gap in the
 * traffic. Who falls behind comes in again farther off.
 */
export class PassersBy {
  readonly count: number;
  /** Per person: east, north, sine and cosine of the heading. */
  readonly places: Float32Array;
  /** Per person: how far through a pair of steps (radians), and how much they stride, 0 to 1. */
  readonly gait: Float32Array;
  /** Per person: metres in a pair of steps. */
  readonly stride: Float32Array;
  /** 0 to 1, which one it is. */
  readonly who: Float32Array;
  /** Per person: 1 while on a carriageway, where cars wait for them. */
  readonly crossing: Uint8Array;
  /** How many of them are wanted: the others go once they are far enough, and stay away. */
  wanted: number;
  /** Who sits or stands about, to be walked round. */
  settled: readonly number[] = [];
  cars: Cars | null = null;
  private readonly net: StreetNet;
  private readonly blocked: Blocked;
  private readonly onRoad: (x: number, y: number, margin: number) => boolean;
  private readonly cells = new Map<string, number[]>();
  private readonly streetOf: Uint32Array;
  /** Arms by place, sorted by their bearing. */
  private readonly nodes = new Map<number, Arm[]>();
  /** Per piece and side, once looked at: 1 + index in ASIDES of the widest free line, 9 within another street, -1 closed. */
  private readonly ways: Int8Array;
  /** The piece each one walks along or has just come by, which way, and on which side: 1 for the right. */
  private readonly piece: Int32Array;
  private readonly way: Int8Array;
  private readonly side: Int8Array;
  /** The street corner they make for. */
  private readonly goal: Float32Array;
  /** Streets still to be crossed there, -1 before that is decided. */
  private readonly toCross: Int8Array;
  /** The arm of the junction last reached: walked along, or crossed. */
  private readonly arm: Int8Array;
  private readonly aside: Float32Array;
  private readonly speed: Float32Array;
  private readonly rest: Float32Array;
  private readonly waited: Float32Array;
  private readonly nearest: number;
  private readonly farthest: number;
  private state = 41;

  constructor(net: StreetNet, count: number, blocked: Blocked, east: number, north: number, wanted = count, nearest = NEAREST_M, farthest = FARTHEST_M) {
    this.nearest = nearest; this.farthest = farthest; this.net = net; this.blocked = blocked; this.onRoad = carriageways(net);
    const { points, starts, widths, kinds } = net;
    this.streetOf = new Uint32Array(points.length / 2); this.ways = new Int8Array(points.length);
    const join = (corner: number, piece: number, way: 1 | -1, street: number) => {
      const x = (points[piece * 2 + 2] - points[piece * 2]) * way, y = (points[piece * 2 + 3] - points[piece * 2 + 1]) * way, long = Math.hypot(x, y);
      if (long < 0.05) return;
      const key = this.node(corner), arm: Arm = { piece, way, x: x / long, y: y / long, half: widths[street] / 2, kind: kinds[street] }, list = this.nodes.get(key);
      if (list) list.push(arm); else this.nodes.set(key, [arm]);
    };
    for (let street = 0; street + 1 < starts.length; street++) for (let k = starts[street]; k < starts[street + 1]; k++) {
      this.streetOf[k] = street;
      if (k + 1 >= starts[street + 1]) continue;
      join(k, k, 1, street); join(k + 1, k, -1, street);
      // Nobody walks along a motorway.
      if (kinds[street] < 1) continue;
      const key = Math.floor((points[k * 2] + points[k * 2 + 2]) / 2 / CELL) + "," + Math.floor((points[k * 2 + 1] + points[k * 2 + 3]) / 2 / CELL), list = this.cells.get(key);
      if (list) list.push(k); else this.cells.set(key, [k]);
    }
    for (const arms of this.nodes.values()) if (arms.length > 1) arms.sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    this.count = this.cells.size ? count : 0; this.wanted = wanted;
    this.places = new Float32Array(count * 4); this.gait = new Float32Array(count * 2); this.stride = new Float32Array(count).fill(STRIDE_M); this.who = Float32Array.from({ length: count }, () => this.random());
    this.crossing = new Uint8Array(count); this.piece = new Int32Array(count).fill(-1); this.way = new Int8Array(count); this.side = new Int8Array(count); this.goal = new Float32Array(count * 2); this.toCross = new Int8Array(count); this.arm = new Int8Array(count);
    this.aside = new Float32Array(count); this.speed = new Float32Array(count); this.rest = new Float32Array(count); this.waited = new Float32Array(count);
    for (let i = 0; i < this.count; i++) if (i < wanted) this.enter(i, east, north, 5); else this.leave(i, east, north);
  }

  private random(): number { this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0; return this.state / 4294967296; }
  private length(k: number): number { const { points } = this.net; return Math.hypot(points[k * 2 + 2] - points[k * 2], points[k * 2 + 3] - points[k * 2 + 1]); }
  private node(corner: number): number { const { points } = this.net; return (Math.round(points[corner * 2] * 10) + 500_000) * 1_000_003 + Math.round(points[corner * 2 + 1] * 10); }

  /** Whether one can walk along a piece on a side (`right`: seen in the order of its corners), and how far out: see `ways`. */
  private look(k: number, right: boolean): number {
    const at = k * 2 + (right ? 1 : 0);
    if (this.ways[at]) return this.ways[at];
    const { points, widths, kinds } = this.net, street = this.streetOf[k], long = this.length(k), dx = (points[k * 2 + 2] - points[k * 2]) / long, dy = (points[k * 2 + 3] - points[k * 2 + 1]) / long, side = right ? 1 : -1;
    let found = -1, within = false;
    if (kinds[street] >= 1 && long > 0.05) for (let level = 0; level < ASIDES.length && found < 0; level++) {
      const out = (widths[street] / 2 + ASIDES[level]) * side, from = Math.min(long / 2, 9), steps = Math.max(1, Math.ceil((long - 2 * from) / 3));
      let free = true, house = false;
      for (let n = 0; n <= steps && free; n++) {
        const s = from + (long - 2 * from) * n / steps, x = points[k * 2] + dx * s + dy * out, y = points[k * 2 + 1] + dy * s - dx * out;
        if (this.blocked(x, y)) { free = false; house = true; } else if (this.onRoad(x, y, 0.3)) free = false;
      }
      if (free) found = level + 1; else within ||= !house;
    }
    if (found < 0 && within && long < WITHIN_M) found = 9;
    return this.ways[at] = found;
  }

  /** The corner below, closer to the kerb where a house stands there. */
  private corner(corner: number, arms: readonly Arm[], i: number, turn: number, aside: number): [number, number] {
    let at = this.meeting(corner, arms, i, turn, aside);
    for (const nearer of [2.1, 1.6, 1.1]) if (nearer < aside && this.blocked(...at)) at = this.meeting(corner, arms, i, turn, nearer);
    return at;
  }

  /** Where the pavements of an arm and its neighbour meet, `turn` being 1 for the next one to the left. */
  private meeting(corner: number, arms: readonly Arm[], i: number, turn: number, aside: number): [number, number] {
    const { points } = this.net, x = points[corner * 2], y = points[corner * 2 + 1], a = arms[i], b = arms[(i + turn + arms.length) % arms.length], w = a.half + aside, v = b.half + aside;
    const ax = -a.y * turn * w, ay = a.x * turn * w, bx = b.y * turn * v, by = -b.x * turn * v;
    // Past the end of the only street there.
    if (a === b) return [x + ax - a.x * 1.5, y + ay - a.y * 1.5];
    const cross = b.x * a.y - b.y * a.x;
    if (Math.abs(cross) < 0.25) return a.x * b.x + a.y * b.y < 0 ? [x + (ax + bx) / 2, y + (ay + by) / 2] : [x + ax + a.x * 12, y + ay + a.y * 12];
    const s = Math.max(-12, Math.min(28, (b.x * (by - ay) - b.y * (bx - ax)) / cross));
    return [x + ax + a.x * s, y + ay + a.y * s];
  }

  /** The end a person walks to: its corner of the street, its arms, and which of them is theirs. */
  private ahead(i: number): [number, Arm[], number] {
    const k = this.piece[i], way = this.way[i], corner = way > 0 ? k + 1 : k, arms = this.nodes.get(this.node(corner))!;
    return [corner, arms, arms.findIndex((arm) => arm.piece === k && arm.way === -way)];
  }

  /** Off along a piece. */
  private follow(i: number, piece: number, way: number, side: number): void {
    this.piece[i] = piece; this.way[i] = way; this.side[i] = side; this.toCross[i] = -1;
    const free = this.look(piece, side * way > 0), least = free < 9 ? ASIDES[Math.max(0, free - 1)] : ASIDES[2];
    this.aside[i] = Math.min(this.aside[i], least);
    if (this.aside[i] < least && this.random() < 0.6) this.aside[i] = ASIDES[Math.min(ASIDES.length - 1, Math.max(free < 9 ? free - 1 : 2, Math.floor(this.random() * ASIDES.length)))];
    this.crossing[i] = free === 9 || this.onRoad(this.places[i * 4], this.places[i * 4 + 1], -0.2) ? 1 : 0;
    const [corner, arms, mine] = this.ahead(i);
    this.goal.set(this.corner(corner, arms, mine, side, this.aside[i]), i * 2);
  }

  /** At a street corner: on round it, or over the street to the next one. */
  private decide(i: number): void {
    const [corner, arms, mine] = this.ahead(i), turn = this.side[i], n = arms.length;
    if (this.toCross[i] < 0) {
      // Mostly straight on, and rather round the corner than over many streets.
      let best = 0, over = -1;
      const from = arms[mine], was = this.look(this.piece[i], turn * this.way[i] > 0) === 9;
      for (let m = 0; m < Math.min(n - 1, 3); m++) {
        const arm = arms[(mine + turn * (m + 1) + n * 4) % n];
        if (arm.kind < 1) break;
        const state = this.look(arm.piece, turn * arm.way > 0);
        if (state > 0 && !(state === 9 && was)) { const worth = (1.3 - from.x * arm.x - from.y * arm.y) * (0.4 + this.random()) / (1 + 0.35 * m); if (worth > best) { best = worth; over = m; } }
      }
      // No way on: back on the same pavement.
      // Where somebody waits at the kerb already, round the corner instead, or back.
      if (over > 0 && this.crowded(i, this.places[i * 4], this.places[i * 4 + 1], KERB_M, WAITING - 1)) { const arm = arms[(mine + turn + n) % n], state = arm.kind < 1 ? -1 : this.look(arm.piece, turn * arm.way > 0); over = state > 0 && !(state === 9 && was) ? 0 : this.random() < 0.5 ? -1 : over; }
      if (over < 0) { this.follow(i, this.piece[i], -this.way[i], -turn); return; }
      this.toCross[i] = over; this.arm[i] = mine;
    }
    const next = (this.arm[i] + turn + n) % n;
    if (!this.toCross[i]) { const arm = arms[next]; this.follow(i, arm.piece, arm.way, turn); return; }
    const goal = this.corner(corner, arms, next, turn, this.aside[i]);
    // In the middle of a broad junction there is no waiting: the cars do.
    if (!this.onRoad(this.places[i * 4], this.places[i * 4 + 1], -0.2) && !this.clear(i, goal[0], goal[1])) return;
    this.toCross[i]--; this.arm[i] = next; this.crossing[i] = 1; this.goal.set(goal, i * 2);
  }

  /** On the carriageway: round the nearer end of a car that stands in the way, and not into one that drives. */
  private skirt(i: number, x: number, y: number, step: number): void {
    const { cars, places } = this, at = i * 4;
    if (cars) for (const car of cars.near) {
      const c = car * 4, dx = places[at] - cars.places[c], dy = places[at + 1] - cars.places[c + 1];
      if (dx > 7 || dx < -7 || dy > 7 || dy < -7) continue;
      const sin = cars.places[c + 2], cos = cars.places[c + 3], along = dx * sin + dy * cos, across = dx * cos - dy * sin, half = cars.bodies[c + 1] / 2 + 0.4;
      if (Math.abs(along) > half || Math.abs(across) > cars.bodies[c] / 2 + 0.4) continue;
      const way = along < 0 ? -1 : 1, on = cars.pace[car] > 0.3 && Math.abs(across) > cars.bodies[c] / 2 - 0.2 ? 0 : step * way;
      // Along its side, then past its corner.
      if (half - Math.abs(along) < step * 1.5) { const out = half * way - along; places[at] += sin * out; places[at + 1] += cos * out; } else { places[at] = x + sin * on; places[at + 1] = y + cos * on; }
      return;
    }
  }

  /** No car comes along where person `i` wants to cross. */
  private clear(i: number, x: number, y: number): boolean {
    const { cars, places } = this;
    if (!cars || this.waited[i] > PATIENCE_S) return true;
    const at = i * 4, ex = places[at], ny = places[at + 1];
    for (const car of cars.near) {
      const c = car * 4, sin = cars.places[c + 2], cos = cars.places[c + 3], half = cars.bodies[c + 1] / 2;
      // Seen from the car: how far ahead the line is, and whether it runs across.
      for (const t of [0.15, 0.5, 0.85]) {
        const dx = ex + (x - ex) * t - cars.places[c], dy = ny + (y - ny) * t - cars.places[c + 1], ahead = dx * sin + dy * cos, off = Math.abs(dx * cos - dy * sin);
        if (off < 2.6 && ahead > -half - 1 && ahead < half + (cars.pace[car] > 0.15 ? CLEAR_M : 0.5)) return false;
      }
    }
    return true;
  }

  /** Whether anybody else is within so many metres, or more than `most` of them. */
  private crowded(i: number, x: number, y: number, within: number, most = 0): boolean {
    const { places, piece, settled } = this;
    let near = 0;
    for (let j = 0; j < this.count; j++) if (j !== i && piece[j] >= 0 && Math.abs(places[j * 4] - x) < within && Math.hypot(places[j * 4] - x, places[j * 4 + 1] - y) < within && ++near > most) return true;
    for (let k = 0; k < settled.length; k += SETTLED) if (Math.abs(settled[k] - x) < within && Math.hypot(settled[k] - x, settled[k + 1] - y) < within && ++near > most) return true;
    return false;
  }

  private leave(i: number, east: number, north: number): void {
    this.piece[i] = -1; this.crossing[i] = 0;
    this.places.set([east, north - 9_000, 0, 1], i * 4);
  }

  private enter(i: number, east: number, north: number, nearest: number): void {
    const { places } = this, { points, widths } = this.net;
    for (let tries = 0; tries < 24; tries++) {
      const turn = this.random() * 2 * Math.PI, far = nearest + (this.farthest - nearest) * Math.sqrt(this.random()), list = this.cells.get(Math.floor((east + Math.sin(turn) * far) / CELL) + "," + Math.floor((north + Math.cos(turn) * far) / CELL));
      if (!list) continue;
      const k = list[Math.floor(this.random() * list.length)], way = this.random() < 0.5 ? 1 : -1, side = this.random() < 0.5 ? 1 : -1, free = this.look(k, side * way > 0), long = this.length(k);
      // As many to the metre along a short piece as along a long one.
      if (free < 1 || free === 9 || this.random() > long / 40) continue;
      const aside = ASIDES[Math.max(free - 1, Math.floor(this.random() * ASIDES.length))], from = way > 0 ? k : k + 1, dx = (points[k * 2 + 2] - points[k * 2]) / long * way, dy = (points[k * 2 + 3] - points[k * 2 + 1]) / long * way;
      const edge = Math.min(long / 2, 9), s = edge + this.random() * (long - 2 * edge), out = (widths[this.streetOf[k]] / 2 + aside) * side, x = points[from * 2] + dx * s + dy * out, y = points[from * 2 + 1] + dy * s - dx * out, away = Math.hypot(x - east, y - north);
      if (away < nearest || away > this.farthest || this.blocked(x, y) || this.crowded(i, x, y, SPACED_M)) continue;
      this.aside[i] = aside; this.speed[i] = 1.05 + 0.6 * this.random(); this.rest[i] = this.random() < 0.14 ? 6 + 20 * this.random() : 0; this.waited[i] = 0;
      this.follow(i, k, way, side);
      places.set([x, y, dx, dy], i * 4);
      this.gait[i * 2] = this.random() * 6;
      return;
    }
    // Nowhere for now.
    this.leave(i, east, north);
  }

  advance(seconds: number, east: number, north: number): void {
    const { places, gait, goal, settled } = this, share = 1 - Math.exp(-6 * seconds);
    for (let i = 0; i < this.count; i++) {
      const at = i * 4, away = Math.hypot(places[at] - east, places[at + 1] - north);
      if (i >= this.wanted ? this.piece[i] < 0 || away > this.nearest : this.piece[i] < 0 || away > this.farthest + 12) {
        // Who found no place looks again now and then.
        if (i >= this.wanted) this.leave(i, east, north); else if (this.piece[i] >= 0 || this.random() < 2 * seconds) this.enter(i, east, north, this.nearest);
        continue;
      }
      let moved = 0;
      if (this.rest[i] > 0 && !this.crossing[i]) this.rest[i] -= seconds;
      else {
        if (!this.crossing[i] && this.random() < 0.006 * seconds) this.rest[i] = 4 + 10 * this.random();
        let left = this.speed[i] * (this.crossing[i] ? 1.25 : 1) * seconds;
        const x0 = places[at], y0 = places[at + 1], whole = left;
        for (let legs = 0; legs < 4 && left > 1e-4; legs++) {
          const dx = goal[i * 2] - places[at], dy = goal[i * 2 + 1] - places[at + 1], far = Math.hypot(dx, dy), step = Math.min(far, left);
          if (far > 1e-3) {
            places[at] += dx / far * step; places[at + 1] += dy / far * step; moved += step; left -= step;
            const sin = places[at + 2] + (dx / far - places[at + 2]) * share, cos = places[at + 3] + (dy / far - places[at + 3]) * share, size = Math.hypot(sin, cos);
            if (size > 0.05) { places[at + 2] = sin / size; places[at + 3] = cos / size; }
          }
          if (far > step + 1e-3) break;
          this.crossing[i] = this.onRoad(places[at], places[at + 1], -0.2) ? 1 : 0;
          const was = this.crossing[i], [x, y] = [goal[i * 2], goal[i * 2 + 1]];
          this.decide(i);
          // Still there: waiting for a gap between the cars.
          if (goal[i * 2] === x && goal[i * 2 + 1] === y && this.crossing[i] === was) { this.waited[i] += seconds; break; }
          this.waited[i] = 0;
        }
        if (this.crossing[i]) this.skirt(i, x0, y0, whole);
        // Along the wall of a house that juts out, not into it.
        else if (moved > 0 && this.blocked(places[at], places[at + 1])) { const gx = goal[i * 2] - x0, gy = goal[i * 2 + 1] - y0, far = Math.hypot(gx, gy) || 1, in_ = -this.side[i] * 1.5 * whole, before = this.waited[i];
          places[at] += gy / far * in_; places[at + 1] -= gx / far * in_;
          // No getting past: back, and at last away.
          this.waited[i] += seconds;
          if (before < 1.5 && this.waited[i] >= 1.5) this.follow(i, this.piece[i], -this.way[i], -this.side[i]); else if (this.waited[i] > 5) { this.enter(i, east, north, this.nearest); continue; }
        }
      }
      // They step aside for the one who walks here.
      if (away < 1.1) { const push = (1.1 - away) * share, ux = away > 0.01 ? (places[at] - east) / away : 1, uy = away > 0.01 ? (places[at + 1] - north) / away : 0; places[at] += ux * push; places[at + 1] += uy * push; }
      // Nor do they walk shoulder to shoulder with strangers.
      if (!this.crossing[i]) for (let j = 0; j < this.count; j++) {
        const dx = places[at] - places[j * 4], dy = places[at + 1] - places[j * 4 + 1];
        if (j === i || dx > APART_M || dx < -APART_M || dy > APART_M || dy < -APART_M) continue;
        const near = Math.hypot(dx, dy), push = (APART_M - near) * share * 0.25;
        if (push <= 0 || near < 0.01) continue;
        const x = places[at] + dx / near * push, y = places[at + 1] + dy / near * push;
        if (!this.blocked(x, y) && !this.onRoad(x, y, 0.2)) { places[at] = x; places[at + 1] = y; }
      }
      for (let k = 0; k < settled.length; k += SETTLED) {
        const dx = places[at] - settled[k], dy = places[at + 1] - settled[k + 1];
        if (dx > 0.7 || dx < -0.7 || dy > 0.7 || dy < -0.7) continue;
        const near = Math.hypot(dx, dy), push = (0.7 - near) * share;
        // Somebody stands on the very corner they make for: close enough, or they would be pushed back for ever.
        if (push > 0 && Math.hypot(goal[i * 2] - settled[k], goal[i * 2 + 1] - settled[k + 1]) < 0.75) goal.set([places[at], places[at + 1]], i * 2);
        if (push > 0 && near > 0.01) { places[at] += dx / near * push; places[at + 1] += dy / near * push; }
      }
      gait[i * 2] = (gait[i * 2] + moved / this.stride[i] * 2 * Math.PI) % (2 * Math.PI);
      gait[i * 2 + 1] += ((seconds > 0 ? Math.min(1, moved / seconds / 1.25) : 0) - gait[i * 2 + 1]) * share;
    }
  }
}
