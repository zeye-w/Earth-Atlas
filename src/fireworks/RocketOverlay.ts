import {
  BillboardCollection, Cartesian3, Color, HeadingPitchRange, Material, Matrix3, Matrix4,
  Primitive, Transforms, type Billboard, type Viewer,
} from "cesium";
import { getExperience, updateExperience } from "./experience.ts";
import { COUNTDOWN_SECONDS, PRELAUNCH_SECONDS, prelaunch, SHOW_DURATION, showFrame, ventPuff } from "./launchSequence.ts";
import { ROCKET_COUNTDOWN } from "./rocketFlight.ts";
import { launchShot } from "./shots.ts";
import { ARM_HINGE, ARM_SWING, launchComplex, type PadLight } from "./launchComplex.ts";
import { cylinderGeometry, exhaustPrimitive, finGeometry, solidPrimitive, type SolidPart } from "./rocketParts.ts";
import { groundPuff, trailPuff, type Puff } from "./rocketSmoke.ts";
import { exhaustMaterial } from "./visualMaterials.ts";
import { RENDER_PROFILES } from "../performance.ts";
import { EFFECT_BLEND, effectTexture } from "./visualTextures.ts";

interface Site { longitude: number; latitude: number }
// Smoke budget (halved at the eco render profile): the rising column and the
// cloud that billows around the pad while the flame still reaches it.
const TRAIL_COUNT = 140;
const GROUND_COUNT = 96;
const VENT_COUNT = 44;
const SMOKE = [0.94, 0.95, 0.97] as const;
const FIRE = [1, 0.6, 0.28] as const;
// Smoke right at the flame is lit, not burning: a pale warm tint.
const LIT = [1, 0.86, 0.66] as const;

const BOOSTER_EAST = 9;
/** The boosters burn out and fall away this long after liftoff. */
export const SEPARATION_SECONDS = 17.8;
const BOOSTER_FALL_SECONDS = 8;

/** The scenery the launch stands in (cityContext.ts), and cinema mode's cuts. */
export interface LaunchStage {
  lightUp(at: Cartesian3, color: Cartesian3): void;
  /** 0 by day, 1 by night. */
  night(): number;
  /** The show moves the camera (true) or leaves it to the visitor. */
  guide(on: boolean): void;
  /** Cinema mode: called just before the picture changes. */
  cut: (() => void) | null;
}

/** Locally generated geometry and bounded particles; no model downloads. */
export class RocketOverlay {
  private viewer: Viewer;
  private onComplete: () => void;
  // Four draw calls: the moving vehicle, the launch complex, the swing arms and the exhaust plume.
  private body: Primitive | null = null;
  private pad: Primitive | null = null;
  private arms: Primitive | null = null;
  private armsMatrix = new Matrix4();
  private armPose = new Matrix4();
  private vent: Billboard[] = [];
  private padLights: { billboard: Billboard; light: PadLight }[] = [];
  private flameMatrix = new Matrix4();
  private originInverse = new Matrix4();
  private bodyMatrix = new Matrix4();
  private flameOffset = new Cartesian3(0, 0, -22);
  private particles: BillboardCollection | null = null;
  private trail: Billboard[] = [];
  private ground: Billboard[] = [];
  private padGlow: Billboard | null = null;
  private flameGlow: Billboard | null = null;
  private coreGlow: Billboard | null = null;
  private color = new Color();
  private local = new Cartesian3();
  private exhaustMaterial: Material | null = null;
  private plumeScale = new Cartesian3(1, 1, 1);
  private frameId = 0;
  private elapsed = 0;
  private previousTime = 0;
  private lastStatus = -1;
  private following = false;
  private disposed = false;
  private origin = new Matrix4();
  private transform = new Matrix4();
  private position = new Cartesian3();
  private rotation = new Matrix3();
  private flame: Primitive | null = null;
  private boosters: Array<{ east: number; solid: Primitive; flame: Primitive | null }> = [];
  private partMatrix = new Matrix4();
  private night = 0;
  private shot = -1;
  private readonly stage: LaunchStage;

