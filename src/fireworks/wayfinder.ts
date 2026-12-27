import type { StreetNet } from "./cityTraffic.ts";
import type { Blocked } from "./cityWalk.ts";

/** Squares the ground is divided into, metres; what a metre costs along a street and off it; how far round a place its way may end. */
const CELL_M = 4, STREET = 10, OPEN = 17, ROUND_M = 160;
const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

/**
 * Finds the way through a city for somebody on foot, over ground that can
 * really be walked on: round houses and water, over the bridges, and rather
 * along the streets. Pure arithmetic.
 */
export class Wayfinder {
  private readonly half: number;
  private readonly side: number;
  /** What a metre costs in each square; 0 where nobody gets through. */
  private readonly cost: Uint8Array;
  /** Squares that hang together with where the walk began. */
  private readonly open: Uint8Array;
  private readonly spent: Float32Array;
  private readonly back: Int32Array;

  /** `east`, `north`: where the walker stands. */
  constructor(blocked: Blocked, net: StreetNet | null, reach: number, east: number, north: number) {
    const side = this.side = Math.ceil(2 * reach / CELL_M), half = this.half = reach, cost = this.cost = new Uint8Array(side * side);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = this.middle(i), y = this.middle(j);
      if (!blocked(x, y) && !blocked(x + 1.4, y) && !blocked(x - 1.4, y) && !blocked(x, y + 1.4) && !blocked(x, y - 1.4)) cost[j * side + i] = OPEN;
    }
    if (net) for (let street = 0; street + 1 < net.starts.length; street++) {
      // Nobody walks along a motorway.
      if (net.kinds[street] < 1) continue;
      for (let k = net.starts[street]; k + 1 < net.starts[street + 1]; k++) {
        const [ax, ay, bx, by] = net.points.subarray(k * 2, k * 2 + 4), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
        for (let m = 0; m <= n; m++) { const x = ax + (bx - ax) * m / n, y = ay + (by - ay) * m / n; if (Math.abs(x) < half && Math.abs(y) < half && !blocked(x, y)) cost[this.cell(x, y)] = STREET; }
      }
    }
    this.open = new Uint8Array(side * side); this.spent = new Float32Array(side * side); this.back = new Int32Array(side * side);
    const start = this.nearest(east, north, (at) => cost[at] > 0), queue = start < 0 ? [] : [start];
    if (start >= 0) this.open[start] = 1;
    while (queue.length) {
      const at = queue.pop()!, i = at % side, j = (at - i) / side;
      for (let d = 0; d < 4; d++) { const u = i + STEPS[d][0], v = j + STEPS[d][1], next = v * side + u; if (u >= 0 && v >= 0 && u < side && v < side && cost[next] && !this.open[next]) { this.open[next] = 1; queue.push(next); } }
    }
  }

  private middle(i: number): number { return (i + 0.5) * CELL_M - this.half; }
  private cell(x: number, y: number): number { const at = (value: number) => Math.min(this.side - 1, Math.max(0, Math.floor((value + this.half) / CELL_M))); return at(y) * this.side + at(x); }

  /** The nearest square of a kind, or -1. */
  private nearest(x: number, y: number, wanted: (at: number) => boolean): number {
    const { side } = this, at = this.cell(x, y), i = at % side, j = (at - i) / side;
    let best = -1, least = Infinity;
    for (let r = 0; r * CELL_M <= Math.min(ROUND_M, least + CELL_M); r++) for (let v = j - r; v <= j + r; v++) for (let u = i - r; u <= i + r; u += v === j - r || v === j + r ? 1 : Math.max(1, 2 * r)) {
      if (u < 0 || v < 0 || u >= side || v >= side || !wanted(v * side + u)) continue;
      const far = Math.hypot(this.middle(u) - x, this.middle(v) - y);
      if (far < least) { least = far; best = v * side + u; }
    }
    return best;
  }

  /** From one place to another: x, y in turn; ends at the nearest ground that can be reached. Null where one cannot walk there. */
  route(x0: number, y0: number, x1: number, y1: number): number[] | null {
    const { side, cost, open, spent, back } = this, from = this.nearest(x0, y0, (at) => open[at] > 0), to = this.nearest(x1, y1, (at) => open[at] > 0);
    if (from < 0 || to < 0) return null;
    const heap = new Heap(), ti = to % side, tj = (to - ti) / side;
    spent.fill(Infinity); spent[from] = 0; back[from] = -1; heap.push(from, 0);
    while (heap.size) {
      const [at, guess] = heap.pop(), i = at % side, j = (at - i) / side, left = (u: number, v: number) => { const a = Math.abs(u - ti), b = Math.abs(v - tj); return STREET * (Math.max(a, b) + 0.4142 * Math.min(a, b)); };
      if (at === to) break;
      // Reached more cheaply in the meantime.
      if (guess > spent[at] + left(i, j) + 0.5) continue;
      for (let d = 0; d < 8; d++) {
        const [dx, dy] = STEPS[d], u = i + dx, v = j + dy, next = v * side + u;
        if (u < 0 || v < 0 || u >= side || v >= side || !cost[next]) continue;
        // Not through the corner of a house.
        if (d > 3 && (!cost[j * side + u] || !cost[v * side + i])) continue;
        const total = spent[at] + (cost[at] + cost[next]) / 2 * (d > 3 ? 1.4142 : 1);
        if (total < spent[next]) { spent[next] = total; back[next] = at; heap.push(next, total + left(u, v)); }
      }
    }
    if (spent[to] === Infinity) return null;
    const cells: number[] = [];
    for (let at = to; at >= 0; at = back[at]) cells.push(at);
    cells.reverse();
    const route = [x0, y0];
    // As few corners as the squares allow.
    for (let k = 0; k < cells.length - 1;) {
      let next = k + 1, most = Math.max(cost[cells[k]], cost[cells[next]]);
      for (let far = k + 2; far < cells.length && far < k + 60; far++) { most = Math.max(most, cost[cells[far]]); if (this.straight(cells[k], cells[far], most)) next = far; }
      k = next;
      route.push(this.middle(cells[k] % side), this.middle(Math.floor(cells[k] / side)));
    }
    return route;
  }

  /** Whether one gets from square to square in a line, over nothing worse than `most`. */
  private straight(a: number, b: number, most: number): boolean {
    const { side, cost } = this, ai = a % side, aj = (a - ai) / side, di = b % side - ai, dj = (b - b % side) / side - aj, n = Math.max(Math.abs(di), Math.abs(dj)) * 2;
    for (let m = 1; m < n; m++) { const at = Math.round(aj + dj * m / n) * side + Math.round(ai + di * m / n); if (!cost[at] || cost[at] > most) return false; }
    return true;
  }
}

