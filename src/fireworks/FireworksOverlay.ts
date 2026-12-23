import {
  BillboardCollection, BoundingSphere, Cartesian3, Color, HeadingPitchRange, Matrix4,
  PointPrimitiveCollection, PolylineCollection, Transforms, type Billboard, type PointPrimitive, type Polyline, type Viewer,
} from "cesium";
import { createFireworkShow, particleAt, type FireworkShow, type FireworkStyle } from "./physics.ts";
import { CityContext, getCityStatus, isCityViewing, retainCity, subscribeCityStatus, type CitySite, type LaunchPlace } from "./cityContext.ts";
import { MOUNTAINS } from "./mountains.ts";
import { CITY_START, orbitPose, type CityOrbit } from "./cityCamera.ts";
import { CITY_STAGES, onStage, type CityStage } from "./cityStages.ts";
import { LAUNCH_SITES } from "../launchSites.ts";
import { RocketOverlay } from "./RocketOverlay.ts";
import type { ExperienceMode } from "./experience.ts";
import { EFFECT_BLEND, effectTexture } from "./visualTextures.ts";
import { fadeSparks, RibbonCollection, sparkMaterials } from "./visualMaterials.ts";
import { sparkWake } from "./showVisuals.ts";

/** A launch pad this near a listed site is seen in that site's surroundings (degrees, about 25 km). */
const SAME_SITE_DEGREES = 0.23;
export function launchPlace(site: { longitude: number; latitude: number }): LaunchPlace {
  const away = (other: { longitude: number; latitude: number }) => Math.hypot(other.latitude - site.latitude, (other.longitude - site.longitude) * Math.cos(site.latitude * Math.PI / 180));
  const near = LAUNCH_SITES.reduce((best, other) => away(other) < away(best) ? other : best);
  return away(near) < SAME_SITE_DEGREES ? { launch: true, id: near.id, longitude: near.longitude, latitude: near.latitude } : { launch: true, id: null, longitude: site.longitude, latitude: site.latitude };
}

/** Played by cinema mode: no flight there, the camera is steered from outside; `cut` is called before a rocket's picture changes. */
export interface Film { cut: (() => void) | null }

/** `city` names a modelled city (src/cityViews.ts): the only places for fireworks. Rockets have a launch site instead. */
export interface FireworkSite { longitude: number; latitude: number; label: string; city?: string }

const ROCKET_SPARKS = 4;
const ASCENT_SECONDS = 0.78;
const FLASH_SECONDS = 0.4;
/** A slow connection must not hold the show back longer than this once the camera has arrived. */
const CITY_WAIT_MS = 15_000;
/** How fast a burst's light on the city fades, per second. */
const GLOW_FADE_PER_S = 1.5;

interface Star { head: PointPrimitive; wake: Polyline; glow: Billboard; rgb: readonly [number, number, number] }
interface Rocket { head: PointPrimitive; sparks: PointPrimitive[]; flash: Billboard }


/** Fireworks in the modelled cities, those cities by themselves, and virtual rocket launches (with an optional ion backdrop). */
export class FireworksOverlay {
  private collection: PointPrimitiveCollection | null = null;
  private glows: BillboardCollection | null = null;
  private wakes: PolylineCollection | null = null;
  private materials: ReturnType<typeof sparkMaterials> | null = null;
  private stars: Star[] = [];
  private rockets: Rocket[] = [];
  private trailSpan = 0.7;
  private color = new Color();
  private localToWorld = new Matrix4();
  private localPosition = new Cartesian3();
  private worldPosition = new Cartesian3();
  private show: FireworkShow | null = null;
  private elapsed = 0;
  private lastFrame = 0;
  private animationFrame = 0;
  private pendingFlight = false;
  private generation = 0;
  private previousMinimumZoom: number | null = null;
  private removeZoomRestore: (() => void) | null = null;
  private disposed = false;
  private seed = 0;
  private cityContext: CityContext;
  private removeCityRestore: (() => void) | null = null;
  private rocketShow: RocketOverlay | null = null;
  private experience: ExperienceMode = "fireworks";
  /** The modelled city the show is in, and where. */
  private stagedCity: string | null = null;
  private removeCityWait: (() => void) | null = null;
  private glowAt = new Cartesian3();
  private glowColor = new Cartesian3();

  private viewer: Viewer;
  private onRunning: (running: boolean) => void;

