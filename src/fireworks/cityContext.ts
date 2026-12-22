import {
  Cartesian3, Cartographic, Cesium3DTileset, CesiumTerrainProvider, ClippingPlane, ClippingPlaneCollection, DirectionalLight,
  Ellipsoid, ImageryLayer, IonImageryProvider, IonResource, Matrix3, Matrix4,
  Rectangle, Simon1994PlanetaryPositions, Transforms,
  sampleTerrainMostDetailed, type CustomShader, type Light, type Viewer,
} from "cesium";
import { currentRenderQuality } from "../performance.ts";
import { setCityFocus } from "../layerPause.ts";
import { CityCamera } from "./cityCamera.ts";
import { cityShader, cityStyle } from "./cityFacade.ts";
import { loadCityPlan, roofHeights } from "./cityPlan.ts";
import { CityScenery } from "./cityScenery.ts";

/** Slow connections: stop saying "loading" after this, whatever is still streaming. */
const SETTLE_MS = 45_000;

const ECO_SCREEN_ERROR = 24;
/**
 * The city view draws buildings only this far from its centre (metres; less in
 * the power-saving quality). Tiles wholly outside are never requested.
 */
export const CITY_RADIUS_M = 3_000;
export const CITY_RADIUS_ECO_M = 2_400;
/** Buildings straddle the limit: the style hides whole ones by their centre, the planes stand this much farther out. */
const CITY_RADIUS_MARGIN_M = 300;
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

/** The city view's light: "day" is an illustrative afternoon sun, "live" the real one at the scene's time. */
export type CityLight = "day" | "live";
export const CITY_LIGHTS: readonly CityLight[] = ["day", "live"];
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

