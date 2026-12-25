import { Cartesian3, Matrix4, type Viewer } from "cesium";

/**
 * Going about a 3D city on foot: eyes at a person's height, houses and water
 * stop one. The upper part is plain arithmetic for tests, the class below
 * takes the camera and the hand.
 */
export interface Walker { east: number; north: number; heading: number; /** Up is positive. */ pitch: number }
/** Whether a place (metres east and north) cannot be stood on. */
export type Blocked = (east: number, north: number) => boolean;
/** Wanted movement: ahead and to the right, 1 at a run. */
export interface Stride { ahead: number; right: number }

/** A camera's place seen from above: metres, radians, `pitch` downwards. */
export interface View { x: number; y: number; z: number; heading: number; pitch: number }

const EYE_M = 1.7;
/** A brisk pace, and a run: quicker than life, or a street would take minutes. */
const WALK_MPS = 3.2, RUN_MPS = 9;
export const WALK_SHARE = WALK_MPS / RUN_MPS;
/** Metres a step takes one: longer ones at a run. */
export const stepLength = (speed: number): number => 1.65 + 1.15 * Math.min(1, Math.max(0, (speed - WALK_MPS) / (RUN_MPS - WALK_MPS)));
/** Kept from walls, so that they are never cut open by the near plane. */
const BODY_M = 1.25, STEP_M = 0.35;
const LOOK_UP = 1.35, LOOK_DOWN = -1.1;
/** Radians for each pixel the mouse is moved while the picture holds it; more at once than this is a slip of the browser. */
const MOUSE_LOOK = 0.0021, MOUSE_SLIP = 400;
/** As far as a click may send one. */
const CLICK_REACH_M = 140;

/** One bit per square metre: set where nobody can stand. */
export function blockedLookup(bits: Uint8Array, half: number, cell: number): Blocked {
  const side = Math.ceil(2 * half / cell);
  return (east, north) => {
    const column = Math.floor((east + half) / cell), row = Math.floor((north + half) / cell);
    if (column < 0 || row < 0 || column >= side || row >= side) return true;
    const i = row * side + column;
    return (bits[i >> 3] >> (i & 7) & 1) === 1;
  };
}
const RIM = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * BODY_M, Math.sin(i * Math.PI / 4) * BODY_M] as const);
/** Room for a body, not just a point. */
export const roomFor = (blocked: Blocked): Blocked => (east, north) => blocked(east, north) || RIM.some(([x, y]) => blocked(east + x, north + y));

