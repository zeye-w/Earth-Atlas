import { Cartesian3, Matrix4, type Viewer } from "cesium";

/** An orbit around a point near the ground: metres east and north of the city's centre, metres away, radians. */
export interface CityOrbit { east: number; north: number; distance: number; heading: number; pitch: number }

export const CITY_START: Readonly<CityOrbit> = { east: 0, north: 0, distance: 2_300, heading: 0, pitch: 0.25 };
/** The point looked at stands a little above the ground, so towers sit in the middle of the view. */
export const CITY_FOCUS_HEIGHT_M = 90;
const MIN_DISTANCE_M = 220, MAX_DISTANCE_M = 4_200;
const MIN_PITCH = 0.07, MAX_PITCH = 1.5;
const ROOF_CLEARANCE_M = 35;
/** How fast the view catches up with the hand: about 90% of the way in a quarter of a second. */
const FOLLOW_PER_S = 9;

/** Keeps an orbit inside the city: the point looked at within `reach` metres of the centre. */
export function limitOrbit(orbit: CityOrbit, reach: number): CityOrbit {
  const scale = Math.min(1, reach / Math.max(1, Math.hypot(orbit.east, orbit.north)));
  return {
    east: orbit.east * scale, north: orbit.north * scale, heading: orbit.heading,
    distance: Math.min(MAX_DISTANCE_M, Math.max(MIN_DISTANCE_M, orbit.distance)),
    pitch: Math.min(MAX_PITCH, Math.max(MIN_PITCH, orbit.pitch)),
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
    // Zooming feels even when each step is a ratio.
    distance: from.distance * Math.pow(to.distance / from.distance, part),
  };
}

export function orbitSettled(a: CityOrbit, b: CityOrbit): boolean {
  return Math.hypot(a.east - b.east, a.north - b.north) < a.distance * 2e-4 && Math.abs(a.heading - b.heading) < 2e-4 &&
    Math.abs(a.pitch - b.pitch) < 2e-4 && Math.abs(a.distance / b.distance - 1) < 3e-4;
}

/** Camera position, view direction and up vector in the site's east-north-up frame. */
export function orbitPose(orbit: CityOrbit): { position: Cartesian3; direction: Cartesian3; up: Cartesian3 } {
  const { heading, pitch, distance } = orbit;
  const flat = Math.cos(pitch), direction = new Cartesian3(Math.sin(heading) * flat, Math.cos(heading) * flat, -Math.sin(pitch));
  return {
    direction,
    up: new Cartesian3(Math.sin(heading) * Math.sin(pitch), Math.cos(heading) * Math.sin(pitch), flat),
    position: new Cartesian3(orbit.east - direction.x * distance, orbit.north - direction.y * distance, CITY_FOCUS_HEIGHT_M - direction.z * distance),
  };
}

/** Turns by a drag in pixels: what stands in front follows the pointer, as if the city were taken hold of. */
export function turnOrbit(orbit: CityOrbit, dx: number, dy: number): CityOrbit {
  return { ...orbit, heading: orbit.heading + dx * 0.0045, pitch: orbit.pitch + dy * 0.0035 };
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
  private goal: CityOrbit;
  private now: CityOrbit;
  private pointers = new Map<number, Pointer>();
  private button = 0;
  private raf = 0;
  private lift = 0;
  private roofs: ((x: number, y: number) => number) | null = null;
  private last = 0;
  private active = false;
  private removers: Array<() => void> = [];

  constructor(viewer: Viewer, frame: Matrix4, reach: number, start: CityOrbit = CITY_START) {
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

  roofAt(east: number, north: number): number { return this.roofs?.(east, north) ?? 0; }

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
    this.goal = limitOrbit(goal, this.reach);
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
    const free = orbitPose(this.now).position;
    const lift = Math.max(0, (this.roofs?.(free.x, free.y) ?? 0) + ROOF_CLEARANCE_M - free.z);
    this.lift += (lift - this.lift) * (1 - Math.exp(-7 * seconds));
    if (Math.abs(lift - this.lift) < 0.3) this.lift = lift; else settled = false;
    this.apply(liftOrbit(this.now, this.lift));
    if (!settled) this.raf = requestAnimationFrame(this.step);
  };

  /** Straight to a view, for a camera steered from outside; the visitor's own handling goes on from there. */
  show(orbit: CityOrbit): void {
    this.goal = { ...orbit };
    this.now = { ...orbit };
    this.apply(orbit);
  }

  private apply(orbit: CityOrbit): void {
    const { position, direction, up } = orbitPose(orbit);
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
    const { position, direction, up } = orbitPose(this.now);
    const right = Cartesian3.cross(direction, up, new Cartesian3());
    const ray = new Cartesian3(direction.x + right.x * sx + up.x * sy, direction.y + right.y * sx + up.y * sy, direction.z + right.z * sx + up.z * sy);
    if (ray.z > -0.02) return null;
    const t = -position.z / ray.z;
    return { x: position.x + ray.x * t, y: position.y + ray.y * t };
  }

  dispose(): void {
    this.setActive(false);
    this.removers.splice(0).forEach((remove) => remove());
  }
}
