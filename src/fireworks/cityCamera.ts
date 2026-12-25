import { Cartesian3, Matrix4, type Viewer } from "cesium";

/** An orbit around a point near the ground: metres east and north of the city's centre, metres away, radians. */
export interface CityOrbit { east: number; north: number; distance: number; heading: number; pitch: number; /** Height of the point looked at, for something low close by; from farther off the usual one. */ focus?: number }

export const CITY_START: Readonly<CityOrbit> = { east: 0, north: 0, distance: 2_300, heading: 0, pitch: 0.25 };
/** The point looked at stands a little above the ground, so towers sit in the middle of the view. */
export const CITY_FOCUS_HEIGHT_M = 90;
const focusOf = ({ focus, distance }: CityOrbit): number => focus === undefined ? CITY_FOCUS_HEIGHT_M : focus + (CITY_FOCUS_HEIGHT_M - focus) * Math.min(1, Math.max(0, (distance - 300) / 900));
const MIN_DISTANCE_M = 110, MAX_DISTANCE_M = 4_200;
/** Among mountains one may look up at them. */
const MIN_PITCH = 0.07, ALPINE_PITCH = -0.22, MAX_PITCH = 1.5;
const ROOF_CLEARANCE_M = 35;
/** How fast the view catches up with the hand: about 90% of the way in a quarter of a second. */
const FOLLOW_PER_S = 9;

/** Keeps an orbit inside the city: the point looked at within `reach` metres of the centre. */
export function limitOrbit(orbit: CityOrbit, reach: number, lowest = MIN_PITCH): CityOrbit {
  const scale = Math.min(1, reach / Math.max(1, Math.hypot(orbit.east, orbit.north)));
  return {
    // What else belongs to the view (the height looked at) goes along.
    ...orbit,
    east: orbit.east * scale, north: orbit.north * scale,
    distance: Math.min(MAX_DISTANCE_M, Math.max(MIN_DISTANCE_M, orbit.distance)),
    pitch: Math.min(MAX_PITCH, Math.max(lowest, orbit.pitch)),
  };
}

/** Moves the point looked at by a drag of (right, down) screen pixels, as if holding the ground. */
export function panOrbit(orbit: CityOrbit, right: number, down: number, metresPerPixel: number): CityOrbit {
  const sin = Math.sin(orbit.heading), cos = Math.cos(orbit.heading);
  // Near the horizon a pixel covers much more ground away from the viewer than across.
  const x = -right * metresPerPixel, y = down * metresPerPixel / Math.max(0.35, Math.sin(orbit.pitch));
  return { ...orbit, east: orbit.east + x * cos + y * sin, north: orbit.north - x * sin + y * cos };
}

/** The same orbit seen from `metres` higher, still looking at the same point. */
export function liftOrbit(orbit: CityOrbit, metres: number): CityOrbit {
  if (metres <= 0) return orbit;
  const flat = Math.cos(orbit.pitch) * orbit.distance, high = Math.sin(orbit.pitch) * orbit.distance + metres;
  return { ...orbit, distance: Math.hypot(flat, high), pitch: Math.min(MAX_PITCH, Math.atan2(high, flat)) };
}

/** One step of `seconds` from `from` towards `to`; the same path at any frame rate. */
export function followOrbit(from: CityOrbit, to: CityOrbit, seconds: number): CityOrbit {
  const part = 1 - Math.exp(-FOLLOW_PER_S * Math.max(0, seconds));
  const mix = (a: number, b: number) => a + (b - a) * part;
  return {
    east: mix(from.east, to.east), north: mix(from.north, to.north), heading: mix(from.heading, to.heading), pitch: mix(from.pitch, to.pitch),
    ...(from.focus === undefined && to.focus === undefined ? {} : { focus: mix(from.focus ?? CITY_FOCUS_HEIGHT_M, to.focus ?? CITY_FOCUS_HEIGHT_M) }),
    // Zooming feels even when each step is a ratio.
    distance: from.distance * Math.pow(to.distance / from.distance, part),
  };
}