  constructor(viewer: Viewer, onRunning: (running: boolean) => void) {
    this.viewer = viewer;
    this.onRunning = onRunning;
    this.cityContext = new CityContext(viewer);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
  }

  launch(site: FireworkSite, style: FireworkStyle, experience: ExperienceMode = "fireworks", film?: Film): boolean {
    if (this.disposed || this.viewer.isDestroyed() ||
      !Number.isFinite(site.longitude) || Math.abs(site.longitude) > 180 ||
      !Number.isFinite(site.latitude) || Math.abs(site.latitude) > 90) return false;
    // Fireworks are given in the modelled cities only.
    if (experience === "fireworks") return site.city && CITY_STAGES[site.city] ? this.launchInCity({ ...site, id: site.city }, style, film) : false;
    this.stop();
    this.clearBackdrop();
    this.stagedCity = null;
    this.experience = experience;
    // A restore still waiting from the last show keeps its original value.
    const previousMinimumZoom = this.restoreMinimumZoom();
    const token = ++this.generation;
    const cameraController = this.viewer.scene.screenSpaceCameraController;
    this.previousMinimumZoom = previousMinimumZoom;
    // Low, slightly upward views put the show against the sky. Keep the camera
    // above the ellipsoid without pushing it back to the normal globe minimum.
    cameraController.minimumZoomDistance = 40;
    this.pendingFlight = true;
    this.onRunning(true);
    // The country around the pad loads during the flight there, and the rocket already stands on it.
    const place = launchPlace(site);
    this.cityContext.view(place, { east: 0, north: 0, distance: 650, heading: 0, pitch: 0.08 });
    this.cityContext.guided = true;
    this.rocketShow = new RocketOverlay(this.viewer, () => this.finish(), {
      lightUp: (at, color) => this.cityContext.lightUp(at, color),
      night: () => this.cityContext.night,
      guide: (on) => { this.cityContext.guided = on; },
      cut: film?.cut ?? null,
    });
    this.rocketShow.prepare(place);
    const target = Cartesian3.fromDegrees(place.longitude, place.latitude, 44);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.viewer.camera.flyToBoundingSphere(new BoundingSphere(target, 120), {
      offset: new HeadingPitchRange(-1.05, -0.13, 470),
      duration: reducedMotion || film ? 0 : 2.4,
      complete: () => {
        if (this.generation !== token || this.disposed) return;
        this.viewer.camera.lookAtTransform(Matrix4.IDENTITY);
        this.pendingFlight = false;
        this.cityContext.arrive();
        this.whenCityReady(() => this.rocketShow?.start(place));
      },
      cancel: () => { if (this.generation === token) this.stop(); },
    });
    return true;
  }

  /** The city by itself, without a show: loads during the flight down to it. */
  viewCity(site: CitySite, film = false): boolean {
    if (this.disposed || this.viewer.isDestroyed()) return false;
    this.stop();
    this.stagedCity = null;
    this.enterCity(site, MOUNTAINS[site.id]?.start ?? CITY_START, () => undefined, film);
    return true;
  }

  /** A show in a modelled city, at night, over its stage. The city stays open afterwards. */
  private launchInCity(site: CitySite, style: FireworkStyle, film?: Film): boolean {
    const { view } = CITY_STAGES[site.id], here = this.cityContext.open === site.id, again = here && this.stagedCity === site.id;
    this.stop();
    this.experience = "fireworks";
    this.stagedCity = site.id;
    const begin = () => { this.whenCityReady(() => this.start(site, style)); };
    if (here) {
      // Another show from where the visitor has turned to; the first one from its best side.
      if (!again && !film) this.cityContext.look(view);
      begin();
    } else this.enterCity(site, view, begin, Boolean(film));
    this.cityContext.darken();
    this.onRunning(true);
    return true;
  }

  private whenCityReady(next: () => void): void {
    const token = this.generation;
    const check = () => {
      if (this.generation !== token || getCityStatus() === "loading") return;
      this.removeCityWait?.();
      next();
    };
    const unsubscribe = subscribeCityStatus(check);
    const timer = window.setTimeout(() => { this.removeCityWait?.(); if (this.generation === token) next(); }, CITY_WAIT_MS);
    this.removeCityWait = () => { this.removeCityWait = null; unsubscribe(); window.clearTimeout(timer); };
    check();
  }