  constructor(viewer: Viewer, onComplete: () => void, stage: LaunchStage) {
    this.stage = stage;
    this.viewer = viewer;
    this.onComplete = onComplete;
  }

  /**
   * Build the launch complex and the rocket standing on it, without moving
   * the camera: called as the camera sets off, so the rocket is already there
   * when it arrives. begin() then runs the countdown and flight.
   */
  prepare(site: Site) {
    if (this.disposed || this.viewer.isDestroyed() || this.body) return;
    this.origin = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
    const complex = launchComplex();
    const vehicle: SolidPart[] = [];
    const cylinder = (list: SolidPart[], offset: Cartesian3, length: number, topRadius: number, bottomRadius: number, color: string | Color) =>
      list.push({ geometry: cylinderGeometry(length, topRadius, bottomRadius), offset, color: typeof color === "string" ? Color.fromCssColorString(color) : color });
    // Core stage, dark interstage, upper stage and a rounded fairing.
    cylinder(vehicle, new Cartesian3(0, 0, 35), 46, 6, 6, "#eceff3");
    for (const [up, tall, color] of [[13.5, 3, "#23282f"], [30, 0.7, "#b9c0c8"], [46, 0.7, "#b9c0c8"], [50.5, 1.4, "#c8553d"], [61, 6, "#23282f"], [66, 0.8, "#aab2bb"]] as const) cylinder(vehicle, new Cartesian3(0, 0, up), tall, 6.08, 6.08, color);
    cylinder(vehicle, new Cartesian3(0, 0, 72), 16, 6, 6, "#f3f5f8");
    let up = 80, wide = 6;
    for (const [tall, next] of [[2, 6.3], [9, 6.3], [3.6, 5.7], [3.2, 4.6], [2.6, 3.1], [1.6, 1.6], [0.8, 0.2]]) {
      cylinder(vehicle, new Cartesian3(0, 0, up + tall / 2), tall, next, wide, "#f8f9fb");
      up += tall; wide = next;
    }
    // Engines: a skirt and four bells.
    cylinder(vehicle, new Cartesian3(0, 0, 10), 5, 6, 5.2, "#2b3138");
    for (const [x, y] of [[2.4, 2.4], [-2.4, 2.4], [2.4, -2.4], [-2.4, -2.4]]) cylinder(vehicle, new Cartesian3(x, y, 5.8), 4.4, 0.9, 1.9, "#4a4036");
    for (let fin = 0; fin < 4; fin++) vehicle.push({ geometry: finGeometry(Math.PI / 4 + fin * Math.PI / 2), offset: Cartesian3.ZERO, color: Color.fromCssColorString("#39424d") });
    const booster = (east: number) => {
      const parts: SolidPart[] = [];
      cylinder(parts, new Cartesian3(east, 0, 28.5), 41, 3, 3, "#f1f3f6");
      for (const [z, tall, color] of [[10, 4, "#23282f"], [24, 0.6, "#b9c0c8"], [38, 0.6, "#b9c0c8"], [47, 1.2, "#c8553d"]] as const) cylinder(parts, new Cartesian3(east, 0, z), tall, 3.06, 3.06, color);
      cylinder(parts, new Cartesian3(east, 0, 51.2), 4.4, 1.9, 3, "#f8f9fb");
      cylinder(parts, new Cartesian3(east, 0, 54.6), 2.4, 0.3, 1.9, "#f8f9fb");
      cylinder(parts, new Cartesian3(east, 0, 6), 4, 1, 2.1, "#4a4036");
      return parts;
    };
    const primitives = this.viewer.scene.primitives;
    this.pad = primitives.add(solidPrimitive(complex.pad, this.origin));
    this.arms = primitives.add(solidPrimitive(complex.arms, this.origin));
    this.body = primitives.add(solidPrimitive(vehicle, this.origin));
    this.boosters = [-BOOSTER_EAST, BOOSTER_EAST].map((east) => ({ east, solid: primitives.add(solidPrimitive(booster(east), this.origin)) as Primitive, flame: null as Primitive | null }));
    Matrix4.inverseTransformation(this.origin, this.originInverse);
    this.exhaustMaterial = exhaustMaterial();
    Matrix4.multiplyByTranslation(this.origin, this.flameOffset, this.flameMatrix);
    this.flame = primitives.add(exhaustPrimitive(this.exhaustMaterial, Matrix4.clone(this.flameMatrix)));
    this.flame!.show = false;
    for (const side of this.boosters) {
      side.flame = primitives.add(exhaustPrimitive(this.exhaustMaterial, Matrix4.clone(this.flameMatrix), 34, 1.9)) as Primitive;
      side.flame.show = false;
    }
    const particles = this.particles = this.viewer.scene.primitives.add(new BillboardCollection({ blendOption: EFFECT_BLEND }));
    // Sized in metres so near smoke is large and distant smoke small. Draw
    // order is index order: lights, pad light, smoke, then the flame glows on top.
    const billboard = (id: string, kind: "smoke" | "halo") => {
      const b = particles.add({ show: false, position: Cartesian3.ZERO, sizeInMeters: true });
      b.setImage(id, effectTexture(kind));
      return b;
    };
    const eco = this.viewer.targetFrameRate <= RENDER_PROFILES.eco.targetFrameRate;
    this.padLights = complex.lights.map(light => ({ billboard: billboard("rocket-engine-halo", "halo"), light }));
    this.padGlow = billboard("rocket-engine-halo", "halo");
    this.vent = Array.from({ length: eco ? VENT_COUNT / 2 : VENT_COUNT }, () => billboard("rocket-soft-smoke", "smoke"));
    this.ground = Array.from({ length: eco ? GROUND_COUNT / 2 : GROUND_COUNT }, () => billboard("rocket-soft-smoke", "smoke"));
    this.trail = Array.from({ length: eco ? TRAIL_COUNT / 2 : TRAIL_COUNT }, () => billboard("rocket-soft-smoke", "smoke"));
    this.flameGlow = billboard("rocket-engine-halo", "halo");
    this.coreGlow = billboard("rocket-engine-halo", "halo");
    this.elapsed = 0;
    this.draw();
  }