export function orbitSettled(a: CityOrbit, b: CityOrbit): boolean {
  return Math.hypot(a.east - b.east, a.north - b.north) < a.distance * 2e-4 && Math.abs(a.heading - b.heading) < 2e-4 &&
    Math.abs(a.pitch - b.pitch) < 2e-4 && Math.abs(a.distance / b.distance - 1) < 3e-4;
}

/** Camera position, view direction and up vector in the site's east-north-up frame; the point looked at stands on ground this high. */
export function orbitPose(orbit: CityOrbit, ground = 0): { position: Cartesian3; direction: Cartesian3; up: Cartesian3 } {
  const { heading, pitch, distance } = orbit;
  const flat = Math.cos(pitch), direction = new Cartesian3(Math.sin(heading) * flat, Math.cos(heading) * flat, -Math.sin(pitch));
  return {
    direction,
    up: new Cartesian3(Math.sin(heading) * Math.sin(pitch), Math.cos(heading) * Math.sin(pitch), flat),
    position: new Cartesian3(orbit.east - direction.x * distance, orbit.north - direction.y * distance, ground + focusOf(orbit) - direction.z * distance),
  };
}

/** Turns by a drag in pixels: what stands in front follows the pointer, as if the city were taken hold of. */
export function turnOrbit(orbit: CityOrbit, dx: number, dy: number): CityOrbit {
  return { ...orbit, heading: orbit.heading + dx * 0.0045, pitch: orbit.pitch + dy * 0.0035 };
}

/** What a look at something tall on the ground may choose from, and where the best picture would be taken. */
export interface LookChoice { spot: { x: number; y: number }; size: { high: number; wide: number; ring: number }; focus: number; heading: number; distances: readonly number[]; pitches: readonly number[]; /** How much turning away from `heading` counts, per radian. */ keep: number }

/**
 * The best place to look at a great tree from: all of it in sight, then the
 * market around it, then no wall across the sides of the picture; and close to
 * the wished heading, low and at the usual distance. `camera` answers for the
 * ground: the camera's place, how much it would be lifted, and roof heights.
 */
export function bestLook({ spot, size, focus, heading, distances, pitches, keep }: LookChoice, camera: { poseOf(orbit: CityOrbit): { position: { x: number; y: number; z: number } }; missing(orbit: CityOrbit): number; roofAt(east: number, north: number): number }): CityOrbit {
  const floor = camera.roofAt(spot.x, spot.y), TURNS = 48;
  /** To the right of the tree, height above the ground, what it counts. */
  const points = [[0, 3, 2], [0, size.high * 0.45, 2], [0, size.high * 0.9, 2], [-size.wide, 5, 1], [size.wide, 5, 1], [-size.ring, 3, 0.8], [size.ring, 3, 0.8], [-38, 8, 0.45], [38, 8, 0.45], [-64, 14, 0.35], [64, 14, 0.35]] as const;
  let best: CityOrbit | null = null, least = Infinity;
  for (const distance of distances) for (const pitch of pitches) for (let i = 0; i < TURNS; i++) {
    const turn = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 2 * Math.PI / TURNS;
    const orbit: CityOrbit = { east: spot.x, north: spot.y, distance, heading: heading + turn, pitch, focus };
    const lift = camera.missing(orbit), { x, y, z: low } = camera.poseOf(orbit).position, z = low + lift, right = [Math.cos(orbit.heading), -Math.sin(orbit.heading)];
    let cost = Math.abs(turn) * keep + (pitch - pitches[0]) * 1.4 + Math.abs(distance - distances[0]) / 160 + lift * 0.03;
    for (const [aside, height, weight] of points) {
      if (cost >= least) break;
      const tx = spot.x + right[0] * aside, ty = spot.y + right[1] * aside, tz = floor + height;
      for (let t = 0.02; t < 0.93; t += 0.05) if (camera.roofAt(x + (tx - x) * t, y + (ty - y) * t) > z + (tz - z) * t + 0.5) { cost += weight; break; }
    }
    if (cost < least) { least = cost; best = orbit; }
  }
  return best!;
}

type Pointer = { x: number; y: number };

