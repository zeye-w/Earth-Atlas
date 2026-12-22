import {
  Cartesian3, Cartographic, Cesium3DTileset, CesiumTerrainProvider, ClippingPlane, ClippingPlaneCollection, DirectionalLight,
  Ellipsoid, ImageryLayer, IonImageryProvider, IonResource, Matrix3, Matrix4,
  Rectangle, Simon1994PlanetaryPositions, Transforms,
  sampleTerrainMostDetailed, type CustomShader, type Light, type Viewer,
} from "cesium";
import { RENDER_PROFILES } from "../performance.ts";
import { setCityFocus } from "../layerPause.ts";
import { cityShader, cityStyle } from "./cityFacade.ts";

/** Slow connections: stop saying "loading" after this, whatever is still streaming. */
const SETTLE_MS = 45_000;

const ECO_SCREEN_ERROR = 32;
/**
 * The city view draws buildings only this far from its centre (metres; less in
 * the power-saving quality). Tiles wholly outside are never requested.
 */
export const CITY_RADIUS_M = 3_000;
export const CITY_RADIUS_ECO_M = 2_000;
/** Buildings straddle the limit: the style hides whole ones by their centre, the planes stand this much farther out. */
const CITY_RADIUS_MARGIN_M = 300;
/** How far the camera may go past the buildings' limit, and how high (metres). */
const CAMERA_MARGIN_M = 800;
export const CAMERA_MAX_HEIGHT_M = 2_500;
/** Shadows reach this far from the camera (metres). */
const SHADOW_DISTANCE_M = 5_000;

interface Site { longitude: number; latitude: number }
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

/**
 * The nearest allowed camera position, or null when it is already allowed:
 * within `reach` of the site, below the ceiling, and not so far along its own
 * view that the city lies behind it (one drag from high up spans kilometres).
 * `position` and the unit vector `direction` are east, north, up from the site.
 */