/** Moves by metres, sliding along what is in the way. */
export function stepWalker(walker: Walker, east: number, north: number, tight: Blocked): Walker {
  const count = Math.max(1, Math.ceil(Math.hypot(east, north) / STEP_M)), next = { ...walker };
  for (let i = 0; i < count; i++) {
    const x = east / count, y = north / count;
    if (!tight(next.east + x, next.north + y)) { next.east += x; next.north += y; continue; }
    // Along the wall: the nearest direction that is free, slower the more it turns aside.
    let freed = false;
    for (const turn of [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) {
      const cos = Math.cos(turn), sin = Math.sin(turn), u = (x * cos - y * sin) * cos, v = (x * sin + y * cos) * cos;
      if (!tight(next.east + u, next.north + v)) { next.east += u; next.north += v; freed = true; break; }
    }
    if (!freed) break;
  }
  return next;
}

const FLOOD_M = 4, WIDE_ENOUGH = 1_500;
/** Whether streets lead on from a place; `shut` keeps the squares of closed yards already looked through. */
function leadsOn(east: number, north: number, tight: Blocked, shut: Set<string>): boolean {
  const from: [number, number] = [Math.round(east / FLOOD_M), Math.round(north / FLOOD_M)], seen = new Set([from.join()]), queue = [from];
  while (queue.length && seen.size < WIDE_ENOUGH) {
    const [i, j] = queue.pop()!;
    if (shut.has(i + "," + j)) return false;
    for (const [u, v] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { const key = u + "," + v; if (!seen.has(key) && !tight(u * FLOOD_M, v * FLOOD_M)) { seen.add(key); queue.push([u, v]); } }
  }
  if (seen.size >= WIDE_ENOUGH) return true;
  for (const key of seen) shut.add(key);
  return false;
}

/** The nearest free place to a wished one, on open ground from where streets lead on; null if there is none around. */
export function freePlace(east: number, north: number, tight: Blocked, reach = 400): [number, number] | null {
  let gap: [number, number] | null = null;
  const shut = new Set<string>();
  for (let r = 0; r <= reach; r += 3) for (let i = 0, n = Math.max(1, Math.round(r * 1.2)); i < n; i++) {
    const a = i / n * 2 * Math.PI, x = east + Math.sin(a) * r, y = north + Math.cos(a) * r;
    if (tight(x, y)) continue;
    gap ??= [x, y];
    if ([0, 1, 2, 3, 4, 5, 6, 7].every((k) => !tight(x + Math.sin(k * Math.PI / 4) * 5, y + Math.cos(k * Math.PI / 4) * 5)) && leadsOn(x, y, tight, shut)) return [x, y];
  }
  return gap;
}

/** Down the street: the way with the longest free view, near the present one. */
export function openHeading(east: number, north: number, heading: number, blocked: Blocked): number {
  let best = heading, most = -Infinity;
  for (let i = 0; i < 36; i++) {
    const turn = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI / 18, way = heading + turn;
    let free = 0;
    while (free < 220 && !blocked(east + Math.sin(way) * free, north + Math.cos(way) * free)) free += 2;
    const worth = free - 32 * Math.abs(turn);
    if (worth > most) { most = worth; best = way; }
  }
  return best;
}

const KEYS: Readonly<Record<string, readonly [number, number]>> = { KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, -1], KeyD: [0, 1] };
const TURNS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, KeyQ: -1, KeyE: 1 };
/** Keys held down to a stride and a turn (-1 to 1). */
export function strideOf(held: ReadonlySet<string>): Stride & { turn: number } {
  let ahead = 0, right = 0, turn = 0;
  for (const code of held) { const go = KEYS[code]; if (go) { ahead += go[0]; right += go[1]; } turn += TURNS[code] ?? 0; }
  ahead = Math.sign(ahead); right = Math.sign(right);
  const size = (held.has("ShiftLeft") || held.has("ShiftRight") ? 1 : WALK_SHARE) / Math.max(1, Math.hypot(ahead, right));
  return { ahead: ahead * size, right: right * size, turn: Math.sign(turn) };
}

const smooth = (t: number) => { const s = Math.min(1, Math.max(0, t)); return s * s * (3 - 2 * s); };
interface Pose { x: number; y: number; z: number; heading: number; pitch: number }
interface Trip { from: Pose; to: Pose; since: number; long: number; down: boolean; done: () => void }

export interface WalkOptions { blocked: Blocked; /** Slim things, which one can pass closely. */ posts: Blocked; ground: (east: number, north: number) => number; reach: number; /** The camera's place before; its pitch looks down. */ from: View; start: Walker; still: boolean }

export class CityWalk {
  readonly walker: Walker;
  /** The stick on a touch screen. */
  stick: Stride = { ahead: 0, right: 0 };
  /** Metres above the ground there: many while it still comes down. */
  height = 1_000;
  /** Stands still while a menu or the map is open. */
  private paused = false;
  /** Steps taken; a foot comes down halfway through each. */
  steps = 0;
  private readonly viewer: Viewer;
  private readonly frame: Matrix4;
  private readonly options: WalkOptions;
  private readonly tight: Blocked;
  private readonly held = new Set<string>();
  private speed = { east: 0, north: 0, turn: 0 };
  private target: { east: number; north: number; best: number; stuck: number } | null = null;
  private goal: { heading: number; pitch: number };
  private hand: { id: number; x: number; y: number; since: number; far: number } | null = null;
  private trip: Trip | null;
  private raf = 0;
  private last = 0;
  private lift: number;
  private ended = false;
  private readonly removers: Array<() => void> = [];