/** Vertical planes in an octagon around the site (east-north-up frame), keeping what is inside. */
export function boundaryPlanes(radius: number): ClippingPlane[] {
  return Array.from({ length: 8 }, (_, i) => {
    const angle = i * Math.PI / 4;
    return new ClippingPlane(new Cartesian3(-Math.cos(angle), -Math.sin(angle), 0), radius);
  });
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

/** Looks up where the buildings are before a city is picked, so that its flight starts with them streaming. */
export function prepareCities(): void {
  const token = cityToken();
  if (!canLoadCity(token)) return;
  void ionAsset(96188, token!).catch(() => {});
  void ionAsset(1, token!).catch(() => {});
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
  private airShown = true;
  private arrived = false;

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
      const { up, shader } = this.dress(tileset, site, clearRadius, 0);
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
      this.fail(tileset, false);
    }
  }

  /**
   * The city by itself: buildings within a boundary, on a drawn ground under a
   * drawn sky, with its own camera handling. Starts loading at once, during the
   * flight there; `arrive` hands the camera over.
   */
  async view(site: CitySite): Promise<void> {
    this.hide();
    const accessToken = cityToken();
    if (this.disposed || this.viewer.isDestroyed() || !canLoadCity(accessToken)) return;
    const active = this.begin(true);
    const eco = currentRenderQuality() === "eco", radius = eco ? CITY_RADIUS_ECO_M : CITY_RADIUS_M;
    const frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
    const camera = this.camera = new CityCamera(this.viewer, frame, radius * CAMERA_REACH);
    let tileset: Cesium3DTileset | null = null;
    const started = performance.now();
    let loads = 0, failures = 0, frames = 0;
    this.removers.push(subscribeCityStatus(() => { if (active()) this.viewer.scene.requestRender(); }));
    const toSite = Matrix4.inverseTransformation(frame, new Matrix4());
    const origin = Matrix4.getTranslation(frame, new Cartesian3()), eyeOrigin = new Cartesian3();
    const dayLight = new DirectionalLight({ direction: dayLightDirection(site), intensity: 2 });
    const daySun = Cartesian3.negate(dayLight.direction, new Cartesian3());
    this.eachFrame(active, () => {
      const { scene } = this.viewer;
      // `_currentFlight` is not in Cesium's types; tests/cityFacade.test.mjs checks it is there.
      const flying = Boolean((this.viewer.camera as unknown as { _currentFlight?: unknown })._currentFlight || this.viewer.trackedEntity);
      const near = this.viewer.camera.positionCartographic.height < SCENERY_HEIGHT_M;
      const holding = this.arrived && !flying && near;
      camera.setActive(holding);
      if (holding) scene.screenSpaceCameraController.enableInputs = false;
      this.useScenery(near && this.scenery !== null);
      const day = light === "day";
      this.useLight(day && near ? dayLight : null);
      const sun = day ? daySun : this.sunDirection(), local = Matrix4.multiplyByPointAsVector(toSite, sun, new Cartesian3());
      const night = day ? 0 : nightAt(local.z);
      // Real shadows, on each other too, only where the graphics card has room; painted ones on the ground otherwise.
      const cast = near && currentRenderQuality() === "high";
      this.useShadows(cast && night < 1);
      if (near) { this.scenery?.setNight(night); this.scenery?.setShadow(cast ? null : shadowReach(local)); }
      if (!tileset || !this.shader) return;
      tileset.maximumScreenSpaceError = this.screenError();
      this.shader.setUniform("u_sun", sun);
      this.shader.setUniform("u_night", night);
      this.shader.setUniform("u_haze", near ? 1 : 0);
      this.shader.setUniform("u_siteEye", Matrix4.multiplyByPoint(this.viewer.camera.viewMatrix, origin, eyeOrigin));
      // Ready once the buildings in view are there; on a slow line, say so after a while whatever still streams.
      if (status !== "loading" || !holding || !this.scenery) return;
      frames = tileset.tilesLoaded ? frames + 1 : 0;
      if (frames > 2 || performance.now() - started > SETTLE_MS) publish(loads === 0 && failures > 0 ? "failed" : "ready");
      else scene.requestRender();
    });
    const plan = loadCityPlan(site.id).catch((error: unknown) => { console.warn("City ground plan unavailable; plain ground.", String(error)); return null; });
    void plan.then((ground) => {
      if (!active()) return;
      this.scenery = new CityScenery(this.viewer, frame, ground, { trees: eco ? 4_000 : 12_000, textureSize: eco && window.innerWidth < 760 ? 2048 : 4096, reach: radius });
      if (ground) camera.setRoofs(roofHeights(ground));
      this.viewer.scene.requestRender();
    });
    try {
      const loaded = await this.loadBuildings(site, accessToken!, active);
      if (!active() || !loaded) { if (loaded && !loaded.isDestroyed()) loaded.destroy(); return; }
      loaded.tileLoad.addEventListener(() => { loads++; });
      loaded.tileFailed.addEventListener(() => { failures++; });
      this.dress(loaded, site, 0, radius);
      // Clipping planes live in the tileset's own frame (not in Cesium's types;
      // tests/cityFacade.test.mjs checks it is there): bring them to the site.
      const toTileset = Matrix4.inverse((loaded as unknown as { clippingPlanesOriginMatrix: Matrix4 }).clippingPlanesOriginMatrix, new Matrix4());
      loaded.clippingPlanes = new ClippingPlaneCollection({
        planes: boundaryPlanes(radius + CITY_RADIUS_MARGIN_M), unionClippingRegions: true,
        modelMatrix: Matrix4.multiply(toTileset, frame, new Matrix4()),
      });
      tileset = loaded;
      this.viewer.scene.requestRender();
    } catch {
      if (active()) publish("failed");
    }
  }

  /** The flight to the city has ended: its own camera handling takes over. */
  arrive(): void {
    this.arrived = true;
    if (!this.viewer.isDestroyed()) this.viewer.scene.requestRender();
  }

  /** Common start: returns whether this load is still the wanted one. */
  private begin(view: boolean): () => boolean {
    const generation = this.generation;
    setViewing(view);
    publish("loading");
    return () => !this.disposed && !this.viewer.isDestroyed() && generation === this.generation;
  }

  private fail(tileset: Cesium3DTileset, view: boolean): void {
    this.hide();
    if (!tileset.isDestroyed()) tileset.destroy();
    setViewing(view);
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
      maximumCacheOverflowBytes: 64 * 1024 * 1024, preloadFlightDestinations: true,
      // The whole city is in view most of the time: no waiting for its edges.
      foveatedScreenSpaceError: false,
      preloadWhenHidden: false, showCreditsOnScreen: true, enableShowOutline: false,
    });
  }

  /** Facades, tints and limits on a loaded tileset, which joins the scene. */
  private dress(tileset: Cesium3DTileset, site: Site, clearRadius: number, radius: number): { up: Cartesian3; shader: CustomShader } {
    const up = Ellipsoid.WGS84.geodeticSurfaceNormalCartographic(Cartographic.fromDegrees(site.longitude, site.latitude), new Cartesian3());
    const shader = this.shader = cityShader(up);
    tileset.customShader = shader;
    tileset.style = cityStyle(site, clearRadius, radius);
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

  /** The city's ground and sky instead of the globe and its air. */
  private useScenery(on: boolean): void {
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
    this.camera = null;
    this.scenery = null;
    this.arrived = false;
    this.tileset = null;
    this.imagery = null;
    if (this.shader && !this.shader.isDestroyed()) this.shader.destroy();
    this.shader = null;
    setViewing(false);
    if (status !== "disabled") publish("idle");
  }

  dispose(): void {
    this.disposed = true;
    this.hide();
  }
}