export function clampToCity(position: Cartesian3, direction: Cartesian3, reach: number): Cartesian3 | null {
  let { x, y } = position;
  // Looking level, the camera stops 40% of the way past the centre; looking straight down, anywhere goes.
  const level = Math.hypot(direction.x, direction.y);
  if (level > 0.01) {
    const forward = [direction.x / level, direction.y / level];
    const beyond = x * forward[0] + y * forward[1] - reach * (1 - 0.6 * level);
    if (beyond > 0) { x -= beyond * forward[0]; y -= beyond * forward[1]; }
  }
  const scale = Math.min(1, reach / Math.max(1, Math.hypot(x, y)));
  const held = new Cartesian3(x * scale, y * scale, Math.min(position.z, CAMERA_MAX_HEIGHT_M));
  return Cartesian3.equalsEpsilon(held, position, 0, 0.01) ? null : held;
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

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    publish(canLoadCity(import.meta.env?.VITE_CESIUM_ION_TOKEN) ? "idle" : "disabled");
  }

  /**
   * `clearRadius` (metres) hides buildings around the site, e.g. where a launch complex stands;
   * `imagerySpan` (degrees) is how far the detailed imagery reaches from it;
   * `view` marks the city view, which may use the "day" light (shows keep the real one).
   */
  async show(site: Site, clearRadius = 0, imagerySpan = 0.04, view = false): Promise<void> {
    this.hide();
    const accessToken = import.meta.env?.VITE_CESIUM_ION_TOKEN?.trim();
    if (this.disposed || this.viewer.isDestroyed() || !canLoadCity(accessToken)) return;
    const generation = this.generation;
    const active = () => !this.disposed && !this.viewer.isDestroyed() && generation === this.generation;
    setViewing(view);
    publish("loading");
    // Keep soft terrain failure separate from imagery/building load failure.
    const sampleHeight = async () => {
      try {
        const terrainResource = await IonResource.fromAssetId(1, { accessToken });
        if (!active()) return 0;
        const terrain = await CesiumTerrainProvider.fromUrl(terrainResource);
        if (!active()) return 0;
        const [position] = await sampleTerrainMostDetailed(terrain, [Cartographic.fromDegrees(site.longitude, site.latitude)]);
        if (!Number.isFinite(position.height)) throw new Error("No height");
        return position.height;
      } catch {
        // Do not log resource errors: their URLs can contain the access token.
        if (active()) console.warn("City terrain sampling failed; buildings retain their source altitude.");
        return 0;
      }
    };
    const loadBuildings = async () => {
      const resource = await IonResource.fromAssetId(96188, { accessToken });
      if (!active()) return null;
      return Cesium3DTileset.fromUrl(resource, {
        maximumScreenSpaceError: this.screenError(), cacheBytes: 256 * 1024 * 1024,
        maximumCacheOverflowBytes: 0, preloadFlightDestinations: false,
        preloadWhenHidden: false, showCreditsOnScreen: true, enableShowOutline: false,
      });
    };
    const [buildings, imagery, terrain] = await Promise.allSettled([
      loadBuildings(), IonImageryProvider.fromAssetId(2, { accessToken }), sampleHeight(),
    ]);
    const tileset = buildings.status === "fulfilled" ? buildings.value : null;
    if (!active() || !tileset || imagery.status !== "fulfilled") {
      if (tileset && !tileset.isDestroyed()) tileset.destroy();
      if (active()) publish("failed");
      return;
    }
    try {
      tileset.modelMatrix = terrainShift(site, terrain.status === "fulfilled" ? terrain.value : 0);
      const up = Ellipsoid.WGS84.geodeticSurfaceNormalCartographic(Cartographic.fromDegrees(site.longitude, site.latitude), new Cartesian3());
      this.shader = cityShader(up);
      tileset.customShader = this.shader;
      const radius = view ? (this.screenError() < ECO_SCREEN_ERROR ? CITY_RADIUS_M : CITY_RADIUS_ECO_M) : 0;
      tileset.style = cityStyle(site, clearRadius, radius);
      const siteFrame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.longitude, site.latitude));
      if (view) {
        // Clipping planes live in the tileset's own frame (not in Cesium's types;
        // tests/cityFacade.test.mjs checks it is there): bring them to the site.
        const toTileset = Matrix4.inverse((tileset as unknown as { clippingPlanesOriginMatrix: Matrix4 }).clippingPlanesOriginMatrix, new Matrix4());
        tileset.clippingPlanes = new ClippingPlaneCollection({
          planes: boundaryPlanes(radius + CITY_RADIUS_MARGIN_M), unionClippingRegions: true,
          modelMatrix: Matrix4.multiply(toTileset, siteFrame, new Matrix4()),
        });
      }
      this.tileset = this.viewer.scene.primitives.add(tileset);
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
        rectangle: Rectangle.fromDegrees(site.longitude - imagerySpan, Math.max(-90, site.latitude - imagerySpan), site.longitude + imagerySpan, Math.min(90, site.latitude + imagerySpan)),
      });
      this.viewer.imageryLayers.add(this.imagery);
      // "Ready" once the buildings in view are there, not when the first request
      // starts; a few failed tiles do not make the city a failure.
      let loaded = 0, failures = 0;
      const settle = () => { if (active() && status === "loading") publish(loaded === 0 && failures > 0 ? "failed" : "ready"); };
      const timer = window.setTimeout(settle, SETTLE_MS);
      this.removers.push(
        tileset.tileLoad.addEventListener(() => { loaded++; }),
        tileset.tileFailed.addEventListener(() => { failures++; }),
        tileset.initialTilesLoaded.addEventListener(settle),
        () => window.clearTimeout(timer),
        subscribeCityStatus(() => { if (active()) this.viewer.scene.requestRender(); }),
      );
      const dayLight = view ? new DirectionalLight({ direction: dayLightDirection(site), intensity: 2 }) : null;
      const update = () => {
        if (!active()) return;
        tileset.maximumScreenSpaceError = this.screenError();
        // Only near the ground: from higher up the globe shows the real day and night.
        const day = dayLight !== null && light === "day" && retainCity(this.viewer.camera.positionCartographic.height, false);
        this.useLight(day ? dayLight : null);
        if (view) {
          this.useShadows(this.screenError() < ECO_SCREEN_ERROR);
          this.holdCamera(siteFrame, radius + CAMERA_MARGIN_M);
        }
        if (day) { this.shader?.setUniform("u_night", 0); return; }
        const time = this.viewer.clock.currentTime;
        const sun = Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time);
        const rotation = Transforms.computeIcrfToFixedMatrix(time) ?? Transforms.computeTemeToPseudoFixedMatrix(time);
        Matrix3.multiplyByVector(rotation, sun, sun);
        Cartesian3.normalize(sun, sun);
        this.shader?.setUniform("u_night", Cartesian3.dot(sun, up) < 0 ? 1 : 0);
      };
      this.removers.push(this.viewer.scene.preRender.addEventListener(update));
      update();
      this.viewer.scene.requestRender();
    } catch {
      this.hide();
      if (!tileset.isDestroyed()) tileset.destroy();
      setViewing(view);
      publish("failed");
    }
  }

  /** Keeps the camera around the city while the user moves it; flights (leaving, or to elsewhere) pass. */
  private holdCamera(siteFrame: Matrix4, reach: number): void {
    const { camera } = this.viewer;
    // `_currentFlight` is not in Cesium's types; tests/cityFacade.test.mjs checks it is there.
    if ((camera as unknown as { _currentFlight?: unknown })._currentFlight || this.viewer.trackedEntity) return;
    // A flight that has just ended far away: the city is about to be hidden.
    if (!retainCity(camera.positionCartographic.height, false)) return;
    const toSite = Matrix4.inverseTransformation(siteFrame, new Matrix4());
    const held = clampToCity(Matrix4.multiplyByPoint(toSite, camera.positionWC, new Cartesian3()),
      Matrix4.multiplyByPointAsVector(toSite, camera.directionWC, new Cartesian3()), reach);
    if (held) Matrix4.multiplyByPoint(siteFrame, held, camera.position);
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

  /** The buildings' shadows on the ground and each other; not in the power-saving quality. */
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
    // useRenderQuality applies this stable frame budget from performance.ts;
    // unlike globe SSE it does not change temporarily during camera movement.
    return this.viewer.targetFrameRate <= RENDER_PROFILES.eco.targetFrameRate ? ECO_SCREEN_ERROR : 16;
  }

  hide(): void {
    this.generation++;
    this.removers.splice(0).forEach(remove => remove());
    if (!this.viewer.isDestroyed()) {
      this.useLight(null);
      this.useShadows(false);
      if (this.tileset) this.viewer.scene.primitives.remove(this.tileset);
      if (this.imagery) this.viewer.imageryLayers.remove(this.imagery, true);
      this.viewer.scene.requestRender();
    }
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
