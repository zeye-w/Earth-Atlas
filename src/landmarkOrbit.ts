import { Cartesian3, Cartographic, HeadingPitchRange, BoundingSphere, Matrix4, Transforms, type Viewer } from "cesium";
import { framing, type WorldLandmark } from "./worldLandmarks.ts";

/** One turn takes so many seconds. */
const TURN_S = 56, PITCH = -0.4;
/** The camera stays so far above roofs, metres, and looks so far ahead on its circle for them, radians. */
const CLEAR_M = 30, AHEAD = [-0.05, 0, 0.08, 0.16, 0.26, 0.38, 0.5];
type Surface = (lon: number, lat: number) => { ground: number; roof: number } | null;

/** Nearer than for a first look, with the whole landmark in the picture. */
export const orbitRange = (site: WorldLandmark): number => framing(site, false) * 0.82;

/** East, north and up from the middle of the landmark to the camera that looks at it along `heading`. */
export function orbitOffset(heading: number, range: number, out = new Cartesian3()): Cartesian3 {
  const flat = Math.cos(PITCH) * range;
  return Cartesian3.fromElements(-Math.sin(heading) * flat, -Math.cos(heading) * flat, -Math.sin(PITCH) * range, out);
}

let current: string | null = null, end: (() => void) | null = null;
const listeners = new Set<() => void>();
export const orbiting = (): string | null => current;
export function subscribeOrbit(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(id: string | null): void { if (id !== current) { current = id; listeners.forEach((listener) => listener()); } }

/** Leaves the camera where it is. */
export function stopOrbit(): void { const stop = end; end = null; stop?.(); publish(null); }

/**
 * Flies to a landmark and round it, on and on, until somebody touches the
 * picture, another flight begins or `stopOrbit` is called. Over houses that
 * stand higher than its circle the camera climbs.
 */
export function startOrbit(viewer: Viewer, site: WorldLandmark, heading: number, grade: number, surface: Surface): void {
  stopOrbit();
  const { camera } = viewer, range = orbitRange(site), lon = site.lon * Math.PI / 180, lat = site.lat * Math.PI / 180, base = (ground: number) => ground + site.height * 0.48;
  const panel = viewer.container.closest(".globe-panel") ?? viewer.canvas;
  let frame = 0, last = 0, lift = 0, ground = grade, over = false;
  const offset = new Cartesian3(), middle = new Cartesian3(), eye = new Cartesian3(), place = new Cartographic(), frameAt = new Matrix4(), up = new Cartesian3(), direction = new Cartesian3(), right = new Cartesian3();
  const touch = (event: Event) => { if (event.type !== "keydown" || (event.target as HTMLElement | null)?.tagName === "CANVAS") stopOrbit(); };
  for (const type of ["pointerdown", "wheel", "keydown"]) panel.addEventListener(type, touch, { capture: true, passive: true });
  end = () => {
    over = true; cancelAnimationFrame(frame);
    for (const type of ["pointerdown", "wheel", "keydown"]) panel.removeEventListener(type, touch, { capture: true });
    if (!viewer.isDestroyed() && !last) camera.cancelFlight();
  };
  publish(site.id);
  const at = (angle: number) => { Matrix4.multiplyByPoint(frameAt, orbitOffset(angle, range, offset), eye); return Cartographic.fromCartesian(eye, undefined, place); };
  const turn = (now: number) => {
    if (over) return;
    if (viewer.isDestroyed()) { stopOrbit(); return; }
    const seconds = Math.min(0.5, (now - last) / 1000), soon = 1 - Math.exp(-seconds * 1.1);
    last = now; heading += seconds * 2 * Math.PI / TURN_S;
    // The ground is known better once its tile has come.
    ground += ((surface(lon, lat)?.ground ?? grade) - ground) * soon;
    Cartesian3.fromRadians(lon, lat, base(ground), undefined, middle); Transforms.eastNorthUpToFixedFrame(middle, undefined, frameAt);
    let need = 0;
    for (const ahead of AHEAD) { const { longitude, latitude, height } = at(heading + ahead), below = surface(longitude, latitude); if (below) need = Math.max(need, below.roof + CLEAR_M - height); }
    lift += (need - lift) * soon;
    const { longitude, latitude, height } = at(heading);
    Cartesian3.fromRadians(longitude, latitude, height + lift, undefined, eye);
    Cartesian3.normalize(Cartesian3.subtract(middle, eye, direction), direction);
    Cartesian3.normalize(eye, up); Cartesian3.normalize(Cartesian3.cross(direction, up, right), right); Cartesian3.cross(right, direction, up);
    camera.setView({ destination: eye, orientation: { direction, up } });
    frame = requestAnimationFrame(turn);
  };
  Cartesian3.fromRadians(lon, lat, base(ground), undefined, middle);
  camera.flyToBoundingSphere(new BoundingSphere(middle, 1), {
    offset: new HeadingPitchRange(heading, PITCH, range), duration: 1.8,
    complete: () => { if (!over) { last = performance.now(); frame = requestAnimationFrame(turn); } },
    // Another flight took the camera.
    cancel: () => { if (!over) stopOrbit(); },
  });
}
