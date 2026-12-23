import {
  Cartesian3, Cartographic, DirectionalLight, Ellipsoid, Matrix3, Matrix4,
  Simon1994PlanetaryPositions, Transforms, type Light, type SkyBox, type Viewer,
} from "cesium";
import { currentRenderQuality } from "../performance.ts";
import { setCityFocus } from "../layerPause.ts";
import { CITY_START, CityCamera, orbitPose, type CityOrbit } from "./cityCamera.ts";
import { roofLookup } from "./cityPlan.ts";
import { skipBlending } from "./cityBlending.ts";
import { CityLook } from "./cityLook.ts";
import { FramePacer } from "./framePacer.ts";
import { CLOUD_M, SkyVeil, veilAt } from "./skyVeil.ts";
import { CityScenery } from "./cityScenery.ts";

/** The city view draws buildings only this far from its centre (metres). */
const CITY_RADIUS_M = 3_000;
/** The point looked at stays within this part of the buildings' radius. */
const CAMERA_REACH = 0.8;
/** Below this height the city's own ground and sky stand in for the globe. */
const SCENERY_HEIGHT_M = CLOUD_M;
/** Shadows reach this far from the camera (metres). */
const SHADOW_DISTANCE_M = 5_000;

interface Site { longitude: number; latitude: number }
/** `id` names the ground plan in public/data/cities/. */
export interface CitySite extends Site { id: string }
/** A launch site: `id` names its plan in public/data/launch-sites/, null where there is none (plain country). */
export interface LaunchPlace extends Site { launch: true; id: string | null }
export type CityStatus = "idle" | "loading" | "ready" | "failed";
// One viewer/overlay owns this store. It bridges the panel without changing App props.
let status: CityStatus = "idle";
const listeners = new Set<() => void>();
export const getCityStatus = () => status;
export function subscribeCityStatus(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function publish(next: CityStatus) {
  status = next;
  listeners.forEach(listener => listener());
}

/** The city view's light: "day" is an illustrative afternoon sun, "night" a dark sky with the lights on, "live" the real one at the scene's time. */
export type CityLight = "day" | "night" | "live";
export const CITY_LIGHTS: readonly CityLight[] = ["day", "night", "live"];
let light: CityLight = "day";
export const getCityLight = () => light;
export function setCityLight(next: CityLight) {
  light = next;
  listeners.forEach(listener => listener());
}
// The city view (not a show) is on screen: the globe then shows its loading note and light switch.
let viewing = false;
let kind: "city" | "launch" = "city";
/** What is on screen while isCityViewing(). */
export const viewedKind = () => kind;
function setViewing(next: boolean) { viewing = next; setCityFocus(next); }
export const isCityViewing = () => viewing;

/** Where the "day" light travels: from the south-west, 45 degrees up, so the walls facing the camera are lit. */
export function dayLightDirection(site: Site): Cartesian3 {
  const frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
  const local = Cartesian3.normalize(new Cartesian3(0.6, 0.8, -1), new Cartesian3());
  return Matrix4.multiplyByPointAsVector(frame, local, new Cartesian3());
}

const planUrl = (id: string) => `/data/cities/${id}.json`;
const prepared = new Set<string>();
/** Fetches a city's plan into the browser's cache when its button is pointed at: a head start on the click. */
export function prepareCity(id: string): void {
  if (prepared.has(id)) return;
  prepared.add(id);
  fetch(planUrl(id)).then((response) => response.arrayBuffer()).catch(() => prepared.delete(id));
}

/** 0 by day, 1 by night, in between at dusk; `rise` is the sine of the Sun's height. */
export const nightAt = (rise: number): number => 1 - Math.min(1, Math.max(0, (rise + 0.1) / 0.13));

/** Metres east and north that a building's shadow reaches per metre of height, or null when the Sun is (nearly) down. `sun`: unit vector, east-north-up. */
export function shadowReach(sun: Cartesian3): [number, number] | null {
  if (sun.z < 0.05) return null;
  const long = Math.min(1, 5 / (Math.hypot(sun.x, sun.y) / sun.z || 1));
  // Quarter steps: the live Sun must not have the ground repainted every minute.
  return [-sun.x, -sun.y].map((value) => Math.round(value / sun.z * long * 4) / 4) as [number, number];
}

export function retainCity(height: number, running: boolean): boolean {
  return running || !Number.isFinite(height) || height <= 15_000;
}
/** The scenery of a modelled city or a launch site, in place of the globe, with its light, camera and sky. */
export class CityContext {
  private viewer: Viewer;
  private generation = 0;
  private disposed = false;
  private removers: Array<() => void> = [];
  private realLight: Light | null = null;
  private shadowsOn = false;
  private camera: CityCamera | null = null;
  private scenery: CityScenery | null = null;
  private sceneryOn = false;
  private pacer: FramePacer | null = null;
  private photo: CityLook | null = null;
  private readonly hiddenSkies: SkyBox[] = [];
  private airShown = true;
  private logDepth: boolean | null = null;
  private liveNight = 0;
  private arrived = false;
  private viewedId: string | null = null;
  private lightBefore: CityLight | null = null;
  private veil: SkyVeil | null = null;
  /** A show moves the camera itself. */
  guided = false;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    publish("idle");
  }

  /**
   * The city by itself, all from one plan (cityScenery.ts): buildings, a drawn
   * ground and a drawn sky, with its own camera handling. Loads during the
   * flight there; `arrive` hands the camera over.
   */
  view(site: CitySite | LaunchPlace, start: CityOrbit = CITY_START): void {
    this.hide();
    if (this.disposed || this.viewer.isDestroyed()) return;
    const launch = "launch" in site;
    this.viewedId = launch ? null : site.id;
    kind = launch ? "launch" : "city";
    const active = this.begin(true);
    // The globe's floor for the camera (15 km) could throw it back up in the one frame between the end of the
    // flight and this scene taking over; the city then never opened. It has bounds of its own (cityCamera.ts).
    this.viewer.scene.screenSpaceCameraController.enableCollisionDetection = false;
    const small = window.innerWidth < 760;
    const frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
    const camera = this.camera = new CityCamera(this.viewer, frame, CITY_RADIUS_M * CAMERA_REACH, start);
    const toSite = Matrix4.inverseTransformation(frame, new Matrix4());
    const dayLight = new DirectionalLight({ direction: dayLightDirection(site), intensity: 2 });
    const daySun = Cartesian3.negate(dayLight.direction, new Cartesian3());
    this.pacer = new FramePacer(this.viewer);
    this.photo = new CityLook(this.viewer);
    if (launch) this.veil = new SkyVeil(this.viewer.container);
    // Floodlights below the clouds; above them the globe's night side.
    const floodlight = new DirectionalLight({ direction: dayLight.direction, intensity: 0.55 });
    const nightSide = new DirectionalLight({ direction: Ellipsoid.WGS84.geodeticSurfaceNormalCartographic(Cartographic.fromDegrees(site.longitude, site.latitude), new Cartesian3()), intensity: 2 });
    let grounded = false;
    const stillLife = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scenery = this.scenery = new CityScenery(this.viewer, frame, {
      url: launch ? site.id && `/data/launch-sites/${site.id}.json` : planUrl(site.id), trees: small ? 5_000 : 14_000, cars: small ? 700 : 2_400, lamps: small ? 1_000 : 3_500, textureSize: small ? 2048 : 4096, detailSize: small ? 1536 : 3072, reach: CITY_RADIUS_M,
      onGround: (roofs) => {
        if (!active()) return;
        grounded = true;
        if (roofs) camera.setRoofs(roofLookup(roofs.levels, roofs.half));
        else publish("failed");
        this.viewer.scene.requestRender();
      },
    });
    this.removers.push(subscribeCityStatus(() => { if (active()) this.viewer.scene.requestRender(); }));
    this.eachFrame(active, () => {
      const { scene } = this.viewer;
      // `_currentFlight` is not in Cesium's types; tests/cityFacade.test.mjs checks it is there.
      const flying = Boolean((this.viewer.camera as unknown as { _currentFlight?: unknown })._currentFlight || this.viewer.trackedEntity);
      const near = this.viewer.camera.positionCartographic.height < SCENERY_HEIGHT_M;
      const holding = this.arrived && !flying && near && !this.guided;
      camera.setActive(holding);
      if (holding) scene.screenSpaceCameraController.enableInputs = false;
      this.useScenery(near);
      if (this.pacer) this.pacer.measuring = (holding || this.guided) && status === "ready";
      if (this.pacer) this.pacer.living = holding && status === "ready" && scenery.lively && !stillLife;
      const day = light === "day";
      if (launch) this.useLight(day ? dayLight : light === "live" ? null : near ? floodlight : nightSide);
      else this.useLight(day && near ? dayLight : null);
      this.veil?.set(this.guided ? veilAt(this.viewer.camera.positionCartographic.height) : 0, day ? 0 : 1);
      if (near) {
        const sun = day ? daySun : this.sunDirection(), local = Matrix4.multiplyByPointAsVector(toSite, sun, new Cartesian3());
        const night = day ? 0 : light === "night" ? 1 : nightAt(local.z);
        // Real shadows, on each other too, only where the graphics card has room; painted ones on the ground otherwise.
        const cast = currentRenderQuality() === "high";
        this.useShadows(cast && night < 1);
        this.liveNight = night;
        scenery.setSun(sun, night, cast);
        this.photo?.set(true, night);
        scenery.setFocus(camera.view.east, camera.view.north, camera.view.distance);
        scenery.setShadow(cast || night === 1 ? null : shadowReach(local));
      } else { this.useShadows(false); this.photo?.set(false, 0); }
      if (status === "loading" && (holding || this.arrived && this.guided) && grounded && scenery.complete) publish("ready");
    });
  }

  /** The flight to the city has ended: its own camera handling takes over. */
  arrive(): void {
    this.arrived = true;
    if (!this.viewer.isDestroyed()) this.viewer.scene.requestRender();
  }

  /** The city open and under the visitor's hand, or null. */
  get open(): string | null { return this.arrived && this.sceneryOn ? this.viewedId : null; }

  /** 0 by day, 1 by night, for what a show adds to the scenery. */
  get night(): number { return light === "day" ? 0 : light === "night" ? 1 : this.liveNight; }

  /** Whether a roof reaches above `height` metres at a place (metres east and north). */
  blocked(east: number, north: number, height: number): boolean { return (this.camera?.roofAt(east, north) ?? 0) > height; }

  /** Night for a show; the light chosen before comes back when the city is left. */
  darken(): void {
    if (light === "night") return;
    this.lightBefore = light;
    setCityLight("night");
  }

  /** Turns the open city's camera to another view. */
  look(orbit: CityOrbit): void { this.camera?.glide(orbit); }

  /** Puts the camera there at once, over any roof in the way. */
  place(orbit: CityOrbit): void {
    if (!this.arrived || this.viewer.isDestroyed()) return;
    let free = orbit;
    for (let i = 0; i < 40; i++) {
      const { position } = orbitPose(free);
      if (!this.blocked(position.x, position.y, position.z - 40)) break;
      free = { ...free, pitch: free.pitch + 0.025 };
    }
    this.camera?.show(free);
  }

  /** Light of a firework on the city: metres in its frame, and a colour (black for none). */
  lightUp(at: Cartesian3, color: Cartesian3): void { this.scenery?.setBurst(at, color); }

  /** Common start: returns whether this load is still the wanted one. */
  private begin(view: boolean): () => boolean {
    const generation = this.generation;
    setViewing(view);
    publish("loading");
    return () => !this.disposed && !this.viewer.isDestroyed() && generation === this.generation;
  }

  private eachFrame(active: () => boolean, update: () => void): void {
    this.removers.push(this.viewer.scene.preRender.addEventListener(() => { if (active()) update(); }));
    this.viewer.scene.requestRender();
  }

  /** Towards the real Sun at the scene's time, Earth-fixed. */
  private sunDirection(): Cartesian3 {
    const time = this.viewer.clock.currentTime;
    const sun = Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time);
    const rotation = Transforms.computeIcrfToFixedMatrix(time) ?? Transforms.computeTemeToPseudoFixedMatrix(time);
    Matrix3.multiplyByVector(rotation, sun, sun);
    return Cartesian3.normalize(sun, sun);
  }

  /**
   * Leaves out what cannot be seen in the city but costs full-screen passes:
   * the starry sky behind the drawn one, and Cesium's blending of translucent
   * surfaces (cityBlending.ts). On a small graphics card these took over a
   * third of each frame.
   */
  private useLeanFrame(on: boolean): void {
    const { scene } = this.viewer;
    skipBlending(scene, on);
    // Logarithmic depth is written pixel by pixel, which keeps the card from skipping what stands behind
    // something else before it is worked out. A few kilometres do well without it.
    if (this.logDepth === null && on) { this.logDepth = scene.logarithmicDepthBuffer; scene.logarithmicDepthBuffer = false; }
    else if (this.logDepth !== null && !on) { scene.logarithmicDepthBuffer = this.logDepth; this.logDepth = null; }
    if (!on) {
      for (const sky of this.hiddenSkies.splice(0)) if (!sky.isDestroyed()) sky.show = true;
    } else if (scene.skyBox?.show) {
      // The sky may be replaced meanwhile (useSky.ts), so each one met is put back.
      scene.skyBox.show = false;
      this.hiddenSkies.push(scene.skyBox);
    }
  }

  /** The city's ground and sky instead of the globe and its air. */
  private useScenery(on: boolean): void {
    this.useLeanFrame(on);
    if (on === this.sceneryOn) return;
    this.sceneryOn = on;
    const { scene } = this.viewer;
    this.scenery?.setVisible(on);
    scene.globe.show = !on;
    if (!scene.skyAtmosphere) return;
    if (on) this.airShown = scene.skyAtmosphere.show;
    scene.skyAtmosphere.show = on ? false : this.airShown;
  }

  /** Replaces the scene's sunlight, for the sky and ground too; null puts it back. */
  private useLight(next: Light | null): void {
    const { scene } = this.viewer;
    if (next) {
      if (scene.light === next) return;
      this.realLight ??= scene.light;
      scene.light = next;
      scene.globe.dynamicAtmosphereLightingFromSun = false;
    } else if (this.realLight) {
      scene.light = this.realLight;
      scene.globe.dynamicAtmosphereLightingFromSun = true;
      this.realLight = null;
    }
  }

  /** The buildings' shadows on the ground and each other. */
  private useShadows(on: boolean): void {
    if (on === this.shadowsOn) return;
    this.shadowsOn = on;
    const map = this.viewer.scene.shadowMap;
    map.enabled = on;
    // Shadow texels are about a metre here, so surfaces are sampled that far off
    // themselves, or they stripe. Not in Cesium's types; tests/cityFacade.test.mjs checks it.
    const bias = (map as unknown as { _primitiveBias?: { normalOffsetScale: number } })._primitiveBias;
    if (bias) bias.normalOffsetScale = on ? 1.5 : 0.1;
    if (!on) return;
    map.size = 2048;
    map.softShadows = true;
    map.darkness = 0.45;
    map.maximumDistance = SHADOW_DISTANCE_M;
  }

  hide(): void {
    this.generation++;
    this.removers.splice(0).forEach(remove => remove());
    if (!this.viewer.isDestroyed()) {
      this.useLight(null);
      this.useShadows(false);
      this.useScenery(false);
      this.camera?.dispose();
      if (this.camera) Object.assign(this.viewer.scene.screenSpaceCameraController, { enableInputs: true, enableCollisionDetection: true });
      this.scenery?.dispose();
      this.viewer.scene.requestRender();
    }
    this.pacer?.dispose();
    this.photo?.dispose();
    this.photo = null;
    this.pacer = null;
    this.camera = null;
    this.scenery = null;
    this.arrived = false;
    this.guided = false;
    this.veil?.dispose();
    this.veil = null;
    this.viewedId = null;
    if (this.lightBefore && light === "night") light = this.lightBefore;
    this.lightBefore = null;
    setViewing(false);
    publish("idle");
  }

  dispose(): void {
    this.disposed = true;
    this.hide();
  }
}
