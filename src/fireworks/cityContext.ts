import {
  Cartesian3, Cartographic, Color, DirectionalLight, Ellipsoid, JulianDate, Matrix3, Matrix4,
  Simon1994PlanetaryPositions, Transforms, type Light, type SkyBox, type Viewer,
} from "cesium";
import { currentRenderQuality } from "../performance.ts";
import { setCityFocus } from "../layerPause.ts";
import { bestLook, CITY_START, CityCamera, orbitPose, type CityOrbit } from "./cityCamera.ts";
import { blockedLookup, CityWalk, freePlace, openHeading, roomFor, type Blocked, type Walker } from "./cityWalk.ts";
import type { StreetSet } from "./streetPlaces.ts";
import { WALK_REACH_M } from "./walkGrid.ts";
import { styleOf } from "./cityStyle.ts";
import { roofLookup, type PlanWindow } from "./cityPlan.ts";
import type { StreetNet } from "./cityTraffic.ts";
import type { CityMap } from "./cityScenery.ts";
import { skipBlending } from "./cityBlending.ts";
import { AROUND, aroundUrl } from "./around.ts";
import { MOUNTAINS, terrainUrl } from "./mountains.ts";
import { CityLook } from "./cityLook.ts";
import { StreetLook } from "./streetLook.ts";
import { FramePacer } from "./framePacer.ts";
import { CLEAR, conditionsFor, hourlyWeather, seasonAt, weatherAt, type CitySeason, type CityWeather, type Season, type WeatherNow } from "./cityWeather.ts";
import { busyAt, CHOSEN_HOURS, localHour, PEOPLE_SHARE } from "./streetCrowd.ts";
import { festivalAt, sleighAt, treeSize, wishedSpot, type CityFestival, type Festival } from "./cityFestival.ts";
import { CLOUD_M, SkyVeil, veilAt } from "./skyVeil.ts";
import { CityScenery } from "./cityScenery.ts";
import { rememberSound, soundWanted, StreetSound } from "./streetSound.ts";
import { SteadyShadows } from "./steadyShadows.ts";

/** The city view draws buildings only this far from its centre (metres). */
const CITY_RADIUS_M = 3_000;
/** The point looked at stays within this part of the buildings' radius. */
const CAMERA_REACH = 0.8;
/** Church bells are heard in these. */
const CHURCHES: ReadonlySet<string> = new Set(["paris", "london", "washington", "zermatt", "reykjavik", "manchester", "papeete"]);
/** Below this height the city's own ground and sky stand in for the globe. */
const SCENERY_HEIGHT_M = CLOUD_M;
/** Shadows reach this far from the camera (metres). */
const SHADOW_DISTANCE_M = 5_000;

/** The way to look at the great tree from: with something of the city behind it. */
const FESTIVE_HEADINGS: Readonly<Record<string, number>> = { zermatt: 4.1, paris: 5.78, washington: 3.0, tokyo: 1.4, london: 2.2 };

/** Nothing in a city is closer to the camera (cityCamera.ts keeps clear of roofs); as far out as the depth buffer can still tell surfaces apart. */
const CITY_NEAR_M = 8, CITY_FAR_TO_NEAR = 12_500;
/** On foot walls are close, and one sees a wider picture (radians). */
const WALK_NEAR_M = 0.4, WALK_FAR_TO_NEAR = 150_000, WALK_FOV = 1.36, WALK_BELOW_M = 60;
/** People and leaves are there before one has quite landed. */
const STREET_LIFE_BELOW_M = 90;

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