  /** Start the countdown (T−10) and the flight; builds the scene first if prepare() was not called. */
  start(site: Site) {
    if (this.disposed || this.viewer.isDestroyed()) return;
    this.prepare(site);
    // The panel says "heading to the pad" until here, then counts down.
    updateExperience({ phase: "countdown", altitude: 0, speed: 0, countdown: COUNTDOWN_SECONDS });
    document.addEventListener("visibilitychange", this.onVisibility);
    this.frameId = requestAnimationFrame(this.frame);
  }

  private frame = (timestamp: number) => {
    this.frameId = 0;
    if (this.disposed || this.viewer.isDestroyed()) return;
    if (this.previousTime && timestamp - this.previousTime < 30) { this.schedule(); return; }
    // The trajectory is analytic: no integration step to cap. Keep countdown
    // and duration in real seconds even on slow GPUs; hidden tabs reset below.
    // Only the first second waits for slow first pictures, or the count would begin at 8.
    if (this.previousTime) this.elapsed += Math.min(this.elapsed < 1 ? 0.15 : Infinity, Math.max(0, (timestamp - this.previousTime) / 1000));
    this.previousTime = timestamp;
    const state = this.draw();
    if (this.stage.cut) this.film(state);
    else if (getExperience().follow) {
      this.stage.guide(true);
      const target = Matrix4.multiplyByPoint(this.transform, new Cartesian3(0, 0, 44), this.position);
      // Before liftoff the camera circles slowly in; it ends on the flight camera.
      const pre = prelaunch(this.elapsed);
      const offset = this.elapsed < COUNTDOWN_SECONDS ? new HeadingPitchRange(pre.heading, pre.pitch, pre.range)
        : new HeadingPitchRange(0, -0.025, 650 + Math.min(1500, state.altitude * 0.035));
      this.viewer.camera.lookAt(target, offset);
      this.following = true;
    } else if (this.following) this.releaseCamera();
    // Announce phases separately in the panel; numeric telemetry updates at 5 Hz.
    if (this.elapsed - this.lastStatus >= 0.2 || state.phase === "complete") {
      this.lastStatus = this.elapsed;
      updateExperience({ phase: state.phase, countdown: state.countdown, altitude: state.altitude, speed: state.speed });
    }
    if (this.elapsed >= SHOW_DURATION) this.onComplete();
    else this.schedule();
  };

