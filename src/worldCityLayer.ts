import {
  Cartesian2, Cartesian3, Cartographic, Credit, EllipsoidSurfaceAppearance, GeometryInstance,
  JulianDate, Material, Matrix3, Primitive, RectangleGeometry, Simon1994PlanetaryPositions,
  Transforms, WebMercatorTilingScheme, type Viewer,
} from "cesium";
import { CityBuildings } from "./fireworks/cityBuildings";
import { Texture } from "./fireworks/cityTerrain";
import { currentRenderQuality } from "./performance";
import { cityBudget, cityLight, cityTiles, tileCentre, type Tile } from "./worldBuildings";
import type { CityPacket } from "./worldCityWorker";

const scheme = new WebMercatorTilingScheme();
function mount(viewer: Viewer, packet: CityPacket) {
  const {scene} = viewer, {tile, chunks, map, heights} = packet;
  const {lat,lon,half} = tileCentre(tile);
  const origin = Cartesian3.fromRadians(lon,lat);
  const up = Cartesian3.fromRadians(lon,lat,1);
  Cartesian3.subtract(up,origin,up);
  const buildings = new CityBuildings(chunks,Transforms.eastNorthUpToFixedFrame(origin));
  buildings.half = half;
  buildings.march = false;
  const context = (scene as unknown as {context: unknown}).context;
  const upload = (source: ImageBitmap) => {
    const texture = new Texture({context,source,flipY:false});
    source.close();
    return texture;
  };
  const bytes = map.width*map.height*4 + (heights ? heights.width*heights.height*4 : 0)
    + chunks.reduce((sum,c) => sum+c.vertices.byteLength+c.indices.byteLength,0);
  const roofs = heights ? upload(heights) : null;
  buildings.heights = roofs;
  const material = new Material({translucent:false,fabric:{
    type:"AtlasWorldStreets", uniforms:{ sheet:Material.DefaultImageId, dark:0 },
    source:`czm_material czm_getMaterial(czm_materialInput inputData) {
      czm_material m = czm_getDefaultMaterial(inputData);
      vec3 base = texture(sheet, inputData.st).rgb;
      vec3 day = 1.0 - exp(-base * vec3(2.6,2.45,2.15));
      m.diffuse = mix(day,base * vec3(.33,.38,.5),dark);
      m.diffuse += dark * smoothstep(.34,.72,base.r) * vec3(.46,.29,.14);
      return m;
    }`,
  }});
  const sheet = upload(map);
  material.uniforms.sheet = sheet;
  const ground = new Primitive({
    geometryInstances:new GeometryInstance({geometry:new RectangleGeometry({
      rectangle:scheme.tileXYToRectangle(tile.x,tile.y,tile.z),vertexFormat:EllipsoidSurfaceAppearance.VERTEX_FORMAT,
      granularity:Math.PI/(2**tile.z*4),
    })}),
    appearance:new EllipsoidSurfaceAppearance({material,flat:true,translucent:false,aboveGround:true}),
    asynchronous:false,allowPicking:false,
  });
  scene.primitives.add(ground);
  scene.primitives.add(buildings);
  return {bytes, tile,
    show(value: boolean) { ground.show = buildings.show = value; },
    light(sun: Cartesian3, utc: number, altitude: number) {
      const l = cityLight(Cartesian3.dot(up,sun),utc+lon*12/Math.PI);
      Cartesian3.clone(sun, buildings.sun);
      buildings.air.x = l.dusk;
      buildings.air.w = altitude;
      buildings.occupancy.x = l.homes;
      buildings.occupancy.y = l.offices;
      material.uniforms.dark = buildings.night = l.night;
    },
    remove() {
      scene.primitives.remove(ground);
      scene.primitives.remove(buildings);
      if (!material.isDestroyed()) material.destroy();
      if (!sheet.isDestroyed()) sheet.destroy();
      if (roofs && !roofs.isDestroyed()) roofs.destroy();
    },
  };
}

