import type { CityOrbit } from "./cityCamera.ts";
import type { CityStage } from "./cityStages.ts";
import { hash } from "./rocketSmoke.ts";

/**
 * The camera positions of cinema mode (cinema.ts). Pure: the same moment gives
 * the same picture. Metres east, north and up of the launch pad.
 */
type Point = [number, number, number];
export interface PadShot { id: number; eye: Point; target: Point }

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** Show times (launchSequence.ts) at which the picture cuts. The one at 33 s falls inside the clouds. */
export const LAUNCH_CUTS = [0, 3.4, 6.4, 9.9, 14, 19, 25.5, 33, 43] as const;

/** `east` and `altitude`: the foot of the rocket; it is about 100 m tall. */
export function launchShot(time: number, east: number, altitude: number, tilt: number): PadShot {
  let id = 0;
  while (id + 1 < LAUNCH_CUTS.length && time >= LAUNCH_CUTS[id + 1]) id++;
  const start = LAUNCH_CUTS[id], length = (LAUNCH_CUTS[id + 1] ?? start + 9) - start, t = (time - start) / length;
  const at = (x: number, y: number, z: number): Point => [east + x, y, altitude + z];
  // Everything near the pad trembles while the engines are close.
  const shake = 0.5 * ease((time - 8.4) / 0.6) * Math.exp(-altitude / 260);
  const tremble = (point: Point, size = shake): Point => [point[0] + size * Math.sin(time * 71), point[1], point[2] + size * Math.sin(time * 83 + 1)];
  let eye: Point, target: Point;
  switch (id) {
    // From the air, coming round.
    case 0: { const a = mix(-0.95, -0.55, ease(t)), r = mix(760, 600, t); eye = [r * Math.sin(a), -r * Math.cos(a), mix(215, 150, t)]; target = [0, 0, 48]; break; }
    // The arms swing back.
    case 1: eye = [mix(62, 48, t), mix(-104, -92, t), mix(88, 94, t)]; target = [-9, 0, 72]; break;
    // At the foot of the rocket, for the ignition.
    case 2: eye = tremble([mix(66, 52, t), mix(-128, -118, t), mix(7, 11, t)]); target = tremble([-3, 0, mix(40, 30, ease(t))]); break;
    // Low and wide: it rises out of its cloud.
    case 3: eye = tremble([-205, -330, 14], shake * 0.6); target = at(0, 0, 44); break;
    // Up from beside the tower.
    case 4: eye = tremble([mix(-120, -135, t), -150, 128]); target = at(0, 0, 35); break;
    // Alongside, with the ground falling away.
    case 5: { const a = mix(0.5, 0.95, t); eye = at(260 * Math.sin(a), -260 * Math.cos(a), mix(120, 175, t)); target = at(0, 0, 28); break; }
    // From the side of the rocket, looking down along it: the boosters fall away.
    case 6: {
      const sin = Math.sin(tilt), cos = Math.cos(tilt), body = (x: number, y: number, z: number): Point => at(x * cos + z * sin, y, z * cos - x * sin);
      eye = body(7, -24, 96); target = body(0, 6, -30); break;
    }
    // Above the clouds.
    case 7: { const a = mix(-0.45, 0.1, t), r = mix(420, 760, t); eye = at(r * Math.sin(a), -r * Math.cos(a), mix(150, 60, t)); target = at(0, 0, 42); break; }
    // The last long look.
    default: { const a = mix(0.35, 0.75, t), r = mix(900, 2_600, ease(t)); eye = at(r * Math.sin(a), -r * Math.cos(a), mix(260, 640, t)); target = at(0, 0, 40); }
  }
  return { id, eye, target };
}

export interface CityShot { id: number; orbit: CityOrbit; light?: "day" | "dusk" | "night" }

export const FIREWORK_CUTS = [0, 3.4, 6.7] as const;
/** Around a city's stage; `round` varies the angles from show to show. */
export function fireworkShot(stage: CityStage, time: number, round: number): CityShot {
  const id = time < FIREWORK_CUTS[1] ? 0 : time < FIREWORK_CUTS[2] ? 1 : 2, t = time - FIREWORK_CUTS[id], { view } = stage;
  const side = round % 2 ? -1 : 1, vary = hash(round, 41) * 0.25;
  const look = { east: mix(view.east, stage.east, 0.6), north: mix(view.north, stage.north, 0.6) };
  if (id === 0) return { id, orbit: { ...view, distance: view.distance * (1.04 - 0.03 * t), heading: view.heading + side * (0.10 * round % 0.4 + 0.012 * t) } };
  if (id === 1) return { id, orbit: { ...look, distance: view.distance * (0.86 - 0.012 * t), heading: view.heading + side * (0.75 + vary + 0.03 * t), pitch: 0.12 } };
  return { id, orbit: { ...look, distance: view.distance * (1.12 + 0.02 * t), heading: view.heading - side * (0.55 + vary - 0.02 * t), pitch: 0.36 } };
}

export const TOUR_SHOT_SECONDS = 8;
export const TOUR_SECONDS = TOUR_SHOT_SECONDS * 5;
/** A city by day, at dusk, then with its lights on. */
export function tourShot(stage: CityStage, time: number): CityShot {
  const id = Math.min(4, Math.floor(time / TOUR_SHOT_SECONDS)), t = time - id * TOUR_SHOT_SECONDS, { view } = stage;
  const around = (distance: number, turn: number, pitch: number, light: "day" | "dusk" | "night", slide = 0): CityShot => {
    const heading = view.heading + turn;
    // Among mountains the camera stays low, or their peaks leave the picture.
    if (view.pitch < 0) pitch = pitch * 0.45 - 0.06;
    return { id, light, orbit: { east: view.east + Math.sin(heading) * slide, north: view.north + Math.cos(heading) * slide, distance, heading, pitch } };
  };
  switch (id) {
    case 0: return around(2_900 - 45 * t, -0.5 + 0.02 * t, 0.26, "day");
    case 1: return around(1_050, 0.55 + 0.012 * t, 0.24, "day", -420 + 60 * t);
    case 2: return around(2_000 + 30 * t, 1.6 + 0.03 * t, 0.62, "dusk");
    case 3: return around(2_500 - 40 * t, 0.1 - 0.02 * t, 0.12, "dusk");
    default: return around(1_250, -0.8 + 0.035 * t, 0.30, "night");
  }
}