/**
 * Camera handling for the 3D city, in place of the globe's (whose drag turns
 * the whole Earth): left drag or one finger turns around the point looked at,
 * right drag or two fingers move it, the wheel or a pinch zooms towards the
 * pointer, a double click goes there. Every move eases out.
 */
export class CityCamera {
  private readonly viewer: Viewer;
  private readonly frame: Matrix4;
  private readonly reach: number;
  private readonly lowest: number;
  private goal: CityOrbit;
  private now: CityOrbit;
  private pointers = new Map<number, Pointer>();
  private button = 0;
  private raf = 0;
  private lift = 0;
  private roofs: ((x: number, y: number) => number) | null = null;
  private ground: { at: (x: number, y: number) => number; gentle: (x: number, y: number) => number } | null = null;
  private shown = 0;
  private last = 0;
  private active = false;
  private removers: Array<() => void> = [];

  constructor(viewer: Viewer, frame: Matrix4, reach: number, start: CityOrbit = CITY_START, alpine = false) {
    this.lowest = alpine ? ALPINE_PITCH : MIN_PITCH;
    this.goal = { ...start };
    this.now = { ...start };
    this.viewer = viewer;
    this.frame = frame;
    this.reach = reach;
    const canvas = viewer.canvas;
    const on = <K extends keyof HTMLElementEventMap>(name: K, listener: (event: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      // Before the globe's own handling, which must not see these: it would save
      // them up and act on them all at once after leaving the city.
      const first = { ...options, capture: true }, only = (event: HTMLElementEventMap[K]) => {
        if (this.active) event.stopImmediatePropagation();
        listener(event);
      };
      canvas.addEventListener(name, only, first);
      this.removers.push(() => canvas.removeEventListener(name, only, first));
    };
    on("pointerdown", (event) => {
      if (!this.active) return;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.button = event.pointerType === "mouse" && (event.button === 2 || event.button === 1 || event.shiftKey || event.ctrlKey || event.metaKey) ? 2 : 0;
      // Keep following a drag that leaves the canvas.
      try { canvas.setPointerCapture(event.pointerId); } catch { /* a synthetic pointer cannot be captured */ }
    });
    on("pointermove", (event) => this.move(event));
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) on(name, (event) => { this.pointers.delete(event.pointerId); });
    on("contextmenu", (event) => { if (this.active) event.preventDefault(); });
    on("wheel", (event) => {
      if (!this.active) return;
      event.preventDefault();
      // Lines or pages to pixels; a trackpad pinch arrives as small ctrl+wheel steps.
      const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1) * (event.ctrlKey ? 5 : 1);
      this.zoom(Math.exp(Math.max(-240, Math.min(240, pixels)) * 0.0016), event.clientX, event.clientY);
    }, { passive: false });
    on("dblclick", (event) => {
      const ground = this.active ? this.groundAt(event.clientX, event.clientY) : null;
      if (ground) this.aim({ ...this.goal, east: ground.x, north: ground.y, distance: Math.min(this.goal.distance, Math.max(700, this.goal.distance * 0.5)) });
    });
  }

  /** Highest roof or ground at a place, above the city's middle. */
  roofAt(east: number, north: number): number { return (this.roofs?.(east, north) ?? 0) + (this.ground?.at(east, north) ?? 0); }

  /** The bare ground at a place. */
  floorAt(east: number, north: number): number { return this.ground?.at(east, north) ?? 0; }

  /** Where the camera would stand for a view, over the roofs. */
  stand(orbit: CityOrbit, lift = this.missing(orbit)): { x: number; y: number; z: number; pitch: number } {
    const seen = this.ground ? orbit : liftOrbit(orbit, lift), { x, y, z } = this.poseOf(seen).position;
    return { x, y, z: this.ground ? z + lift : z, pitch: seen.pitch };
  }
  get standing(): { x: number; y: number; z: number; pitch: number } { return this.stand(this.now, this.lift); }

  /** Goes on from a view that something else has moved to. */
  resume(orbit: CityOrbit): void {
    const view = limitOrbit(orbit, this.reach, this.lowest);
    this.goal = { ...view }; this.now = { ...view };
    this.lift = this.missing(view);
  }

  /** Mountains, once known. */
  setGround(ground: { at: (x: number, y: number) => number; gentle: (x: number, y: number) => number }): void {
    this.ground = ground;
    this.lift = this.missing(this.now);
    this.aim(this.goal);
  }

  /** An orbit's camera over the ground of the point looked at. */
  poseOf(orbit: CityOrbit): ReturnType<typeof orbitPose> { return orbitPose(orbit, this.ground?.gentle(orbit.east, orbit.north)); }

  /** Metres the camera is too low there to clear roofs and slopes. */
  missing(orbit: CityOrbit): number {
    const { x, y, z } = this.poseOf(orbit).position;
    return Math.max(0, (this.roofs?.(x, y) ?? 0) + (this.ground?.gentle(x, y) ?? 0) + ROOF_CLEARANCE_M - z);
  }

  /** Roof heights to stay above, once known. */
  setRoofs(roofs: (x: number, y: number) => number): void {
    this.roofs = roofs;
    this.aim(this.goal);
  }

  /** Where it looks now. */
  get view(): Readonly<CityOrbit> { return this.now; }

  /** Moves to another view, turning the short way round. */
  glide(orbit: CityOrbit): void {
    const turn = 2 * Math.PI;
    this.aim({ ...orbit, heading: orbit.heading + Math.round((this.now.heading - orbit.heading) / turn) * turn });
  }

  /** Takes the camera (after the flight in) or lets it go (flights elsewhere). */
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.pointers.clear();
    if (active) this.aim(this.goal);
    else { cancelAnimationFrame(this.raf); this.raf = 0; }
  }

  private aim(goal: CityOrbit): void {
    this.goal = limitOrbit(goal, this.reach, this.lowest);
    if (!this.raf && this.active) { this.last = 0; this.raf = requestAnimationFrame(this.step); }
  }

  private step = (time: number): void => {
    this.raf = 0;
    if (!this.active || this.viewer.isDestroyed()) return;
    const seconds = this.last ? Math.min(0.1, (time - this.last) / 1000) : 1 / 60;
    this.last = time;
    this.now = followOrbit(this.now, this.goal, seconds);
    let settled = orbitSettled(this.now, this.goal);
    if (settled) this.now = { ...this.goal };
    // Rise over a roof in the way, still looking at the same point.
    const lift = this.missing(this.now);
    this.lift += (lift - this.lift) * (1 - Math.exp(-7 * seconds));
    if (Math.abs(lift - this.lift) < 0.3) this.lift = lift; else settled = false;
    if (this.ground) this.lift = Math.max(this.lift, lift - ROOF_CLEARANCE_M * 0.6);
    // Over a slope it rises as it is: turning down to the point looked at would lose the peaks.
    if (this.ground) this.apply(this.now, this.lift); else this.apply(liftOrbit(this.now, this.lift));
    if (!settled) this.raf = requestAnimationFrame(this.step);
  };

  /** Straight to a view, for a camera steered from outside; the visitor's own handling goes on from there. */
  show(orbit: CityOrbit): void {
    const cut = Math.hypot(orbit.east - this.now.east, orbit.north - this.now.north) + 1_000 * Math.abs(orbit.heading - this.now.heading) > 150;
    this.goal = { ...orbit };
    this.now = { ...orbit };
    if (!this.ground) { this.apply(orbit); return; }
    // Slopes pass under a moving camera: it follows them softly, but never into the ground.
    const time = performance.now(), lift = this.missing(orbit), part = cut || !this.shown ? 1 : 1 - Math.exp(-1.6 * Math.min(0.2, (time - this.shown) / 1000));
    this.shown = time;
    this.lift = Math.max(this.lift + (lift - this.lift) * part, lift - ROOF_CLEARANCE_M * 0.6);
    this.apply(orbit, this.lift);
  }

  private apply(orbit: CityOrbit, raise = 0): void {
    const { position, direction, up } = this.poseOf(orbit);
    position.z += raise;
    this.viewer.camera.setView({
      destination: Matrix4.multiplyByPoint(this.frame, position, new Cartesian3()),
      orientation: { direction: Matrix4.multiplyByPointAsVector(this.frame, direction, new Cartesian3()), up: Matrix4.multiplyByPointAsVector(this.frame, up, new Cartesian3()) },
    });
    this.viewer.scene.requestRender();
  }

  private metresPerPixel(): number {
    const fovy = (this.viewer.camera.frustum as unknown as { fovy?: number }).fovy ?? 0.6;
    return 2 * this.goal.distance * Math.tan(fovy / 2) / Math.max(1, this.viewer.canvas.clientHeight);
  }

  private move(event: PointerEvent): void {
    const before = this.pointers.get(event.pointerId);
    if (!this.active || !before) return;
    const dx = event.clientX - before.x, dy = event.clientY - before.y;
    if (this.pointers.size === 1) {
      this.aim(this.button === 2 ? panOrbit(this.goal, dx, dy, this.metresPerPixel())
        : turnOrbit(this.goal, dx, dy));
    } else if (this.pointers.size === 2) {
      const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)![1];
      const was = Math.hypot(before.x - other.x, before.y - other.y), is = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      // Each finger reports by itself: half of its movement is the pair's.
      this.aim(panOrbit(this.goal, dx / 2, dy / 2, this.metresPerPixel()));
      if (was > 10 && is > 10) this.zoom(was / is, (event.clientX + other.x) / 2, (event.clientY + other.y) / 2);
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  private zoom(factor: number, x: number, y: number): void {
    const distance = limitOrbit({ ...this.goal, distance: this.goal.distance * factor }, this.reach).distance;
    const ground = distance < this.goal.distance ? this.groundAt(x, y) : null;
    // Zooming in draws the point under the pointer closer; a far one (near the horizon) only a little.
    const pull = ground ? (1 - distance / this.goal.distance) * Math.min(1, this.goal.distance / Math.max(1, Math.hypot(ground.x - this.goal.east, ground.y - this.goal.north))) : 0;
    this.aim({ ...this.goal, distance, east: this.goal.east + (ground ? (ground.x - this.goal.east) * pull : 0), north: this.goal.north + (ground ? (ground.y - this.goal.north) * pull : 0) });
  }

  /** Where the ray through a screen point meets the ground (metres east and north), or null for the sky. */
  private groundAt(clientX: number, clientY: number): Pointer | null {
    const canvas = this.viewer.canvas, box = canvas.getBoundingClientRect();
    const fovy = (this.viewer.camera.frustum as unknown as { fovy?: number }).fovy ?? 0.6, tan = Math.tan(fovy / 2);
    const sx = ((clientX - box.left) / box.width * 2 - 1) * tan * box.width / box.height, sy = (1 - (clientY - box.top) / box.height * 2) * tan;
    const { position, direction, up } = this.poseOf(this.now);
    if (this.ground) position.z += this.lift;
    const right = Cartesian3.cross(direction, up, new Cartesian3());
    const ray = new Cartesian3(direction.x + right.x * sx + up.x * sy, direction.y + right.y * sx + up.y * sy, direction.z + right.z * sx + up.z * sy);
    if (this.ground) {
      // Down the ray to the first slope it meets, but no farther than one may go.
      for (let near = 0, far = 40; near < 9_000; near = far, far *= 1.08) {
        if (this.ground.at(position.x + ray.x * far, position.y + ray.y * far) < position.z + ray.z * far) continue;
        for (let i = 0; i < 12; i++) { const half = (near + far) / 2; if (this.ground.at(position.x + ray.x * half, position.y + ray.y * half) < position.z + ray.z * half) near = half; else far = half; }
        return { x: position.x + ray.x * far, y: position.y + ray.y * far };
      }
      return null;
    }
    if (ray.z > -0.02) return null;
    const t = -position.z / ray.z;
    return { x: position.x + ray.x * t, y: position.y + ray.y * t };
  }

  dispose(): void {
    this.setActive(false);
    this.removers.splice(0).forEach((remove) => remove());
  }
}
