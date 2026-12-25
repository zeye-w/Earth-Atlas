import type { StreetNet } from "./cityTraffic.ts";
import type { Blocked } from "./cityWalk.ts";
import { SETTLED } from "./settled.ts";

const CELL = 60, STRIDE_M = 1.5;
/** How far from the walker they come and go. */
const NEAREST_M = 70, FARTHEST_M = 125;

/**
 * Illustrative people on the pavements around somebody on foot. Pure
 * arithmetic: each follows a street's edge, turns with it, stops now and then,
 * and makes room. Who falls behind comes in again farther off.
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
  /** Who sits or stands about, to be walked round. */
  settled: readonly number[] = [];
  private readonly net: StreetNet;
  private readonly blocked: Blocked;
  private readonly cells = new Map<string, number[]>();
  private readonly streetOf: Uint32Array;
  private readonly corner: Int32Array;
  private readonly forward: Int8Array;
  private readonly side: Int8Array;
  private readonly done: Float32Array;
  private readonly aside: Float32Array;
  private readonly speed: Float32Array;
  private readonly rest: Float32Array;
  private state = 41;

  constructor(net: StreetNet, count: number, blocked: Blocked, east: number, north: number) {
    this.net = net; this.blocked = blocked;
    const { points, starts } = net;
    this.streetOf = new Uint32Array(points.length / 2);
    for (let street = 0; street + 1 < starts.length; street++) for (let k = starts[street]; k < starts[street + 1]; k++) {
      this.streetOf[k] = street;
      // Nobody walks along a motorway.
      if (k + 1 >= starts[street + 1] || net.kinds[street] < 1) continue;
      const key = Math.floor((points[k * 2] + points[k * 2 + 2]) / 2 / CELL) + "," + Math.floor((points[k * 2 + 1] + points[k * 2 + 3]) / 2 / CELL), list = this.cells.get(key);
      if (list) list.push(k); else this.cells.set(key, [k]);
    }
    this.count = this.cells.size ? count : 0;
    this.places = new Float32Array(count * 4); this.gait = new Float32Array(count * 2); this.stride = new Float32Array(count).fill(STRIDE_M); this.who = Float32Array.from({ length: count }, () => this.random());
    this.corner = new Int32Array(count).fill(-1); this.forward = new Int8Array(count); this.side = new Int8Array(count);
    this.done = new Float32Array(count); this.aside = new Float32Array(count); this.speed = new Float32Array(count); this.rest = new Float32Array(count);
    for (let i = 0; i < this.count; i++) this.enter(i, east, north, 5);
  }

  private random(): number { this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0; return this.state / 4294967296; }
  private length(k: number): number { const { points } = this.net; return Math.hypot(points[k * 2 + 2] - points[k * 2], points[k * 2 + 3] - points[k * 2 + 1]); }

  /** Where person `i` wants to be: beside the street, `aside` metres beyond its edge. */
  private wish(i: number, aside = this.aside[i]): [number, number, number, number] {
    const { points, widths } = this.net, k = this.corner[i], long = this.length(k) || 1, way = this.forward[i], from = way > 0 ? k : k + 1;
    const dx = (points[k * 2 + 2] - points[k * 2]) / long * way, dy = (points[k * 2 + 3] - points[k * 2 + 1]) / long * way, out = (widths[this.streetOf[k]] / 2 + aside) * this.side[i];
    return [points[from * 2] + dx * this.done[i] + dy * out, points[from * 2 + 1] + dy * this.done[i] - dx * out, dx, dy];
  }

  private enter(i: number, east: number, north: number, nearest: number): void {
    const { places } = this;
    for (let tries = 0; tries < 24; tries++) {
      const turn = this.random() * 2 * Math.PI, far = nearest + (FARTHEST_M - nearest) * Math.sqrt(this.random()), list = this.cells.get(Math.floor((east + Math.sin(turn) * far) / CELL) + "," + Math.floor((north + Math.cos(turn) * far) / CELL));
      if (!list) continue;
      this.corner[i] = list[Math.floor(this.random() * list.length)];
      this.forward[i] = this.random() < 0.5 ? 1 : -1; this.side[i] = this.random() < 0.5 ? 1 : -1;
      this.done[i] = this.random() * this.length(this.corner[i]); this.aside[i] = 1.7 + 1.9 * this.random(); this.speed[i] = 1.05 + 0.6 * this.random();
      this.rest[i] = this.random() < 0.14 ? 6 + 20 * this.random() : 0;
      const [x, y, dx, dy] = this.wish(i), away = Math.hypot(x - east, y - north);
      if (away < nearest || away > FARTHEST_M || this.blocked(x, y)) continue;
      places.set([x, y, dx, dy], i * 4);
      this.gait[i * 2] = this.random() * 6;
      return;
    }
    // Nowhere for now.
    this.corner[i] = -1;
    places.set([east, north - 9_000, 0, 1], i * 4);
  }

  /** On into another street, mostly straight ahead. */
  private turn(i: number): void {
    const { net } = this, { points, starts } = net, k = this.corner[i], street = this.streetOf[k], way = this.forward[i], long = this.length(k) || 1;
    const dx = (points[k * 2 + 2] - points[k * 2]) / long * way, dy = (points[k * 2 + 3] - points[k * 2 + 1]) / long * way, end = 2 * street + (way > 0 ? 1 : 0);
    let best = 0, next = -1, forward = 1;
    for (let link = net.linkStarts[end]; link < net.linkStarts[end + 1]; link++) {
      const other = net.linkStreets[link], at = starts[other] + net.linkCorners[link];
      if (net.kinds[other] < 1) continue;
      for (const direction of [1, -1]) {
        const piece = direction > 0 ? at : at - 1;
        if (piece < starts[other] || piece + 1 >= starts[other + 1]) continue;
        const straight = ((points[piece * 2 + 2] - points[piece * 2]) * dx + (points[piece * 2 + 3] - points[piece * 2 + 1]) * dy) / (this.length(piece) || 1) * direction, worth = (straight + 1.3) * (0.4 + this.random());
        if (straight > -0.7 && worth > best) { best = worth; next = piece; forward = direction; }
      }
    }
    this.done[i] = 0;
    if (next >= 0) { this.corner[i] = next; this.forward[i] = forward; } else { this.forward[i] = -way as 1 | -1; this.side[i] = -this.side[i] as 1 | -1; }
  }

  advance(seconds: number, east: number, north: number): void {
    const { places, gait, net, settled } = this, share = 1 - Math.exp(-6 * seconds);
    for (let i = 0; i < this.count; i++) {
      const at = i * 4, away = Math.hypot(places[at] - east, places[at + 1] - north);
      if (this.corner[i] < 0 || away > FARTHEST_M + 12) { this.enter(i, east, north, NEAREST_M); continue; }
      let moved = 0;
      if (this.rest[i] > 0) this.rest[i] -= seconds;
      else {
        if (this.random() < 0.006 * seconds) this.rest[i] = 4 + 10 * this.random();
        this.done[i] += this.speed[i] * seconds;
        for (let pieces = 0; pieces < 8 && this.done[i] >= this.length(this.corner[i]); pieces++) {
          const left = this.done[i] - this.length(this.corner[i]), onward = this.corner[i] + this.forward[i], street = this.streetOf[this.corner[i]];
          if (onward >= net.starts[street] && onward + 1 < net.starts[street + 1]) this.corner[i] = onward; else this.turn(i);
          this.done[i] = left;
        }
        let [x, y] = this.wish(i);
        // Closer to the kerb where a house juts out.
        if (this.blocked(x, y)) {
          [x, y] = this.wish(i, 0.7);
          // No way through there: back again.
          if (this.blocked(x, y)) { this.forward[i] = -this.forward[i] as 1 | -1; this.side[i] = -this.side[i] as 1 | -1; this.done[i] = Math.max(0, this.length(this.corner[i]) - this.done[i]) + 0.4; [x, y] = this.wish(i); if (this.blocked(x, y)) [x, y] = this.wish(i, 0.7); }
        }
        const dx = x - places[at], dy = y - places[at + 1], far = Math.hypot(dx, dy), step = Math.min(far, this.speed[i] * 1.35 * seconds);
        if (far > 25) { this.enter(i, east, north, NEAREST_M); continue; }
        // Behind after a corner: wait for them.
        if (far > 1.2) this.done[i] = Math.max(0, this.done[i] - this.speed[i] * seconds * 0.8);
        if (far > 1e-4) {
          moved = step; places[at] += dx / far * step; places[at + 1] += dy / far * step;
          if (step > 1e-4) { const sin = places[at + 2] + (dx / far - places[at + 2]) * share, cos = places[at + 3] + (dy / far - places[at + 3]) * share, size = Math.hypot(sin, cos); if (size > 0.05) { places[at + 2] = sin / size; places[at + 3] = cos / size; } }
        }
      }
      // They step aside for the one who walks here.
      if (away < 1.1) { const push = (1.1 - away) * share, ux = away > 0.01 ? (places[at] - east) / away : 1, uy = away > 0.01 ? (places[at + 1] - north) / away : 0; places[at] += ux * push; places[at + 1] += uy * push; }
      for (let k = 0; k < settled.length; k += SETTLED) {
        const dx = places[at] - settled[k], dy = places[at + 1] - settled[k + 1];
        if (dx > 0.7 || dx < -0.7 || dy > 0.7 || dy < -0.7) continue;
        const near = Math.hypot(dx, dy), push = (0.7 - near) * share;
        if (push > 0 && near > 0.01) { places[at] += dx / near * push; places[at + 1] += dy / near * push; }
      }
      gait[i * 2] = (gait[i * 2] + moved / this.stride[i] * 2 * Math.PI) % (2 * Math.PI);
      gait[i * 2 + 1] += ((seconds > 0 ? Math.min(1, moved / seconds / 1.25) : 0) - gait[i * 2 + 1]) * share;
    }
  }
}