/** The city view's light: "day" is an illustrative afternoon sun, "dusk" one just above the horizon, "night" a dark sky with the lights on, "live" the real one at the scene's time. */
export type CityLight = "day" | "dusk" | "night" | "live";
export const CITY_LIGHTS: readonly CityLight[] = ["day", "dusk", "night", "live"];
let light: CityLight = "day";
export const getCityLight = () => light;
export function setCityLight(next: CityLight) {
  light = next;
  listeners.forEach(listener => listener());
}
// Weather and season over a city (cityWeather.ts); launch sites keep a clear sky.
let weather: CityWeather = "live", season: CitySeason = "live";
/** What "live" stands for at the moment: the season by the calendar, and the weather once it is known. */
export interface CityNow { /** The feast by the calendar. */ festival: Festival | null; season: Season; weather: WeatherNow | null; known: boolean }
// Decorations for a feast (cityFestival.ts).
let festival: CityFestival = "live";
let present: CityNow = { festival: null, season: "summer", weather: null, known: false };
export const getCityWeather = () => weather;
export const getCitySeason = () => season;
export const getCityNow = () => present;
export const getCityFestival = () => festival;
export function setCityFestival(next: CityFestival) { festival = next; listeners.forEach(listener => listener()); }
let visit: (() => void) | null = null;
/** Takes the open city's camera to the great tree or lanterns, with the lights on. */
export function visitFestival(): void { visit?.(); }
// On foot in the open city (cityWalk.ts).
let walking = false, toggleWalk: ((on: boolean) => void) | null = null, steer: ((ahead: number, right: number) => void) | null = null;
export const isCityWalking = () => walking;
function setWalking(next: boolean) { if (!next) walkNow = null; if (walking !== next) { walking = next; listeners.forEach(listener => listener()); } }
/** Down into the street, or up again. */
export function walkCity(on: boolean): void { toggleWalk?.(on); }
/** On foot one walks about, or a menu or the map lies over the street. */
export type WalkMode = "play" | "pause" | "map";
let walkMode: WalkMode = "play";
export const getWalkMode = () => walkMode;
export function setWalkMode(next: WalkMode): void { if (walkMode === next) return; walkMode = next; walkNow?.pause(next !== "play"); listeners.forEach((listener) => listener()); }
/** What the map and the display on foot are drawn from. */
export interface WalkScene {
  canvas: HTMLCanvasElement; city: string; walker: Walker; /** Clock time there, hours. */ hour: () => number;
  net: StreetNet | null; blocked: Blocked; reach: number; draw: (window: PlanWindow, size: number) => Promise<CityMap>; pause: (on: boolean) => void;
}
let walkNow: WalkScene | null = null;
export const walkScene = () => walkNow;
/** The stick of a touch screen: -1 to 1 ahead and to the right. */
export function steerWalk(ahead: number, right: number): void { steer?.(ahead, right); }
let sound = soundWanted(), setSound: ((on: boolean) => void) | null = null;
/** Whether a walk is to be heard. */
export const isStreetSoundOn = () => sound;
export function setStreetSound(on: boolean): void { sound = on; rememberSound(on); setSound?.(on); listeners.forEach(listener => listener()); }
export function setCityWeather(next: CityWeather) { weather = next; listeners.forEach(listener => listener()); }
export function setCitySeason(next: CitySeason) { season = next; listeners.forEach(listener => listener()); }
function publishNow(next: CityNow) {
  const { weather: a } = present, { weather: b } = next;
  if (present.festival === next.festival && present.season === next.season && present.known === next.known && a?.code === b?.code && a?.temperature === b?.temperature) return;
  present = next;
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
export function dayLightDirection(site: Site, sun?: readonly [number, number, number]): Cartesian3 {
  const frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
  const local = Cartesian3.normalize(sun ? new Cartesian3(-sun[0], -sun[1], -sun[2]) : new Cartesian3(0.6, 0.8, -1), new Cartesian3());
  return Matrix4.multiplyByPointAsVector(frame, local, new Cartesian3());
}

const planUrl = (id: string) => `/data/cities/${id}.json`;
const prepared = new Set<string>();
/** Fetches a city's plan into the browser's cache when its button is pointed at: a head start on the click. */
export function prepareCity(id: string): void {
  if (prepared.has(id)) return;
  prepared.add(id);
  for (const url of [planUrl(id), ...(MOUNTAINS[id] ? [terrainUrl(id)] : []), ...(AROUND[id] ? [aroundUrl(id)] : [])]) fetch(url).then((response) => response.arrayBuffer()).catch(() => prepared.delete(id));
}

/** 0 by day, 1 by night, in between at dusk; `rise` is the sine of the Sun's height. */
export const nightAt = (rise: number): number => 1 - Math.min(1, Math.max(0, (rise + 0.1) / 0.13));

/** How much of the glow around sunrise and sunset there is. */
export const duskAt = (rise: number): number => {
  const ease = (from: number, to: number) => { const t = Math.min(1, Math.max(0, (rise - from) / (to - from))); return t * t * (3 - 2 * t); };
  return ease(-0.20, -0.03) * (1 - ease(0.07, 0.32));
};
/** Dusk: the Sun low in the west-south-west, windows and street lamps coming on. */
const DUSK_NIGHT = 0.46, DUSK_SUN = Cartesian3.normalize(new Cartesian3(-0.90, -0.42, 0.10), new Cartesian3());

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
  private film: StreetLook | null = null;
  private readonly hiddenSkies: SkyBox[] = [];
  private airShown = true;
  private logDepth: { log: boolean; near: number; ratio: number } | null = null;
  private liveNight = 0;
  private steady: SteadyShadows | null = null;
  private hour = 12;
  private arrived = false;
  private viewedId: string | null = null;
  private lightBefore: CityLight | null = null;
  private weatherBefore: CityWeather | null = null;
  private veil: SkyVeil | null = null;
  private walk: CityWalk | null = null;
  private walkAsked = 0;
  private walkAgain = false;
  private walkable: { set: StreetSet; solid: Blocked } | null = null;
  private sound: StreetSound | null = null;
  /** The weather, light and season drawn last. */
  private drawn = { conditions: CLEAR, night: 0, season: "summer" as Season };
  private lens: { near: number; fov: number; ratio: number } | null = null;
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
    const launch = "launch" in site, mountain = launch ? undefined : MOUNTAINS[site.id];
    this.viewedId = launch ? null : site.id;
    kind = launch ? "launch" : "city";
    const active = this.begin(true);
    // The globe's floor for the camera (15 km) could throw it back up in the one frame between the end of the
    // flight and this scene taking over; the city then never opened. It has bounds of its own (cityCamera.ts).
    this.viewer.scene.screenSpaceCameraController.enableCollisionDetection = false;
    const small = window.innerWidth < 760;
    const frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
    const camera = this.camera = new CityCamera(this.viewer, frame, CITY_RADIUS_M * CAMERA_REACH, start, mountain !== undefined);
    const toSite = Matrix4.inverseTransformation(frame, new Matrix4());
    const dayLight = new DirectionalLight({ direction: dayLightDirection(site, mountain?.day ?? (launch ? undefined : AROUND[site.id!]?.day)), intensity: 2 });
    const duskSun = Matrix4.multiplyByPointAsVector(frame, mountain ? Cartesian3.normalize(new Cartesian3(...mountain.dusk), new Cartesian3()) : DUSK_SUN, new Cartesian3());
    const duskLight = new DirectionalLight({ direction: Cartesian3.negate(duskSun, new Cartesian3()), color: Color.fromCssColorString("#ffb070"), intensity: 1.6 });
    const daySun = Cartesian3.negate(dayLight.direction, new Cartesian3());
    this.pacer = new FramePacer(this.viewer);
    // Before the other, which adds the glare to it.
    this.film = new StreetLook(this.viewer);
    this.photo = new CityLook(this.viewer);
    if (launch) this.veil = new SkyVeil(this.viewer.container);
    // Floodlights below the clouds; above them the globe's night side.
    const floodlight = new DirectionalLight({ direction: dayLight.direction, intensity: 0.55 });
    const nightSide = new DirectionalLight({ direction: Ellipsoid.WGS84.geodeticSurfaceNormalCartographic(Cartographic.fromDegrees(site.longitude, site.latitude), new Cartesian3()), intensity: 2 });
    const up = Matrix4.multiplyByPointAsVector(frame, Cartesian3.UNIT_Z, new Cartesian3());
    let grounded = false;
    const stillLife = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scenery = this.scenery = new CityScenery(this.viewer, frame, {
      url: launch ? site.id && `/data/launch-sites/${site.id}.json` : planUrl(site.id), terrain: mountain && terrainUrl(site.id!), onTerrain: (ground) => { if (active()) camera.setGround(ground); },
      around: site.id && AROUND[site.id] && !launch ? { url: aroundUrl(site.id), stride: small ? 2 : 1, ...AROUND[site.id] } : undefined,
      trees: small ? (mountain ? 9_000 : 5_000) : mountain?.trees ?? 14_000, cars: mountain?.cars ?? Math.round((small ? 300 : 1_000) * (styleOf(site).cars ?? 1)), lamps: small ? 1_000 : 3_500, textureSize: small ? 2048 : 4096, detailSize: small ? 1536 : 3072, reach: CITY_RADIUS_M,
      onGround: (roofs) => {
        if (!active()) return;
        grounded = true;
        if (roofs) camera.setRoofs(roofLookup(roofs.levels, roofs.half));
        else publish("failed");
        this.viewer.scene.requestRender();
      },
    });
    if (!launch) {
      const go = () => {
        const view = active() && this.arrived ? this.festiveView() : null;
        if (!view) return;
        // By day nobody sees the lights.
        if (this.night < 0.4) setCityLight("dusk");
        if (this.walk) this.stopWalk(frame, view); else camera.glide(view);
      };
      visit = go;
      const toggle = (on: boolean) => { if (!active()) return; if (on) void this.startWalk(frame); else this.stopWalk(frame); };
      const stick = (ahead: number, right: number) => this.walk?.setStick(ahead, right);
      toggleWalk = toggle; steer = stick;
      this.removers.push(() => { if (visit === go) visit = null; if (toggleWalk === toggle) toggleWalk = null; if (steer === stick) steer = null; });
    }
    const wished: readonly [number, number] = launch ? [0, 0] : wishedSpot({ lat: site.latitude, lon: site.longitude }, site.id);
    let feast: Festival | null = null, sleigh = false;
    this.removers.push(subscribeCityStatus(() => { if (active()) this.viewer.scene.requestRender(); }));
    this.eachFrame(active, () => {
      const { scene } = this.viewer;
      // `_currentFlight` is not in Cesium's types; tests/cityFacade.test.mjs checks it is there.
      const flying = Boolean((this.viewer.camera as unknown as { _currentFlight?: unknown })._currentFlight || this.viewer.trackedEntity);
      const near = this.viewer.camera.positionCartographic.height < SCENERY_HEIGHT_M;
      const holding = this.arrived && !flying && near && !this.guided;
      if (this.walk && !holding) this.dropWalk();
      this.useLens((this.walk?.height ?? 1_000) < WALK_BELOW_M);
      scenery.setWalker(this.walk && this.walk.height < STREET_LIFE_BELOW_M ? this.walk.walker : null, this.walkable?.set, this.walkable?.solid);
      camera.setActive(holding && !this.walk);
      if (holding) scene.screenSpaceCameraController.enableInputs = false;
      this.useScenery(near);
      if (this.pacer) this.pacer.measuring = (holding || this.guided) && status === "ready";
      let conditions = CLEAR, time: Season = "summer";
      if (!launch) {
        const at = JulianDate.toDate(this.viewer.clock.currentTime).getTime();
        // Asked for only while something follows it.
        const follows = weather === "live" || season === "live";
        const hours = follows ? hourlyWeather(site.id, site, () => { if (active()) this.viewer.scene.requestRender(); }) : null;
        const now = hours && weatherAt(hours, at);
        time = season === "live" ? seasonAt(at, site.latitude) : season;
        conditions = conditionsFor(weather, season, now);
        if (this.walk) { this.hour = light === "live" ? localHour(at, site.id!, site.longitude) : CHOSEN_HOURS[light]; scenery.busy = busyAt(this.hour, conditions) * PEOPLE_SHARE; }
        const calendar = festivalAt(at, site.id, site.longitude);
        // A summer chosen by hand has no Christmas; one chosen by hand comes in any season.
        feast = festival === "live" ? (season === "live" || season === "winter" ? calendar : null) : festival === "none" ? null : festival;
        sleigh = feast === "christmas" && (festival !== "live" || sleighAt(at, site.longitude));
        publishNow({ festival: calendar, season: seasonAt(at, site.latitude), weather: now, known: now !== null });
      }
      if (this.pacer) this.pacer.afoot = Boolean(this.walk);
      if (this.pacer) this.pacer.keepsCanvas = holding && !launch && !stillLife;
      if (this.pacer) this.pacer.living = holding && status === "ready" && (scenery.lively || conditions.rain + conditions.snowfall > 0) && !stillLife;
      // There is no dusk at a launch site: a rocket and its smoke know only day and night.
      const dusky = light === "dusk" && !launch, day = light === "day" || (light === "dusk" && launch);
      if (launch) this.useLight(day ? dayLight : light === "live" ? null : near ? floodlight : nightSide);
      else this.useLight(!near ? null : day ? dayLight : dusky ? duskLight : null);
      this.veil?.set(this.guided ? veilAt(this.viewer.camera.positionCartographic.height) : 0, day ? 0 : 1);
      if (near) {
        const sun = day ? daySun : dusky ? duskSun : this.sunDirection(), local = Matrix4.multiplyByPointAsVector(toSite, sun, new Cartesian3());
        let night = day ? 0 : dusky ? DUSK_NIGHT : light === "night" ? 1 : nightAt(local.z);
        const dusk = launch || day || light === "night" ? 0 : dusky ? 1 : duskAt(local.z);
        // A rainy day is dim enough for some lamps.
        night = Math.max(night, 0.20 * conditions.rain, 0.12 * conditions.snowfall);
        // Real shadows, on each other too, only where the graphics card has room; painted ones on the ground otherwise.
        const cast = currentRenderQuality() === "high";
        this.useShadows(cast && night < 1, !launch);
        const steps = this.walk ? this.walk.walker : null;
        // On foot, trees close by are drawn by streetLife.ts instead and fade over as one goes.
        if (this.steady) this.steady.key = [time, conditions.snow > 0, feast, steps && Math.round(steps.east / 8), steps && Math.round(steps.north / 8)].join();
        this.liveNight = night;
        this.drawn = { conditions, night, season: time };
        scenery.setSun(sun, night, cast, dusk, conditions, time);
        if (!launch) scenery.setFestival(feast, wished, (sleigh || feast === "lunar") && night > 0.2, site.id!);
        this.film?.set(Boolean(this.walk && this.walk.height < STREET_LIFE_BELOW_M), sun, up, night, dusk, Math.max(conditions.overcast, conditions.fog));
        const down = this.viewer.camera.directionWC;
        this.photo?.set(true, night, conditions.rain, Math.max(0.25, Math.sqrt(Math.max(0, 1 - Cartesian3.dot(down, up) ** 2))), conditions.snowfall);
        const { walk } = this;
        // On foot: finer ground, most of it ahead.
        if (walk && !walk.leaving) scenery.setFocus(walk.walker.east + Math.sin(walk.walker.heading) * 45, walk.walker.north + Math.cos(walk.walker.heading) * 45, 60);
        else scenery.setFocus(camera.view.east, camera.view.north, camera.view.distance);
        scenery.setShadow(cast || night === 1 ? null : shadowReach(local));
      } else { this.useShadows(false); this.photo?.set(false, 0); this.film?.set(false); }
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
  get night(): number { return light === "day" ? 0 : light === "dusk" ? DUSK_NIGHT : light === "night" ? 1 : this.liveNight; }

  /** Whether a roof reaches above `height` metres at a place (metres east and north). */
  blocked(east: number, north: number, height: number): boolean { return (this.camera?.roofAt(east, north) ?? 0) > height; }

  /** A look at the great tree or lanterns with no house in between, or null where there are none. */
  festiveView(): CityOrbit | null {
    const spot = this.scenery?.festiveSpot, { camera } = this;
    if (!spot || !camera) return null;
    const alpine = Boolean(this.viewedId && MOUNTAINS[this.viewedId]), wished = FESTIVE_HEADINGS[this.viewedId ?? ""] ?? 0.5;
    // Far enough to have all of it in the picture.
    const { high, wide, ring } = treeSize(spot.clear), away = Math.max(115, high * 2.75), size = { high, wide, ring };
    return bestLook(alpine ? { spot, size, focus: high * 0.62, heading: wished, distances: [away, away * 0.9, away * 1.15], pitches: [0.04], keep: 2.5 }
      : { spot, size, focus: high * 0.52, heading: wished, distances: [away, away * 0.88, away * 1.2], pitches: [0.13, 0.2, 0.3, 0.42, 0.55], keep: 0.25 }, camera);
  }

  /** Down to the street nearest to what is looked at. */
  private async startWalk(frame: Matrix4): Promise<void> {
    const { scenery, camera, generation } = this;
    // Still on the way up: down again after that.
    if (this.walk?.leaving) { this.walkAgain = true; return; }
    if (!scenery || !camera || this.walk || this.walkAsked === generation || !this.arrived || status !== "ready") return;
    this.walkAsked = generation;
    // Within the click: later the browser would keep it silent.
    this.listen();
    const { grid, set } = await scenery.walkGrid();
    this.walkAsked = -1;
    if (generation !== this.generation) return;
    if (this.guided || this.walk || this.viewer.isDestroyed()) { this.hush(); return; }
    const solid = blockedLookup(grid.bits, grid.half, grid.cell);
    this.walkable = { set, solid };
    // Looked up each time: the feast may change under way.
    let bodies = scenery.festiveBodies, counted = performance.now();
    const blocked = (east: number, north: number) => {
      const time = performance.now();
      if (time - counted > 1_000) { counted = time; bodies = scenery.festiveBodies; }
      return solid(east, north) || bodies.some(([x, y, r]) => Math.abs(x - east) < r && Math.hypot(x - east, y - north) < r);
    };
    const { view } = camera, tight = roomFor((east, north) => Math.hypot(east, north) > WALK_REACH_M || blocked(east, north)), at = freePlace(view.east, view.north, tight);
    if (!at) { this.hush(); return; }
    const start = { east: at[0], north: at[1], heading: openHeading(at[0], at[1], view.heading, blocked), pitch: 0.06 };
    camera.setActive(false);
    this.walk = new CityWalk(this.viewer, frame, {
      blocked, posts: scenery.posts, ground: (east, north) => camera.floorAt(east, north), reach: WALK_REACH_M, from: { ...camera.standing, heading: view.heading }, start,
      still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    const { walk } = this, { net } = scenery;
    walkNow = { canvas: this.viewer.canvas, city: this.viewedId ?? "", walker: walk.walker, hour: () => this.hour, net, blocked: solid, reach: WALK_REACH_M, draw: (window, size) => scenery.drawMap(window, size), pause: (on) => walk.setPaused(on) };
    walkMode = "play";
    setWalking(true);
  }

  /** The sounds of the street, from now to the end of the walk. */
  private listen(): void {
    this.hush();
    const church = CHURCHES.has(this.viewedId ?? ""), mountain = Boolean(MOUNTAINS[this.viewedId ?? ""]);
    const heard = this.sound = new StreetSound(() => {
      const { walk, scenery, walkable, drawn: { conditions, night, season } } = this;
      if (!walk || !scenery || !walkable) return null;
      const { east, north, heading } = walk.walker;
      return { ...conditions, night, season, church, mountain, east, north, heading, height: walk.height, steps: walk.steps, solid: walkable.solid, ...scenery.heard };
    }, sound);
    setSound = (on) => heard.set(on);
  }
  private hush(): void { if (!this.sound) return; this.sound.close(); this.sound = null; setSound = null; }

  /** Up again, to a view of the place one has come to or another one. */
  private stopWalk(frame: Matrix4, to?: CityOrbit): void {
    this.walkAgain = false;
    const { walk, camera } = this;
    if (!walk || !camera || walk.leaving) return;
    const { east, north, heading } = walk.walker, orbit = to ?? { east, north, heading, distance: 620, pitch: 0.42 };
    this.hush();
    setWalking(false);
    walk.leave({ ...camera.stand(orbit), heading: orbit.heading }, () => { if (this.walk !== walk) return; this.walk = null; camera.resume(orbit); this.viewer.scene.requestRender(); if (this.walkAgain) void this.startWalk(frame); this.walkAgain = false; });
  }

  /** Something else takes the camera. */
  private dropWalk(): void {
    const { walk, camera } = this;
    if (!walk) return;
    this.walk = null;
    this.hush();
    walk.dispose();
    camera?.resume({ east: walk.walker.east, north: walk.walker.north, heading: walk.walker.heading, distance: 620, pitch: 0.42 });
    setWalking(false);
  }

  private useLens(close: boolean): void {
    const { scene, camera } = this.viewer, frustum = camera.frustum as unknown as { near: number; fov: number };
    if (close && !this.lens && this.logDepth) {
      this.lens = { near: frustum.near, fov: frustum.fov, ratio: scene.farToNearRatio };
      frustum.near = WALK_NEAR_M; scene.farToNearRatio = WALK_FAR_TO_NEAR;
    } else if (!close && this.lens) {
      frustum.near = this.lens.near; frustum.fov = this.lens.fov; scene.farToNearRatio = this.lens.ratio;
      this.lens = null;
    }
    // The picture widens on the way down.
    if (this.lens) { const part = Math.min(1, Math.max(0, (WALK_BELOW_M - (this.walk?.height ?? WALK_BELOW_M)) / (WALK_BELOW_M - 4))); frustum.fov = this.lens.fov + (WALK_FOV - this.lens.fov) * part * part * (3 - 2 * part); }
  }

  /** Night for a show; the light chosen before comes back when the city is left. */
  darken(): void {
    // Sparks do not fade in fog or rain: the sky clears for them.
    if (weather !== "clear") { this.weatherBefore = weather; setCityWeather("clear"); }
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
    // Among mountains the camera finds its own height.
    for (let i = 0; i < (this.viewedId && MOUNTAINS[this.viewedId] ? 0 : 40); i++) {
      const { position } = this.camera ? this.camera.poseOf(free) : orbitPose(free);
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
    // Cesium would then draw near and far apart, split 100 m away, which leaves a dark line across the ground: one range for all.
    const frustum = this.viewer.camera.frustum as unknown as { near: number };
    if (this.logDepth === null && on) {
      this.logDepth = { log: scene.logarithmicDepthBuffer, near: frustum.near, ratio: scene.farToNearRatio };
      scene.logarithmicDepthBuffer = false; frustum.near = CITY_NEAR_M; scene.farToNearRatio = CITY_FAR_TO_NEAR;
    } else if (this.logDepth !== null && !on) {
      scene.logarithmicDepthBuffer = this.logDepth.log; frustum.near = this.logDepth.near; scene.farToNearRatio = this.logDepth.ratio;
      this.logDepth = null;
    }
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
  private useShadows(on: boolean, standing = false): void {
    // Not at a launch site, where what throws the shadow takes off.
    if ((on && standing) !== (this.steady !== null)) { this.steady?.dispose(); this.steady = on && standing ? new SteadyShadows(this.viewer) : null; }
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
    this.hush();
    this.removers.splice(0).forEach(remove => remove());
    if (!this.viewer.isDestroyed()) {
      this.useLight(null);
      this.useShadows(false);
      this.useLens(false);
      this.useScenery(false);
      this.walk?.dispose();
      this.camera?.dispose();
      if (this.camera) Object.assign(this.viewer.scene.screenSpaceCameraController, { enableInputs: true, enableCollisionDetection: true });
      this.scenery?.dispose();
      this.viewer.scene.requestRender();
    }
    this.pacer?.dispose();
    this.photo?.dispose();
    this.film?.dispose();
    this.film = null;
    this.photo = null;
    this.pacer = null;
    this.camera = null;
    this.walk = null;
    setWalking(false);
    this.scenery = null;
    this.arrived = false;
    this.guided = false;
    this.veil?.dispose();
    this.veil = null;
    this.viewedId = null;
    if (this.lightBefore && light === "night") light = this.lightBefore;
    this.lightBefore = null;
    if (this.weatherBefore && weather === "clear") weather = this.weatherBefore;
    this.weatherBefore = null;
    setViewing(false);
    publish("idle");
  }

  dispose(): void {
    this.disposed = true;
    this.hide();
  }
}
