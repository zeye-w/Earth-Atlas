import {
  Cartesian3, Cartographic, Cesium3DTileset, CesiumTerrainProvider, DirectionalLight,
  Ellipsoid, ImageryLayer, IonImageryProvider, IonResource, Matrix3, Matrix4,
  Rectangle, Simon1994PlanetaryPositions, Transforms,
  sampleTerrainMostDetailed, type CustomShader, type Light, type Viewer,
  type SkyBox,
} from "cesium";
import { currentRenderQuality } from "../performance.ts";
import { setCityFocus } from "../layerPause.ts";
import { CITY_START, CityCamera, type CityOrbit } from "./cityCamera.ts";
import { cityShader, cityStyle } from "./cityFacade.ts";
import { roofLookup } from "./cityPlan.ts";
import { skipBlending } from "./cityBlending.ts";
import { FramePacer } from "./framePacer.ts";
import { CityScenery } from "./cityScenery.ts";

const ECO_SCREEN_ERROR = 24;
/** The city view draws buildings only this far from its centre (metres). */
const CITY_RADIUS_M = 3_000;
/** The point looked at stays within this part of the buildings' radius. */
const CAMERA_REACH = 0.8;
/** Below this height the city's own ground and sky stand in for the globe. */
const SCENERY_HEIGHT_M = 9_000;
/** Shadows reach this far from the camera (metres). */
const SHADOW_DISTANCE_M = 5_000;

interface Site { longitude: number; latitude: number }
/** `id` names the ground plan in public/data/cities/. */
export interface CitySite extends Site { id: string }
export type CityStatus = "disabled" | "idle" | "loading" | "ready" | "failed";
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
function setViewing(next: boolean) { viewing = next; setCityFocus(next); }
export const isCityViewing = () => viewing;

/** Where the "day" light travels: from the south-west, 45 degrees up, so the walls facing the camera are lit. */
export function dayLightDirection(site: Site): Cartesian3 {
  const frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
  const local = Cartesian3.normalize(new Cartesian3(0.6, 0.8, -1), new Cartesian3());
  return Matrix4.multiplyByPointAsVector(frame, local, new Cartesian3());
}

/** How long an ion asset's address is reused; its access token lasts an hour. */
const ION_REUSE_MS = 30 * 60_000;
const ionAssets = new Map<number, { time: number; resource: Promise<IonResource> }>();
function ionAsset(id: number, accessToken: string): Promise<IonResource> {
  const known = ionAssets.get(id);
  if (known && Date.now() - known.time < ION_REUSE_MS) return known.resource;
  const resource = IonResource.fromAssetId(id, { accessToken });
  ionAssets.set(id, { time: Date.now(), resource });
  resource.catch(() => ionAssets.delete(id));
  return resource;
}

const heights = new Map<string, number>();
/** Terrain height at the site (metres), 0 when unavailable: buildings then keep their source altitude. */
async function siteHeight(site: Site, accessToken: string): Promise<number> {
  const key = site.longitude.toFixed(4) + "," + site.latitude.toFixed(4);
  const known = heights.get(key);
  if (known !== undefined) return known;
  try {
    const terrain = await CesiumTerrainProvider.fromUrl(await ionAsset(1, accessToken));
    const [position] = await sampleTerrainMostDetailed(terrain, [Cartographic.fromDegrees(site.longitude, site.latitude)]);
    if (!Number.isFinite(position.height)) throw new Error("No height");
    heights.set(key, position.height);
    return position.height;
  } catch {
    // Do not log resource errors: their URLs can contain the access token.
    console.warn("City terrain sampling failed; buildings retain their source altitude.");
    return 0;
  }
}

const cityToken = () => import.meta.env?.VITE_CESIUM_ION_TOKEN?.trim() as string | undefined;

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

export function canLoadCity(token: string | undefined): boolean {
  return Boolean(token?.trim());
}
export function retainCity(height: number, running: boolean): boolean {
  return running || !Number.isFinite(height) || height <= 15_000;
}
/** ECEF translation along the site's ellipsoid normal, not the global Z axis. */
export function terrainShift(site: Site, height: number): Matrix4 {
  if (!Number.isFinite(height)) return Matrix4.clone(Matrix4.IDENTITY);
  const normal = Ellipsoid.WGS84.geodeticSurfaceNormalCartographic(
    Cartographic.fromDegrees(site.longitude, site.latitude), new Cartesian3(),
  );
  return Matrix4.fromTranslation(Cartesian3.multiplyByScalar(normal, -height, normal));
}