  private enterCity(site: CitySite, start: CityOrbit, arrived: () => void, film: boolean): void {
    this.clearBackdrop();
    const token = ++this.generation;
    this.pendingFlight = true;
    this.cityContext.view(site, start);
    const frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
    const { position, direction, up } = orbitPose(start);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.viewer.camera.flyTo({
      destination: Matrix4.multiplyByPoint(frame, position, new Cartesian3()),
      orientation: { direction: Matrix4.multiplyByPointAsVector(frame, direction, new Cartesian3()), up: Matrix4.multiplyByPointAsVector(frame, up, new Cartesian3()) },
      duration: reducedMotion || film ? 0 : 2.4,
      complete: () => {
        if (this.generation !== token || this.disposed) return;
        this.pendingFlight = false;
        this.cityContext.arrive();
        // As after a show: hidden once the camera climbs away.
        this.deferCityHide();
        arrived();
      },
      cancel: () => {
        if (this.generation !== token) return;
        this.pendingFlight = false; // Already being cancelled: stop() must not cancel it again.
        this.stop();
        this.clearBackdrop();
      },
    });
  }

  private start(site: { longitude: number; latitude: number }, style: FireworkStyle) {
    if (this.viewer.isDestroyed()) return;
    this.show = createFireworkShow(style, ++this.seed);
    this.trailSpan = style === "willow" ? 2.2 : 1.5;
    this.materials = sparkMaterials(this.show, style);
    const origin = Cartesian3.fromDegrees(site.longitude, site.latitude, 0);
    this.localToWorld = Transforms.eastNorthUpToFixedFrame(origin);
    const collection = new PointPrimitiveCollection();
    const glows = new BillboardCollection({ blendOption: EFFECT_BLEND });
    this.wakes = this.viewer.scene.primitives.add(new RibbonCollection());
    // Halos first, so the sharp points draw over them.
    this.glows = this.viewer.scene.primitives.add(glows);
    this.collection = this.viewer.scene.primitives.add(collection);
    const point = (pixelSize: number) => collection.add({ position: origin, show: false, pixelSize, color: Color.WHITE });
    const glow = () => {
      const billboard = glows.add({ position: origin, show: false, color: Color.WHITE });
      billboard.setImage("terrascope-firework-glow", effectTexture("halo"));
      return billboard;
    };
    this.rockets = this.show.bursts.map(() => ({
      head: point(5),
      sparks: Array.from({ length: ROCKET_SPARKS }, (_, i) => point(Math.max(1.5, 3.5 - i * 0.5))),
      flash: glow(),
    }));
    this.stars = this.show.particles.map((p) => {
      const tint = this.materials!.byParticle.get(p)!;
      return { head: point(2.2), glow: glow(), rgb: tint.rgb,
        wake: this.wakes!.add({ positions: [], width: style === "willow" ? 3.5 : 4.5, material: tint.material, show: false }) };
    });
    this.elapsed = 0;
    this.lastFrame = 0;
    this.scheduleFrame();
  }

  /** Seconds into the fireworks; 0 while they are not running yet. */
  get showTime(): number { return this.show ? this.elapsed : 0; }

  /** Cinema mode moves the camera over an open city; null gives it back. */
  steer(orbit: CityOrbit | null): void {
    this.cityContext.guided = orbit !== null || Boolean(this.rocketShow);
    if (orbit) this.cityContext.place(orbit);
  }

  private readonly finished = new Set<() => void>();
  /** A show has played to its end (not been stopped). */
  onFinished(listener: () => void): () => void { this.finished.add(listener); return () => { this.finished.delete(listener); }; }
  private finish(): void { this.stop(); this.finished.forEach((listener) => listener()); }

  private toWorld(east: number, north: number, height: number): Cartesian3 {
    // Never mutate point.position in place: Cesium's setter must detect a change
    // and copy it into _actualPosition / the GPU buffer. Setters copy this scratch.
    const stage = this.stagedCity ? CITY_STAGES[this.stagedCity] : null;
    if (stage) Cartesian3.fromElements(...onStage(stage, east, north, Math.max(1, height)), this.localPosition);
    else Cartesian3.fromElements(east, north, Math.max(1, height), this.localPosition);
    return Matrix4.multiplyByPoint(this.localToWorld, this.localPosition, this.worldPosition);
  }

  private scheduleFrame() {
    if (!this.animationFrame && !document.hidden && this.show && !this.disposed) {
      this.animationFrame = requestAnimationFrame(this.frame);
    }
  }