  /** Cinema mode's camera (shots.ts). */
  private film(state: ReturnType<typeof showFrame>) {
    const { id, eye, target } = launchShot(this.elapsed, state.east, state.altitude, state.tilt);
    if (id !== this.shot) { if (this.shot >= 0) this.stage.cut!(); this.shot = id; }
    this.stage.guide(true);
    const world = (point: readonly number[]) => Matrix4.multiplyByPoint(this.origin, new Cartesian3(...point), new Cartesian3());
    const from = world(eye), direction = Cartesian3.normalize(Cartesian3.subtract(world(target), from, new Cartesian3()), new Cartesian3());
    const vertical = Matrix4.multiplyByPointAsVector(this.origin, Cartesian3.UNIT_Z, new Cartesian3());
    const right = Cartesian3.normalize(Cartesian3.cross(direction, vertical, new Cartesian3()), new Cartesian3());
    this.viewer.camera.setView({ destination: from, orientation: { direction, up: Cartesian3.cross(right, direction, new Cartesian3()) } });
  }

  /** Pose everything for the current show time. */
  private draw() {
    const state = showFrame(this.elapsed);
    const flightTime = this.elapsed - PRELAUNCH_SECONDS;
    Matrix3.fromRotationY(state.tilt, this.rotation);
    Cartesian3.fromElements(state.east, 0, state.altitude, this.position);
    Matrix4.fromRotationTranslation(this.rotation, this.position, this.transform);
    Matrix4.multiplyTransformation(this.origin, this.transform, this.transform);
    // The vehicle is baked at the pad: move it by pose × inverse(pad frame).
    if (this.body) this.body.modelMatrix = Matrix4.multiplyTransformation(this.transform, this.originInverse, this.bodyMatrix);
    this.night = this.stage.night();
    this.poseBoosters(flightTime - ROCKET_COUNTDOWN, state.altitude, state.thrust);
    if (this.arms) {
      // Swing about the hinge on the tower face: T(hinge) · Rz · T(−hinge), in the pad frame.
      const angle = ARM_SWING * prelaunch(this.elapsed).arms;
      Matrix4.fromRotationTranslation(Matrix3.fromRotationZ(angle, this.rotation), Cartesian3.ZERO, this.armPose);
      Matrix4.multiplyByTranslation(this.armPose, Cartesian3.negate(ARM_HINGE, this.local), this.armPose);
      Matrix4.multiply(Matrix4.fromTranslation(ARM_HINGE, this.armsMatrix), this.armPose, this.armPose);
      Matrix4.multiplyTransformation(this.origin, this.armPose, this.armsMatrix);
      this.arms.modelMatrix = Matrix4.multiplyTransformation(this.armsMatrix, this.originInverse, this.armsMatrix);
    }
    if (this.flame) {
      // Held down at ignition the flame is short and spreads into the trench.
      // In thin air it grows longer and spreads.
      const thin = Math.min(1, state.altitude / 30_000);
      this.plumeScale.x = this.plumeScale.y = 1 + 1.6 * thin;
      this.plumeScale.z = Math.min(1, (state.altitude + 10) / 58) * (1.15 + 0.9 * thin) * (0.94 + Math.sin(this.elapsed * 31) * 0.06);
      this.flameOffset.z = 4 - 26 * this.plumeScale.z;
      Matrix4.multiplyByTranslation(this.transform, this.flameOffset, this.flameMatrix);
      Matrix4.multiplyByScale(this.flameMatrix, this.plumeScale, this.flameMatrix);
      this.flame.modelMatrix = this.flameMatrix;
      this.flame.show = state.thrust;
    }
    if (this.exhaustMaterial) this.exhaustMaterial.uniforms.time = this.elapsed;
    this.drawLights(state.altitude);
    this.drawGlows(state.thrust, state.altitude);
    this.lightGround(state.thrust, state.east, state.altitude);
    for (let i = 0; i < this.vent.length; i++) this.drawPuff(this.vent[i], ventPuff(i, this.vent.length, this.elapsed), 0);
    for (let i = 0; i < this.trail.length; i++) this.drawPuff(this.trail[i], trailPuff(i, this.trail.length, flightTime), 1, 1 - Math.min(0.85, Math.max(0, state.altitude - 9_000) / 16_000));
    // The flame lights the ground cloud only while it still reaches the pad.
    const padLight = state.thrust ? Math.max(0, 1 - state.altitude / 140) : 0;
    for (let i = 0; i < this.ground.length; i++) this.drawPuff(this.ground[i], groundPuff(i, this.ground.length, flightTime), padLight);
    this.viewer.scene.requestRender();
    return state;
  }