export type WorldStatus = "far"|"loading"|"ready"|"failed"|"partial";
let status: WorldStatus = "far";
const listeners = new Set<() => void>();
export const worldStatus = () => status;
export function subscribeWorld(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
function publish(next: WorldStatus) {
  if (next !== status) { status = next; listeners.forEach(fn => fn()); }
}

export function streamBuildings(viewer: Viewer) {
  const {scene,camera} = viewer;
  const credit = new Credit('<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',true);
  const cache = new Map<string,ReturnType<typeof mount>>();
  const pending = new Map<string,AbortController>();
  const failed = new Map<string,number>();
  const sun = new Cartesian3(), last = new JulianDate();
  let worker: Worker | undefined, template = "", utc = 0, disposed = false;
  let wanted: Tile[] = [], budget = cityBudget(Infinity,currentRenderQuality());
  let retry = 0, signature = "";
  const sent = new Set<string>();
  const metadata = new AbortController();
  let discovering = false;
  function fail(key: string) {
    pending.delete(key);
    failed.set(key,Date.now()+20000);
    clearTimeout(retry);
    retry = window.setTimeout(() => { retry = 0; refresh(); },20500);
  }
  async function fetchTile(tile: Tile) {
    const controller = new AbortController();
    pending.set(tile.key,controller);
    try {
      const url = template.replace("{z}/{x}/{y}",tile.key);
      const response = await fetch(url,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
      if (!response.ok) throw Error();
      const bytes = await response.arrayBuffer();
      if (controller.signal.aborted) return;
      sent.add(tile.key);
      worker!.postMessage({tile,bytes,detail:tile.z===14 && currentRenderQuality()!=="eco"},[bytes]);
    } catch {
      if (!controller.signal.aborted) { fail(tile.key); pump(); }
    }
  }
  async function discover() {
    discovering = true;
    try {
      const response = await fetch("https://tiles.openfreemap.org/planet",{signal:AbortSignal.any([metadata.signal,AbortSignal.timeout(12000)])});
      const url = (await response.json()).tiles[0];
      if (disposed) return;
      if (typeof url !== "string" || !url.startsWith("https://tiles.openfreemap.org/") || !url.endsWith("/{z}/{x}/{y}.pbf")) throw Error();
      worker = new Worker(new URL("./worldCityWorker.ts",import.meta.url),{type:"module"});
      worker.onmessage = ({data}: MessageEvent<CityPacket & {error?: boolean}>) => {
        const key = data.tile.key;
        sent.delete(key); pending.delete(key);
        if (data.error) fail(key);
        else if (wanted.some(t => t.key===key)) {
          if (!cache.size) viewer.creditDisplay.addStaticCredit(credit);
          cache.set(key,mount(viewer,data));
          scene.requestRender();
        } else { data.map.close(); data.heights?.close(); }
        pump();
      };
      worker.onerror = () => {
        worker?.terminate(); worker = undefined; template = "";
        for (const c of pending.values()) c.abort();
        pending.clear(); sent.clear(); fail("source"); publish("failed");
      };
      template = url;
    } catch { if (!disposed) fail("source"); }
    discovering = false;
    if (!disposed) pump();
  }
  function pump() {
    if (disposed) return;
    if (!wanted.length) { publish("far"); return; }
    if (!template) {
      if (failed.has("source")) { publish("failed"); return; }
      publish("loading");
      if (!discovering) void discover();
      return;
    }
    let ready = 0, errors = 0, bytes = 0;
    const included = new Set<string>();
    for (const t of wanted) {
      const entry = cache.get(t.key);
      if (entry && (!ready || bytes + entry.bytes <= budget.bytes)) {
        included.add(t.key);
        ready++;
        bytes += entry.bytes;
      } else if (entry) {
        entry.remove();
        cache.delete(t.key);
        break;
      }
      else if (failed.has(t.key)) errors++;
      else if (pending.size<budget.parallel && !pending.has(t.key) && bytes<budget.bytes) void fetchTile(t);
    }
    // Keep the old resolution on screen until the centre has arrived.
    const switching = !cache.has(wanted[0].key) && !failed.has(wanted[0].key);
    for (const [key,entry] of [...cache].reverse()) {
      if (included.has(key)) continue;
      bytes += entry.bytes;
      if (bytes > budget.bytes || cache.size > budget.count*2) {
        entry.remove(); cache.delete(key);
      } else entry.show(switching && entry.tile.z!==budget.z);
    }
    publish(errors ? ready ? "partial" : "failed" : ready ? "ready" : "loading");
  }
  function refresh() {
    if (disposed || viewer.isDestroyed()) return;
    const height = camera.positionCartographic.height;
    budget = cityBudget(height,currentRenderQuality(),budget.z);
    const point = budget.count && camera.pickEllipsoid(new Cartesian2(scene.canvas.clientWidth/2,scene.canvas.clientHeight/2));
    const target = point ? Cartographic.fromCartesian(point) : camera.positionCartographic;
    wanted = cityTiles(target.longitude,target.latitude,budget.z,budget.count);
    let expired = false;
    for (const [key,until] of failed) if (until<=Date.now()) { failed.delete(key); expired = true; }
    const next = budget.count + ":" + wanted.map(t => t.key).join(",");
    if (!expired && next === signature) return;
    signature = next;
    for (const [key,c] of pending) if (!wanted.some(t => t.key===key) && !c.signal.aborted) {
      // A worker transfer cannot be cancelled. Keep its slot until its reply arrives.
      if (!sent.has(key)) { c.abort(); pending.delete(key); }
    }
    for (const t of wanted) {
      const entry = cache.get(t.key);
      if (entry) { cache.delete(t.key); cache.set(t.key,entry); entry.show(true); }
    }
    if (!wanted.length && cache.size) { viewer.creditDisplay.removeStaticCredit(credit); scene.requestRender(); for (const entry of cache.values()) entry.remove(); cache.clear(); }
    pump();
    if (wanted.length || cache.size) scene.requestRender();
  }
  const off = scene.preRender.addEventListener(() => {
    if (!cache.size) return;
    const time = viewer.clock.currentTime;
    if (Math.abs(JulianDate.secondsDifference(time,last))>=15) {
      JulianDate.clone(time,last);
      Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time,sun);
      Matrix3.multiplyByVector(Transforms.computeIcrfToFixedMatrix(time) ?? Transforms.computeTemeToPseudoFixedMatrix(time),sun,sun);
      Cartesian3.normalize(sun,sun);
      utc = (time.secondsOfDay-JulianDate.computeTaiMinusUtc(time))/3600+12;
    }
    for (const e of cache.values()) e.light(sun,utc,camera.positionCartographic.height);
  });
  const timer = window.setInterval(refresh,500);
  const stop = camera.moveEnd.addEventListener(refresh);
  refresh();
  return () => {
    disposed = true;
    off(); stop(); clearInterval(timer); clearTimeout(retry);
    metadata.abort(); worker?.terminate();
    for (const c of pending.values()) c.abort();
    if (!viewer.isDestroyed()) {
      viewer.creditDisplay.removeStaticCredit(credit);
      for (const entry of cache.values()) entry.remove();
      scene.requestRender();
    }
    publish("far");
  };
}