class Heap {
  private readonly ids: number[] = [];
  private readonly worth: number[] = [];
  get size(): number { return this.ids.length; }
  push(id: number, worth: number): void {
    let i = this.ids.length;
    this.ids.push(id); this.worth.push(worth);
    while (i) { const up = (i - 1) >> 1; if (this.worth[up] <= worth) break; this.swap(i, up); i = up; }
  }
  pop(): [number, number] {
    const top: [number, number] = [this.ids[0], this.worth[0]], id = this.ids.pop()!, worth = this.worth.pop()!, n = this.ids.length;
    if (n) {
      this.ids[0] = id; this.worth[0] = worth;
      for (let i = 0; ;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < n && this.worth[l] < this.worth[m]) m = l; if (r < n && this.worth[r] < this.worth[m]) m = r; if (m === i) break; this.swap(i, m); i = m; }
    }
    return top;
  }
  private swap(i: number, j: number): void { for (const list of [this.ids, this.worth]) { const kept = list[i]; list[i] = list[j]; list[j] = kept; } }
}

/** Where somebody is on a route: metres beside it, what is still ahead (their own place first), and how long that is. */
export function ahead(route: readonly number[], x: number, y: number): { off: number; rest: number[]; metres: number } {
  let off = Infinity, at = 0, px = x, py = y;
  for (let i = 0; i + 3 < route.length; i += 2) {
    const ax = route[i], ay = route[i + 1], ux = route[i + 2] - ax, uy = route[i + 3] - ay, square = ux * ux + uy * uy, t = square ? Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy) / square)) : 0, qx = ax + ux * t, qy = ay + uy * t, far = Math.hypot(x - qx, y - qy);
    if (far < off - 0.01) { off = far; at = i; px = qx; py = qy; }
  }
  const rest = [x, y, px, py, ...route.slice(at + 2)];
  let metres = 0;
  for (let i = 0; i + 3 < rest.length; i += 2) metres += Math.hypot(rest[i + 2] - rest[i], rest[i + 3] - rest[i + 1]);
  return { off, rest, metres };
}

/** For a canvas: takes metres east and north to a map with the walker in the middle (`r`, `r`) and what lies ahead of them above. */
export function headingUp(east: number, north: number, heading: number, scale: number, r: number): [number, number, number, number, number, number] {
  const cos = Math.cos(heading) * scale, sin = Math.sin(heading) * scale;
  return [cos, -sin, -sin, -cos, r - cos * east + sin * north, r + sin * east + cos * north];
}