  /** Floodlights on the tower and blinking red obstruction lights. */
  private drawLights(altitude: number) {
    const blink = Math.sin(this.elapsed * Math.PI) > 0 ? 1 : 0.25;
    for (const { billboard, light } of this.padLights) {
      billboard.show = true;
      billboard.position = Matrix4.multiplyByPoint(this.origin, Cartesian3.fromElements(light.east, light.north, light.up, this.local), this.position);
      billboard.width = billboard.height = light.size;
      // Floodlights dim once the rocket has cleared the tower.
      billboard.color = light.color === "red" ? this.rgba([1, 0.2, 0.15], 0, 0.9 * blink) : this.rgba([1, 0.95, 0.82], 0, 0.75 * Math.max(0.3, 1 - altitude / 400));
    }
  }

  private rgba(rgb: readonly number[], warmth: number, alpha: number) {
    const c = this.color;
    c.red = rgb[0] + (LIT[0] - rgb[0]) * warmth; c.green = rgb[1] + (LIT[1] - rgb[1]) * warmth;
    c.blue = rgb[2] + (LIT[2] - rgb[2]) * warmth; c.alpha = alpha;
    return c;
  }

  /** Puffs are in pad east-north-up metres; hot ones glow orange near the flame. */
  private drawPuff(billboard: Billboard, puff: Puff | null, light: number, density = 1) {
    billboard.show = puff !== null && puff.alpha > 0.005;
    if (!puff || !billboard.show) return;
    Cartesian3.fromElements(puff.east, puff.north, puff.up, this.local);
    billboard.position = Matrix4.multiplyByPoint(this.origin, this.local, this.position);
    billboard.width = billboard.height = puff.size;
    billboard.rotation = puff.rotation;
    // By night smoke shows only where the flame lights it.
    // Each puff is a little brighter towards the top of the cloud.
    const dim = (1 - 0.80 * this.night) * (0.80 + 0.24 * Math.min(1, puff.up / 90) + 0.06 * Math.sin(puff.rotation * 3)), lit = Math.min(1, puff.heat * light) * (0.55 + 0.45 * this.night);
    billboard.color = this.rgba([SMOKE[0] * dim, SMOKE[1] * dim, SMOKE[2] * dim], lit, puff.alpha * density);
  }

  private drawGlows(thrust: boolean, altitude: number) {
    const flicker = 0.9 + 0.1 * Math.sin(this.elapsed * 47) * Math.sin(this.elapsed * 13);
    const glow = (billboard: Billboard | null, local: Cartesian3, frame: Matrix4, size: number, rgb: readonly number[], alpha: number) => {
      if (!billboard) return;
      billboard.show = thrust && alpha > 0.01;
      if (!billboard.show) return;
      billboard.position = Matrix4.multiplyByPoint(frame, local, this.position);
      billboard.width = billboard.height = size;
      billboard.color = this.rgba(rgb, 0, alpha);
    };
    // Light on the pad and the smoke around it, fading as the rocket climbs.
    // Raised so the ground does not slice the glow into a hard edge.
    glow(this.padGlow, Cartesian3.fromElements(0, 0, 70, this.local), this.origin, 240, FIRE, (0.10 + 0.28 * this.night) * Math.max(0, 1 - altitude / 160) * flicker);
    glow(this.flameGlow, Cartesian3.fromElements(0, 0, -10, this.local), this.transform, (60 + 30 * this.night) * flicker, FIRE, 0.45 + 0.35 * this.night);
    glow(this.coreGlow, Cartesian3.fromElements(0, 0, 0, this.local), this.transform, 26 * flicker, [0.95, 0.97, 1], 1);
  }