  private frame = (timestamp: number) => {
    this.animationFrame = 0;
    if (!this.show || this.viewer.isDestroyed() || this.disposed) return;
    if (this.lastFrame && timestamp - this.lastFrame < 30) { this.scheduleFrame(); return; }
    if (this.lastFrame) this.elapsed += Math.min(0.1, (timestamp - this.lastFrame) / 1000);
    this.lastFrame = timestamp;
    const t = this.elapsed;
    if (this.materials) fadeSparks(this.materials.entries, t);
    const color = this.color;
    // Setters copy the colour, so one scratch instance serves every primitive.
    const rgba = (red: number, green: number, blue: number, alpha: number) => {
      color.red = red; color.green = green; color.blue = blue; color.alpha = alpha;
      return color;
    };
    for (let i = 0; i < this.show.bursts.length; i++) {
      const burst = this.show.bursts[i], { head, sparks, flash } = this.rockets[i];
      const ascent = t - (burst.start - ASCENT_SECONDS);
      const rising = ascent >= 0 && ascent < ASCENT_SECONDS;
      head.show = rising;
      if (rising) {
        const fraction = ascent / ASCENT_SECONDS;
        head.position = this.toWorld(burst.east, burst.north, burst.height * fraction * fraction);
        head.color = Color.fromBytes(255, 224, 166, Math.round(255 * (1 - fraction * 0.2)), color);
      }
      for (let j = 0; j < sparks.length; j++) {
        const lag = ascent - (j + 1) * 0.05;
        sparks[j].show = rising && lag >= 0;
        if (!sparks[j].show) continue;
        const fraction = lag / ASCENT_SECONDS;
        sparks[j].position = this.toWorld(burst.east, burst.north, burst.height * fraction * fraction);
        sparks[j].color = Color.fromBytes(255, 190, 110, Math.round(255 * (0.55 - j * 0.11)), color);
      }
      // A brief warm flash lights the sky where the shell bursts.
      const since = t - burst.start;
      flash.show = since >= 0 && since < FLASH_SECONDS;
      if (flash.show) {
        const fade = 1 - since / FLASH_SECONDS;
        flash.position = this.toWorld(burst.east, burst.north, burst.height);
        flash.color = Color.fromBytes(255, 237, 204, Math.round(255 * 0.5 * fade * fade), color);
        flash.width = flash.height = 70 + 150 * (1 - fade);
      }
    }
    for (let i = 0; i < this.show.particles.length; i++) {
      const p = this.show.particles[i], { head, wake, glow, rgb } = this.stars[i];
      const current = particleAt(p, t);
      head.show = current !== null;
      glow.show = current !== null && current.opacity > 0.05;
      if (current) {
        // Stars leave the burst white-hot, then cool into their own colour.
        const [r, g, b] = rgb, heat = current.heat;
        head.position = this.toWorld(current.east, current.north, current.height);
        head.color = rgba(r + (1 - r) * heat, g + (1 - g) * heat, b + (1 - b) * heat, current.opacity);
        head.pixelSize = 2 + 1.5 * heat;
        if (glow.show) {
          glow.position = head.position;
          glow.color = rgba(r, g, b, Math.min(1, 0.25 * current.opacity + 0.3 * heat));
          glow.width = glow.height = p.size * (5 + 3 * heat);
        }
      }
      const positions = current ? sparkWake(p, t, 8, this.trailSpan).map(sample => Cartesian3.clone(this.toWorld(sample.east, sample.north, sample.height))) : [];
      wake.show = positions.length > 1;
      if (positions.length > 1) wake.positions = positions;
    }
    if (this.stagedCity) this.glow(CITY_STAGES[this.stagedCity], t);
    this.viewer.scene.requestRender();
    if (t >= this.show.duration) this.finish();
    else this.scheduleFrame();
  };