/** Optional local backdrop. Never changes the viewer's terrain or global ion token. */
export class CityContext {
  private viewer: Viewer;
  private generation = 0;
  private disposed = false;
  private tileset: Cesium3DTileset | null = null;
  private imagery: ImageryLayer | null = null;
  private shader: CustomShader | null = null;
  private removers: Array<() => void> = [];
  private realLight: Light | null = null;
  private shadowsOn = false;
  private camera: CityCamera | null = null;
  private scenery: CityScenery | null = null;
  private sceneryOn = false;
  private pacer: FramePacer | null = null;
  private readonly hiddenSkies: SkyBox[] = [];
  private airShown = true;
  private arrived = false;
  private viewedId: string | null = null;
  private lightBefore: CityLight | null = null;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    publish(canLoadCity(import.meta.env?.VITE_CESIUM_ION_TOKEN) ? "idle" : "disabled");
  }

  /**
   * The backdrop of a show: buildings on the globe with detailed imagery around them.
   * `clearRadius` (metres) hides buildings around the site, e.g. where a launch complex stands.
   */
  async show(site: Site, clearRadius = 0): Promise<void> {
    this.hide();
    const accessToken = cityToken();
    if (this.disposed || this.viewer.isDestroyed() || !canLoadCity(accessToken)) return;
    const active = this.begin(false);
    const [buildings, imagery] = await Promise.allSettled([this.loadBuildings(site, accessToken!, active), IonImageryProvider.fromAssetId(2, { accessToken })]);
    const tileset = buildings.status === "fulfilled" ? buildings.value : null;
    if (!active() || !tileset || imagery.status !== "fulfilled") {
      if (tileset && !tileset.isDestroyed()) tileset.destroy();
      if (active()) publish("failed");
      return;
    }
    try {
      const { up, shader } = this.dress(tileset, site, clearRadius);
      // Keep the provider's actual ion/Bing attribution, but display it in
      // Cesium's on-screen credit row rather than only the credits popup.
      const provider = imagery.value;
      if (provider.credit) provider.credit.showOnScreen = true;
      const getTileCredits = provider.getTileCredits.bind(provider);
      provider.getTileCredits = (x, y, level) => {
        const credits = getTileCredits(x, y, level);
        credits?.forEach(credit => { credit.showOnScreen = true; });
        return credits;
      };
      // Limit high-resolution imagery to the neighbourhood; leave global layers alone.
      this.imagery = new ImageryLayer(provider, {
        rectangle: Rectangle.fromDegrees(site.longitude - 0.04, Math.max(-90, site.latitude - 0.04), site.longitude + 0.04, Math.min(90, site.latitude + 0.04)),
      });
      this.viewer.imageryLayers.add(this.imagery);
      this.eachFrame(active, () => {
        tileset.maximumScreenSpaceError = this.screenError();
        const sun = this.sunDirection();
        shader.setUniform("u_sun", sun);
        shader.setUniform("u_night", nightAt(Cartesian3.dot(sun, up)));
        if (status === "loading" && tileset.tilesLoaded) publish("ready");
      });
    } catch {
      this.fail(tileset);
    }
  }

  /**
   * The city by itself, all from one plan (cityScenery.ts): buildings, a drawn
   * ground and a drawn sky, with its own camera handling. Loads during the
   * flight there; `arrive` hands the camera over.
   */
  view(site: CitySite, start: CityOrbit = CITY_START): void {
    this.hide();
    if (this.disposed || this.viewer.isDestroyed()) return;
    this.viewedId = site.id;
    const active = this.begin(true);
    const small = window.innerWidth < 760;
    const frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
    const camera = this.camera = new CityCamera(this.viewer, frame, CITY_RADIUS_M * CAMERA_REACH, start);
    const toSite = Matrix4.inverseTransformation(frame, new Matrix4());
    const dayLight = new DirectionalLight({ direction: dayLightDirection(site), intensity: 2 });
    const daySun = Cartesian3.negate(dayLight.direction, new Cartesian3());
    this.pacer = new FramePacer(this.viewer);
    let grounded = false;
    const scenery = this.scenery = new CityScenery(this.viewer, frame, {
      url: planUrl(site.id), trees: small ? 5_000 : 14_000, textureSize: small ? 2048 : 4096, detailSize: small ? 1536 : 3072, reach: CITY_RADIUS_M,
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
      const holding = this.arrived && !flying && near;
      camera.setActive(holding);
      if (holding) scene.screenSpaceCameraController.enableInputs = false;
      this.useScenery(near);
      if (this.pacer) this.pacer.measuring = holding && status === "ready";
      const day = light === "day";
      this.useLight(day && near ? dayLight : null);
      if (near) {
        const sun = day ? daySun : this.sunDirection(), local = Matrix4.multiplyByPointAsVector(toSite, sun, new Cartesian3());
        const night = day ? 0 : light === "night" ? 1 : nightAt(local.z);
        // Real shadows, on each other too, only where the graphics card has room; painted ones on the ground otherwise.
        const cast = currentRenderQuality() === "high";
        this.useShadows(cast && night < 1);
        scenery.setSun(sun, night);
        scenery.setFocus(camera.view.east, camera.view.north, camera.view.distance);
        scenery.setShadow(cast || night === 1 ? null : shadowReach(local));
      } else this.useShadows(false);
      if (status === "loading" && holding && grounded && scenery.complete) publish("ready");
    });
  }

  /** The flight to the city has ended: its own camera handling takes over. */
  arrive(): void {
    this.arrived = true;
    if (!this.viewer.isDestroyed()) this.viewer.scene.requestRender();
  }

  /** The city open and under the visitor's hand, or null. */
  get open(): string | null { return this.arrived && this.sceneryOn ? this.viewedId : null; }

  /** Night for a show; the light chosen before comes back when the city is left. */
  darken(): void {
    if (light === "night") return;
    this.lightBefore = light;
    setCityLight("night");
  }

  /** Turns the open city's camera to another view. */
  look(orbit: CityOrbit): void { this.camera?.glide(orbit); }

  /** Light of a firework on the city: metres in its frame, and a colour (black for none). */
  lightUp(at: Cartesian3, color: Cartesian3): void { this.scenery?.setBurst(at, color); }

  /** Common start: returns whether this load is still the wanted one. */
  private begin(view: boolean): () => boolean {
    const generation = this.generation;
    setViewing(view);
    publish("loading");
    return () => !this.disposed && !this.viewer.isDestroyed() && generation === this.generation;
  }

  private fail(tileset: Cesium3DTileset): void {
    this.hide();
    if (!tileset.isDestroyed()) tileset.destroy();
    publish("failed");
  }

  private eachFrame(active: () => boolean, update: () => void): void {
    this.removers.push(this.viewer.scene.preRender.addEventListener(() => { if (active()) update(); }));
    this.viewer.scene.requestRender();
  }

  private async loadBuildings(site: Site, accessToken: string, active: () => boolean): Promise<Cesium3DTileset | null> {
    const [resource, height] = await Promise.all([ionAsset(96188, accessToken), siteHeight(site, accessToken)]);
    if (!active()) return null;
    return Cesium3DTileset.fromUrl(resource, {
      modelMatrix: terrainShift(site, height),
      maximumScreenSpaceError: this.screenError(), cacheBytes: 256 * 1024 * 1024,
      maximumCacheOverflowBytes: 64 * 1024 * 1024, preloadFlightDestinations: false,
      preloadWhenHidden: false, showCreditsOnScreen: true, enableShowOutline: false,
    });
  }

  /** Facades and tints on a loaded tileset, which joins the scene. */
  private dress(tileset: Cesium3DTileset, site: Site, clearRadius: number): { up: Cartesian3; shader: CustomShader } {
    const up = Ellipsoid.WGS84.geodeticSurfaceNormalCartographic(Cartographic.fromDegrees(site.longitude, site.latitude), new Cartesian3());
    const shader = this.shader = cityShader(up);
    tileset.customShader = shader;
    tileset.style = cityStyle(site, clearRadius);
    this.tileset = this.viewer.scene.primitives.add(tileset);
    return { up, shader };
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

  private screenError(): number {
    return currentRenderQuality() === "eco" ? ECO_SCREEN_ERROR : 16;
  }

  hide(): void {
    this.generation++;
    this.removers.splice(0).forEach(remove => remove());
    if (!this.viewer.isDestroyed()) {
      this.useLight(null);
      this.useShadows(false);
      this.useScenery(false);
      this.camera?.dispose();
      if (this.camera) this.viewer.scene.screenSpaceCameraController.enableInputs = true;
      this.scenery?.dispose();
      if (this.tileset) this.viewer.scene.primitives.remove(this.tileset);
      if (this.imagery) this.viewer.imageryLayers.remove(this.imagery, true);
      this.viewer.scene.requestRender();
    }
    this.pacer?.dispose();
    this.pacer = null;
    this.camera = null;
    this.scenery = null;
    this.arrived = false;
    this.viewedId = null;
    if (this.lightBefore && light === "night") light = this.lightBefore;
    this.lightBefore = null;
    this.tileset = null;
    this.imagery = null;
    if (this.shader && !this.shader.isDestroyed()) this.shader.destroy();
    this.shader = null;
    setViewing(false);
    publish(canLoadCity(cityToken()) ? "idle" : "disabled");
  }

  dispose(): void {
    this.disposed = true;
    this.hide();
  }
}