  /** The boosters burn with the core, then fall behind, turning over. */
  private poseBoosters(flight: number, altitude: number, thrust: boolean) {
    const since = flight - SEPARATION_SECONDS;
    for (const { east, solid, flame } of this.boosters) {
      const side = Math.sign(east), gone = Math.max(0, since);
      solid.show = since < BOOSTER_FALL_SECONDS;
      if (!solid.show) { if (flame) flame.show = false; continue; }
      Matrix4.multiplyByTranslation(this.transform, Cartesian3.fromElements(side * (5 * gone + 3 * gone * gone), 0, -(6 * gone + 13 * gone * gone), this.local), this.partMatrix);
      if (gone) Matrix4.multiplyByMatrix3(this.partMatrix, Matrix3.fromRotationY(side * 0.22 * gone, this.rotation), this.partMatrix);
      if (flame) {
        flame.show = thrust && since < 0;
        if (flame.show) {
          const length = Math.min(1, (altitude + 6) / 40) * (0.95 + 0.05 * Math.sin(this.elapsed * 37 + east));
          Matrix4.multiplyByTranslation(this.partMatrix, Cartesian3.fromElements(east, 0, 4 - 17 * length, this.local), this.flameMatrix);
          this.plumeScale.z = length; this.plumeScale.x = this.plumeScale.y = 1;
          flame.modelMatrix = Matrix4.multiplyByScale(this.flameMatrix, this.plumeScale, new Matrix4());
        }
      }
      solid.modelMatrix = Matrix4.multiplyTransformation(this.partMatrix, this.originInverse, new Matrix4());
    }
  }

  /** The flame lights the country around, most of all by night. */
  private lightGround(thrust: boolean, east: number, altitude: number) {
    const power = thrust ? (0.28 + 2.4 * this.night) * (0.92 + 0.08 * Math.sin(this.elapsed * 43)) : 0;
    this.stage.lightUp(Cartesian3.fromElements(east, 0, altitude + 14, this.local), Cartesian3.fromElements(power, 0.66 * power, 0.36 * power, this.position));
  }

  private schedule() {
    if (!document.hidden && !this.disposed && !this.frameId) this.frameId = requestAnimationFrame(this.frame);
  }
  private onVisibility = () => {
    if (document.hidden) { cancelAnimationFrame(this.frameId); this.frameId = 0; }
    else { this.previousTime = 0; this.schedule(); }
  };
  private releaseCamera() {
    this.stage.guide(false);
    if (!this.viewer.isDestroyed()) this.viewer.camera.lookAtTransform(Matrix4.IDENTITY);
    this.following = false;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.releaseCamera();
    if (!this.viewer.isDestroyed()) {
      for (const primitive of [this.body, this.pad, this.arms, this.flame, ...this.boosters.flatMap(({ solid, flame }) => [solid, flame])]) if (primitive) this.viewer.scene.primitives.remove(primitive);
      if (this.particles) this.viewer.scene.primitives.remove(this.particles);
      this.viewer.scene.requestRender();
    }
    this.body = null;
    this.pad = null;
    this.arms = null;
    this.particles = null;
    this.flame = null;
    this.boosters = [];
    this.trail = [];
    this.ground = [];
    this.vent = [];
    this.padLights = [];
    this.padGlow = this.flameGlow = this.coreGlow = null;
    this.exhaustMaterial = null;
    if (getExperience().phase !== "complete") updateExperience({ phase: "idle" });
  }
}