  /** The bursts light up streets, walls and water: one light, in the middle of those still glowing. */
  private glow(stage: CityStage, seconds: number): void {
    const at = this.glowAt, color = this.glowColor;
    Cartesian3.fromElements(0, 0, 0, at);
    Cartesian3.fromElements(0, 0, 0, color);
    let total = 0;
    this.show!.bursts.forEach((burst, i) => {
      const age = seconds - burst.start;
      if (age < 0) return;
      const power = Math.min(1, age / 0.06) * Math.exp(-GLOW_FADE_PER_S * age), [r, g, b] = this.materials!.entries[i].rgb;
      total += power;
      at.x += burst.east * power; at.y += burst.north * power; at.z += burst.height * power;
      color.x += r * power; color.y += g * power; color.z += b * power;
    });
    if (total > 0.01) {
      Cartesian3.fromElements(...onStage(stage, at.x / total, at.y / total, at.z / total), at);
    } else Cartesian3.fromElements(0, 0, 0, color);
    this.cityContext.lightUp(at, color);
  }

  private onVisibilityChange = () => {
    if (document.hidden) {
      if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
      this.animationFrame = 0;
    } else {
      this.lastFrame = 0; // A hidden tab must not fast-forward the show.
      this.scheduleFrame();
    }
  };

  stop() {
    this.generation++;
    this.removeCityWait?.();
    // Stopped on the way down: nobody has taken over the camera yet.
    const abandoned = this.pendingFlight && isCityViewing();
    this.rocketShow?.dispose();
    this.rocketShow = null;
    if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
    this.animationFrame = 0;
    if (this.pendingFlight && !this.viewer.isDestroyed()) {
      this.pendingFlight = false;
      this.viewer.camera.cancelFlight();
    }
    if (!this.viewer.isDestroyed()) {
      if (this.collection) this.viewer.scene.primitives.remove(this.collection);
      if (this.glows) this.viewer.scene.primitives.remove(this.glows);
      if (this.wakes) this.viewer.scene.primitives.remove(this.wakes);
    }
    this.collection = null;
    this.glows = null;
    this.wakes = null;
    this.materials = null;
    this.stars = [];
    this.rockets = [];
    this.show = null;
    this.lastFrame = 0;
    this.cityContext.lightUp(this.glowAt, Cartesian3.ZERO);
    this.deferMinimumZoomRestore();
    if (abandoned) this.clearBackdrop(); else this.deferCityHide();
    if (!this.viewer.isDestroyed()) this.viewer.scene.requestRender();
    if (!this.disposed) this.onRunning(false);
  }

  /** Switching to a wide space view must not keep streaming city tiles. */
  clearBackdrop() {
    this.removeCityRestore?.();
    this.removeCityRestore = null;
    this.cityContext.hide();
  }

  /**
   * Restoring the old minimum zoom while the camera sits below it makes Cesium
   * yank the camera kilometres up in one frame. Keep the camera where the show
   * left it and restore once the user has zoomed out past the old minimum.
   */
  private deferMinimumZoomRestore() {
    const previous = this.previousMinimumZoom;
    if (previous === null || this.removeZoomRestore || this.viewer.isDestroyed()) return;
    const camera = this.viewer.camera;
    const restoreWhenAbove = () => {
      if (this.viewer.isDestroyed()) return;
      if (camera.positionCartographic.height >= previous) this.restoreMinimumZoom();
    };
    this.removeZoomRestore = camera.moveEnd.addEventListener(restoreWhenAbove);
    restoreWhenAbove();
  }

  private deferCityHide() {
    if (this.removeCityRestore || this.viewer.isDestroyed() || this.disposed) return;
    const hideWhenAbove = () => {
      if (this.viewer.isDestroyed()) return;
      if (!retainCity(this.viewer.camera.positionCartographic.height, Boolean(this.rocketShow || this.show || this.pendingFlight))) {
        this.removeCityRestore?.();
        this.removeCityRestore = null;
        this.cityContext.hide();
      }
    };
    this.removeCityRestore = this.viewer.camera.moveEnd.addEventListener(hideWhenAbove);
    hideWhenAbove();
  }

  /** Puts back the minimum zoom saved by launch(); returns the current one. */
  private restoreMinimumZoom(): number {
    this.removeZoomRestore?.();
    this.removeZoomRestore = null;
    const previous = this.previousMinimumZoom;
    this.previousMinimumZoom = null;
    const controller = this.viewer.scene.screenSpaceCameraController;
    if (previous !== null) controller.minimumZoomDistance = previous;
    return controller.minimumZoomDistance;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.stop();
    this.removeCityRestore?.();
    this.removeCityRestore = null;
    this.cityContext.dispose();
    if (!this.viewer.isDestroyed()) this.restoreMinimumZoom();
    else { this.removeZoomRestore = null; this.previousMinimumZoom = null; }
  }
}