  constructor(viewer: Viewer, frame: Matrix4, options: WalkOptions) {
    this.viewer = viewer;
    this.frame = frame;
    this.options = options;
    const room = roomFor((east, north) => Math.hypot(east, north) > options.reach || options.blocked(east, north));
    this.tight = (east, north) => room(east, north) || (options.posts(east, north) && !options.posts(this.walker.east, this.walker.north));
    this.walker = { ...options.start };
    this.goal = { heading: this.walker.heading, pitch: this.walker.pitch };
    this.lift = options.ground(this.walker.east, this.walker.north);
    this.trip = { from: { ...options.from, pitch: -options.from.pitch }, to: this.pose(), since: 0, long: options.still ? 0.01 : 2.6, down: true, done: () => undefined };
    const canvas = viewer.canvas;
    const on = <K extends keyof HTMLElementEventMap>(name: K, listener: (event: HTMLElementEventMap[K]) => void) => {
      const only = (event: HTMLElementEventMap[K]) => { event.stopImmediatePropagation(); listener(event); };
      canvas.addEventListener(name, only, { capture: true, passive: false });
      this.removers.push(() => canvas.removeEventListener(name, only, { capture: true }));
    };
    on("pointerdown", (event) => {
      if (this.hand || this.paused || document.pointerLockElement === canvas) return;
      this.hand = { id: event.pointerId, x: event.clientX, y: event.clientY, since: performance.now(), far: 0 };
      try { canvas.setPointerCapture(event.pointerId); } catch { /* a synthetic pointer cannot be captured */ }
    });
    on("pointermove", (event) => {
      if (document.pointerLockElement === canvas) {
        // The mouse is the head now, not a hand on the picture: to the right is to the right.
        const { movementX: x, movementY: y } = event;
        if (this.paused || this.trip || Math.abs(x) + Math.abs(y) > MOUSE_SLIP) return;
        this.goal.heading += x * MOUSE_LOOK;
        this.goal.pitch = Math.min(LOOK_UP, Math.max(LOOK_DOWN, this.goal.pitch - y * MOUSE_LOOK));
        this.wake();
        return;
      }
      const { hand } = this;
      if (!hand || hand.id !== event.pointerId) return;
      const dx = event.clientX - hand.x, dy = event.clientY - hand.y;
      hand.x = event.clientX; hand.y = event.clientY; hand.far += Math.abs(dx) + Math.abs(dy);
      // What is under the pointer stays under it, as when the city is turned from above.
      const angle = this.fovy() / Math.max(1, canvas.clientHeight);
      this.goal.heading -= dx * angle;
      this.goal.pitch = Math.min(LOOK_UP, Math.max(LOOK_DOWN, this.goal.pitch + dy * angle));
      this.wake();
    });
    const release = (event: PointerEvent) => {
      const { hand } = this;
      if (!hand || hand.id !== event.pointerId) return;
      this.hand = null;
      // With a mouse a click takes hold of the picture instead (WalkHud.tsx).
      if (event.type === "pointerup" && event.pointerType !== "mouse" && hand.far < 8 && performance.now() - hand.since < 450) this.goTo(event.clientX, event.clientY);
    };
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) on(name, release);
    on("wheel", (event) => event.preventDefault());
    on("dblclick", () => undefined);
    on("contextmenu", (event) => event.preventDefault());
    const key = (event: KeyboardEvent) => {
      const at = event.target as HTMLElement | null;
      if (event.type === "keyup") { this.held.delete(event.code); return; }
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      // An open menu or a text field keeps its keys.
      if (at?.closest?.("input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable], .city-menu-list, [role=dialog]")) return;
      if (this.paused) return;
      if (!(event.code in KEYS) && !(event.code in TURNS) && !event.code.startsWith("Shift")) return;
      if (!event.code.startsWith("Shift")) event.preventDefault();
      this.held.add(event.code);
      this.target = null;
      this.wake();
    };
    const clear = () => this.held.clear();
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", clear);
    this.removers.push(() => { window.removeEventListener("keydown", key); window.removeEventListener("keyup", key); window.removeEventListener("blur", clear); });
    this.wake();
  }

  /** Whether it goes back up, or is done. */
  get leaving(): boolean { return this.ended || Boolean(this.trip && !this.trip.down); }

  /** Menus and the map take the keys and the mouse, or give them back. */
  setPaused(on: boolean): void { this.paused = on; this.hand = null; if (on) { this.held.clear(); this.stick = { ahead: 0, right: 0 }; this.target = null; } this.wake(); }

  setStick(ahead: number, right: number): void { this.stick = { ahead, right }; if (ahead || right) this.target = null; this.wake(); }

  /** Up again to a view from above. */
  leave(to: View, done: () => void): void {
    if (this.leaving) return;
    this.held.clear();
    this.trip = { from: this.pose(), to: { ...to, pitch: -to.pitch }, since: 0, long: this.options.still ? 0.01 : 2.2, down: false, done };
    this.wake();
  }

  private pose(): Pose {
    const { east, north, heading, pitch } = this.walker;
    // A slight sway with each step.
    const pace = this.options.still ? 0 : Math.min(1, Math.hypot(this.speed.east, this.speed.north) / WALK_MPS), step = this.steps * Math.PI, aside = 0.018 * Math.sin(step) * pace;
    return { x: east + Math.cos(heading) * aside, y: north - Math.sin(heading) * aside, z: this.lift + EYE_M + (0.034 * Math.abs(Math.cos(step)) - 0.017) * pace, heading, pitch };
  }

  private fovy(): number { return (this.viewer.camera.frustum as unknown as { fovy?: number }).fovy ?? 0.8; }

  /** Walks towards the ground under a screen point. */
  private goTo(clientX: number, clientY: number): void {
    if (this.trip) return;
    const { canvas } = this.viewer, box = canvas.getBoundingClientRect(), tan = Math.tan(this.fovy() / 2), { x, y, z, heading, pitch } = this.pose();
    const sx = ((clientX - box.left) / box.width * 2 - 1) * tan * box.width / box.height, sy = (1 - (clientY - box.top) / box.height * 2) * tan;
    const flat = Math.cos(pitch) - Math.sin(pitch) * sy, up = Math.sin(pitch) + Math.cos(pitch) * sy, sin = Math.sin(heading), cos = Math.cos(heading);
    const e = sin * flat + cos * sx, n = cos * flat - sin * sx, level = Math.hypot(e, n);
    let far = 0;
    // As far as the ground, a wall, or the reach of a click.
    for (; far < CLICK_REACH_M; far += 0.5) { const u = x + e / level * far, v = y + n / level * far; if (z + up / level * far < this.options.ground(u, v) || this.tight(u, v)) break; }
    if (up > 0.25 * level || far < 1.5) return;
    this.target = { east: x + e / level * far, north: y + n / level * far, best: far, stuck: 0 };
    this.wake();
  }

  private wake(): void { if (!this.raf && !this.ended) { this.last = 0; this.raf = requestAnimationFrame(this.step); } }

  private step = (time: number): void => {
    this.raf = 0;
    if (this.ended || this.viewer.isDestroyed()) return;
    const seconds = this.last ? Math.min(0.1, (time - this.last) / 1000) : 1 / 60;
    this.last = time;
    if (this.trip) { this.travel(this.trip, time); return; }
    const { walker, speed, goal, stick } = this, keys = strideOf(this.held);
    let { ahead, right } = keys;
    if (stick.ahead || stick.right) ({ ahead, right } = stick);
    const sin = Math.sin(walker.heading), cos = Math.cos(walker.heading);
    let east = (sin * ahead + cos * right) * RUN_MPS, north = (cos * ahead - sin * right) * RUN_MPS;
    if (this.target && !ahead && !right) {
      const dx = this.target.east - walker.east, dy = this.target.north - walker.north, far = Math.hypot(dx, dy);
      if (far < this.target.best - 0.3) { this.target.best = far; this.target.stuck = 0; } else this.target.stuck += seconds;
      // There, or stuck at a corner.
      if (far < 0.6 || this.target.stuck > 0.9) this.target = null;
      else { const pace = Math.min(RUN_MPS * 0.62, 1.2 + far * 1.4); east = dx / far * pace; north = dy / far * pace; }
    }
    // Off with a push, and a few steps to stand still.
    const ease = 1 - Math.exp(-(Math.hypot(east, north) > 0.1 ? 5.5 : 7.5) * seconds);
    speed.east += (east - speed.east) * ease; speed.north += (north - speed.north) * ease; speed.turn += (keys.turn * 1.5 - speed.turn) * ease;
    const going = Math.hypot(speed.east, speed.north);
    if (going > 0.02) {
      const next = stepWalker(walker, speed.east * seconds, speed.north * seconds, this.tight), moved = Math.hypot(next.east - walker.east, next.north - walker.north);
      this.steps += moved / stepLength(going);
      if (moved < going * seconds * 0.2) { speed.east *= 0.6; speed.north *= 0.6; }
      walker.east = next.east; walker.north = next.north;
    } else speed.east = speed.north = 0;
    goal.heading += speed.turn * seconds;
    const catching = 1 - Math.exp(-16 * seconds);
    walker.heading += (goal.heading - walker.heading) * catching;
    walker.pitch += (goal.pitch - walker.pitch) * catching;
    const floor = this.options.ground(walker.east, walker.north);
    this.lift += (floor - this.lift) * (1 - Math.exp(-12 * seconds));
    this.height = EYE_M;
    this.apply(this.pose());
    const resting = !going && !this.target && !keys.ahead && !keys.right && !stick.ahead && !stick.right && Math.abs(speed.turn) < 1e-3 && Math.abs(goal.heading - walker.heading) + Math.abs(goal.pitch - walker.pitch) < 2e-4 && Math.abs(floor - this.lift) < 0.01;
    if (!resting) this.raf = requestAnimationFrame(this.step);
  };

  /** Over the roofs first and then straight down into the street, or the other way round. */
  private travel(trip: Trip, time: number): void {
    trip.since ||= time;
    const t = Math.min(1, (time - trip.since) / 1000 / trip.long), across = trip.down ? smooth(t / 0.62) : smooth((t - 0.38) / 0.62), fall = trip.down ? smooth((t - 0.18) / 0.82) : smooth(t / 0.82), turn = smooth(t), { from, to } = trip;
    const mix = (a: number, b: number, part: number) => a + (b - a) * part, way = to.heading - from.heading, short = way - Math.round(way / (2 * Math.PI)) * 2 * Math.PI;
    const pose = { x: mix(from.x, to.x, across), y: mix(from.y, to.y, across), z: mix(from.z, to.z, fall), heading: from.heading + short * turn, pitch: mix(from.pitch, to.pitch, turn) };
    this.height = pose.z - this.options.ground(pose.x, pose.y);
    this.apply(pose);
    if (t < 1) { this.raf = requestAnimationFrame(this.step); return; }
    this.trip = null;
    if (trip.down) { this.wake(); return; }
    this.dispose();
    trip.done();
  }

  private apply({ x, y, z, heading, pitch }: Pose): void {
    const flat = Math.cos(pitch), rise = Math.sin(pitch), direction = new Cartesian3(Math.sin(heading) * flat, Math.cos(heading) * flat, rise), up = new Cartesian3(-Math.sin(heading) * rise, -Math.cos(heading) * rise, flat);
    this.viewer.camera.setView({
      destination: Matrix4.multiplyByPoint(this.frame, new Cartesian3(x, y, z), new Cartesian3()),
      orientation: { direction: Matrix4.multiplyByPointAsVector(this.frame, direction, new Cartesian3()), up: Matrix4.multiplyByPointAsVector(this.frame, up, new Cartesian3()) },
    });
    this.viewer.scene.requestRender();
  }

  dispose(): void {
    this.ended = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.removers.splice(0).forEach((remove) => remove());
  }
}
