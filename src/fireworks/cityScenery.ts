import {
  BoundingSphere, Cartesian3, Color, ComponentDatatype, Geometry, GeometryAttribute, GeometryAttributes, GeometryInstance, Material,
  MaterialAppearance, Matrix4, Primitive, PrimitiveType, ShadowMode, TextureMagnificationFilter, TextureMinificationFilter, type Viewer,
} from "cesium";
// @ts-expect-error -- exported by Cesium, not in its type definitions (see src/stars/cesiumRenderer.ts)
import { Sampler as CesiumSampler, Texture as CesiumTexture } from "cesium";
import { CityBuildings } from "./cityBuildings.ts";
import { CityStreets } from "./cityStreets.ts";
import { BURST_GLSL, HAZE_GLSL } from "./cityFacade.ts";
import { GROUND_COLOR, type PlanWindow, type Tree } from "./cityPlan.ts";
import type { PlanReply, PlanRequest } from "./cityPlanWorker.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const Texture = CesiumTexture as new (options: Record<string, unknown>) => { generateMipmap(): void; destroy(): void; isDestroyed(): boolean };
const Sampler = CesiumSampler as new (options: Record<string, unknown>) => unknown;

/** Half the ground sheet's side and the sky's radius: the sheet has faded into the haze well before it ends. */
const SHEET_M = 40_000;
const SKY_M = 45_000;

function geometry(positions: Float64Array, normals: Float32Array, st: Float32Array, indices: Uint32Array | Uint16Array): Geometry {
  return new Geometry({
    attributes: {
      position: new GeometryAttribute({ componentDatatype: ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: positions }),
      normal: new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 3, values: normals }),
      st: new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 2, values: st }),
    } as unknown as GeometryAttributes,
    indices, primitiveType: PrimitiveType.TRIANGLES, boundingSphere: BoundingSphere.fromVertices(positions as unknown as number[]),
  });
}

/** Low, slightly irregular crowns on a stem, all in one mesh. */
function treeGeometry(trees: readonly Tree[]): Geometry {
  const RING = 5, vertices = 2 + RING * 2, triangles = RING * 4;
  const positions = new Float64Array(trees.length * vertices * 3), normals = new Float32Array(positions.length), st = new Float32Array(trees.length * vertices * 2);
  const indices = new Uint32Array(trees.length * triangles * 3);
  let v = 0, k = 0;
  trees.forEach((tree, index) => {
    const base = v, radius = tree.height * (0.27 + 0.09 * tree.tone), turn = index * 2.4;
    const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      positions.set([tree.x + x, tree.y + y, z], v * 3);
      const length = Math.hypot(nx, ny, nz) || 1;
      normals.set([nx / length, ny / length, nz / length], v * 3);
      st.set([tree.tone, z / tree.height], v * 2);
      v++;
    };
    put(0, 0, tree.height * 0.12, 0, 0, -1);
    for (const [height, wide, rise] of [[0.38, 1, -0.15], [0.74, 0.78, 0.6]]) {
      for (let i = 0; i < RING; i++) {
        const angle = turn + (i + (height > 0.5 ? 0.5 : 0)) * 2 * Math.PI / RING, x = Math.cos(angle), y = Math.sin(angle);
        put(x * radius * wide, y * radius * wide, tree.height * height, x, y, rise);
      }
    }
    put(0, 0, tree.height, 0, 0, 1);
    const low = base + 1, high = low + RING, top = base + vertices - 1;
    for (let i = 0; i < RING; i++) {
      const j = (i + 1) % RING;
      indices.set([base, low + j, low + i, low + i, low + j, high + i, low + j, high + j, high + i, high + i, high + j, top], k);
      k += 12;
    }
  });
  return geometry(positions, normals, st, indices);
}

function skyGeometry(): Geometry {
  const COLUMNS = 24, ROWS = 10, count = (COLUMNS + 1) * (ROWS + 1);
  const positions = new Float64Array(count * 3), normals = new Float32Array(count * 3), st = new Float32Array(count * 2), indices: number[] = [];
  for (let row = 0, v = 0; row <= ROWS; row++) {
    // From below the horizon (behind the ground sheet) to straight up.
    const angle = -0.35 + (Math.PI / 2 + 0.35) * row / ROWS;
    for (let column = 0; column <= COLUMNS; column++, v++) {
      const turn = column / COLUMNS * 2 * Math.PI, n = [Math.cos(turn) * Math.cos(angle), Math.sin(turn) * Math.cos(angle), Math.sin(angle)];
      positions.set(n.map((value) => value * SKY_M), v * 3);
      normals.set(n, v * 3);
      st.set([column / COLUMNS, row / ROWS], v * 2);
      if (row < ROWS && column < COLUMNS) { const a = v, b = v + 1, c = v + COLUMNS + 1, d = c + 1; indices.push(a, b, d, a, d, c); }
    }
  }
  return geometry(positions, normals, st, new Uint16Array(indices));
}

/** The view has rested this long before finer ground is drawn for it. */
const REFINE_AFTER_MS = 250;

/** The piece of ground to draw finer: about what fills the lower half of the picture, in three steps of size. */
export function detailWindow(east: number, north: number, distance: number): PlanWindow {
  return { x: Math.round(east), y: Math.round(north), half: distance < 700 ? 350 : distance < 1_500 ? 700 : 1_400 };
}

export interface SceneryOptions {
  /** Ground plan's address, and how much to make of it. */
  url: string | null; trees: number; textureSize: number; detailSize: number; reach: number; cars: number; lamps: number;
  /** The ground is drawn (roof heights: roofLookup in cityPlan.ts), or cannot be (null): it then stays plain. */
  onGround: (roofs: { levels: Uint8Array; half: number } | null) => void;
}

/** The city's own ground, buildings, trees and sky; the globe is hidden while they show. */
export class CityScenery {
  private readonly viewer: Viewer;
  private readonly frame: Matrix4;
  private readonly options: SceneryOptions;
  private worker: Worker | null = null;
  private buildings: CityBuildings | null = null;
  private streets: CityStreets | null = null;
  private drawn = false;
  private visible = false;
  private readonly primitives: Primitive[] = [];
  private readonly ground: Material;
  private readonly materials: Material[];
  private wanted: PlanWindow | null = null;
  private fine: PlanWindow | null = null;
  private asked = false;
  private refineTimer: ReturnType<typeof setTimeout> | undefined;
  private shadow: readonly [number, number] | null | undefined;

  /** Plain ground and the sky at once; streets, water and trees when the worker has drawn them. */
  constructor(viewer: Viewer, frame: Matrix4, options: SceneryOptions) {
    this.viewer = viewer;
    this.frame = frame;
    this.options = options;
    this.ground = new Material({ translucent: false, fabric: {
      type: "TerraScopeCityGround",
      uniforms: { plan: Material.DefaultImageId, light: Material.DefaultImageId, base: Color.fromCssColorString(GROUND_COLOR), half: SHEET_M, drawn: 0, fine: Material.DefaultImageId, fineLight: Material.DefaultImageId, finePlace: new Cartesian3(0, 0, 1), fineDrawn: 0, wild: 0, night: 0, burst: new Cartesian3(0, 0, 300), burstColor: new Cartesian3() },
      source: `${HAZE_GLSL}${BURST_GLSL}
      float groundHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float groundNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(groundHash(i), groundHash(i + vec2(1.0, 0.0)), f.x), mix(groundHash(i + vec2(0.0, 1.0)), groundHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      vec2 waterSlope(vec2 p) { return vec2(groundNoise(p), groundNoise(p + 57.3)) * 2.0 - 1.0; }
      czm_material czm_getMaterial(czm_materialInput materialInput) {
        czm_material m = czm_getDefaultMaterial(materialInput);
        vec2 metres = (materialInput.st - 0.5) * 2.0 * ${SHEET_M.toFixed(1)};
        vec2 at = metres / half;
        vec2 uv = at * 0.5 + 0.5;
        float far = length(materialInput.positionToEyeEC);
        // The plan's square edge melts into the plain ground around it.
        float inside = drawn * (1.0 - smoothstep(0.80, 0.98, length(at)));
        // A finer piece of the same drawing lies around the point looked at.
        vec2 near = (metres - finePlace.xy) / finePlace.z;
        float close = fineDrawn * (1.0 - smoothstep(0.90, 0.98, max(abs(near.x), abs(near.y))));
        vec2 fineUv = near * 0.5 + 0.5;
        vec3 color = mix(base.rgb, mix(texture(plan, uv).rgb, texture(fine, fineUv).rgb, close), inside);
        vec3 lit = mix(texture(light, uv).rgb, texture(fineLight, fineUv).rgb, close) * inside;
        // A little grain close by, so large areas are not flat paint.
        float grain = groundHash(floor(metres / 1.5));
        color *= 1.0 + (grain - 0.5) * 0.07 * (1.0 - smoothstep(300.0, 1500.0, far));
        float water = inside * smoothstep(0.10, 0.17, color.b - color.r);
        // Open country is patchy; roads, concrete (grey) and water are not.
        float bare = wild * (1.0 - water) * smoothstep(0.03, 0.10, max(color.r, color.g) - color.b);
        color *= 1.0 + bare * ((groundNoise(metres / 38.0) - 0.5) * 0.20 + (groundNoise(metres / 310.0) - 0.5) * 0.26 + (groundNoise(metres / 9.0) - 0.5) * 0.10 * (1.0 - smoothstep(400.0, 2500.0, far)));
        vec3 toEye = normalize(materialInput.positionToEyeEC);
        float glance = pow(1.0 - clamp(dot(toEye, materialInput.normalEC), 0.0, 1.0), 4.0);
        color = mix(color, cityHaze(night), water * (0.12 + 0.6 * glance));
        vec3 day = color * (1.0 - 0.42 * lit.r) * (1.0 - 0.45 * lit.g);
        vec3 dark = color * vec3(0.10, 0.115, 0.16) * (1.0 - 0.4 * lit.g) + vec3(1.0, 0.70, 0.38) * lit.b * 0.75;
        m.diffuse = mix(mix(day, dark, night), cityHaze(night), cityHazeAmount(far));
        if (burstColor.r + burstColor.g + burstColor.b > 0.002) {
          vec3 place = vec3(metres, 0.0);
          m.diffuse += color * cityBurst(place, vec3(0.0, 0.0, 1.0), burst, burstColor);
          // Small waves draw the light on water out towards the eye and break it up.
          vec2 slope = 0.07 * waterSlope(metres / 21.0) + 0.09 * waterSlope(metres / 5.0) * (1.0 - smoothstep(600.0, 3000.0, far));
          float glint = cityBurstGlint(place, -materialInput.positionToEyeEC, normalize(czm_normal * vec3(slope, 1.0)), burst, 90.0);
          m.diffuse += burstColor * water * (0.10 * glance + 1.1 * glint);
        }
        m.alpha = 1.0;
        return m;
      }`,
    } });
    const trees = new Material({ translucent: false, fabric: {
      type: "TerraScopeCityTrees", uniforms: { night: 0 },
      source: `${HAZE_GLSL}
      czm_material czm_getMaterial(czm_materialInput materialInput) {
        czm_material m = czm_getDefaultMaterial(materialInput);
        float tone = materialInput.st.x;
        vec3 leaf = mix(vec3(0.30, 0.40, 0.20), vec3(0.47, 0.54, 0.29), tone);
        float sun = clamp(dot(materialInput.normalEC, czm_lightDirectionEC), 0.0, 1.0);
        vec3 day = leaf * (0.62 + 0.62 * sun) * (0.72 + 0.36 * materialInput.st.y);
        m.diffuse = mix(mix(day, leaf * vec3(0.12, 0.13, 0.17), night), cityHaze(night), cityHazeAmount(length(materialInput.positionToEyeEC)));
        m.alpha = 1.0;
        return m;
      }`,
    } });
    const sky = new Material({ translucent: false, fabric: {
      type: "TerraScopeCitySky", uniforms: { night: 0 },
      source: `${HAZE_GLSL}
      float skyHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float skyNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x), mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      czm_material czm_getMaterial(czm_materialInput materialInput) {
        czm_material m = czm_getDefaultMaterial(materialInput);
        float angle = -0.35 + 1.9208 * materialInput.st.y, up = sin(max(angle, 0.0));
        float turn = materialInput.st.x * 6.2831853;
        vec3 high = mix(vec3(0.27, 0.49, 0.76), vec3(0.012, 0.018, 0.045), night);
        vec3 color = mix(cityHaze(night), high, pow(smoothstep(0.0, 0.75, up), 0.6));
        vec2 p = vec2(cos(turn), sin(turn)) * cos(angle) / (up + 0.12);
        float cloud = 0.5 * skyNoise(p * 1.7 + 3.0) + 0.27 * skyNoise(p * 3.9) + 0.15 * skyNoise(p * 8.3) + 0.08 * skyNoise(p * 17.0);
        color = mix(color, mix(vec3(0.96, 0.97, 0.98), vec3(0.05, 0.055, 0.08), night), smoothstep(0.52, 0.78, cloud) * smoothstep(0.02, 0.20, up) * 0.75);
        m.diffuse = color;
        m.alpha = 1.0;
        return m;
      }`,
    } });
    this.materials = [this.ground, trees, sky];

    const s = SHEET_M;
    this.add(geometry(new Float64Array([-s, -s, 0, s, -s, 0, s, s, 0, -s, s, 0]), new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), new Uint16Array([0, 1, 2, 0, 2, 3])),
      this.ground, ShadowMode.RECEIVE_ONLY);
    this.add(skyGeometry(), sky, ShadowMode.DISABLED);
    this.load(trees);
  }

  private add(shape: Geometry, material: Material, shadows: ShadowMode): void {
    this.primitives.push(this.viewer.scene.primitives.add(new Primitive({
      geometryInstances: new GeometryInstance({ geometry: shape }), modelMatrix: this.frame, asynchronous: false, allowPicking: false, shadows, show: this.visible,
      appearance: new MaterialAppearance({ material, flat: true, translucent: false, closed: false, materialSupport: MaterialAppearance.MaterialSupport.TEXTURED,
        renderState: { depthTest: { enabled: true }, depthMask: true, cull: { enabled: false } } }),
    })));
  }

  private load(treeMaterial: Material): void {
    const { url, textureSize, trees, reach, onGround } = this.options;
    const failed = (message: string) => {
      if (this.drawn) return;
      console.warn("City ground plan unavailable; plain ground.", message);
      onGround(null);
    };
    // Reports after the constructor has returned.
    if (typeof OffscreenCanvas === "undefined") { queueMicrotask(() => failed("this browser cannot draw in the background")); return; }
    const worker = this.worker = new Worker(new URL("./cityPlanWorker.ts", import.meta.url), { type: "module" });
    worker.onerror = (event) => failed(event.message);
    worker.onmessage = (event: MessageEvent<PlanReply>) => {
      const reply = event.data;
      if (this.viewer.isDestroyed()) return;
      if (reply.type === "error") failed(reply.message);
      else if (reply.type === "buildings") {
        this.buildings = this.viewer.scene.primitives.add(new CityBuildings(reply.chunks, this.frame)) as CityBuildings;
        this.buildings.show = this.visible;
        this.behind();
      } else if (reply.type === "streets") {
        this.streets = this.viewer.scene.primitives.add(new CityStreets(reply.things, this.options.cars, this.frame)) as CityStreets;
        this.streets.show = this.visible;
        this.behind();
      } else if (reply.type === "light") {
        this.ground.uniforms.light = this.texture(reply.light);
      } else if (reply.type === "detail") {
        const { x, y, half } = reply.window;
        this.ground.uniforms.fine = this.texture(reply.ground);
        this.ground.uniforms.fineLight = this.texture(reply.light);
        this.ground.uniforms.finePlace = new Cartesian3(x, y, half);
        this.ground.uniforms.fineDrawn = 1;
        this.asked = false;
        this.refine();
      } else {
        this.ground.uniforms.plan = this.texture(reply.ground);
        this.ground.uniforms.half = reply.half;
        if (reply.base) { this.ground.uniforms.base = Color.fromCssColorString(reply.base); this.ground.uniforms.wild = 1; }
        this.ground.uniforms.drawn = 1;
        this.drawn = true;
        if (reply.trees.length) this.add(treeGeometry(reply.trees), treeMaterial, ShadowMode.ENABLED);
        this.behind();
        this.send({ type: "light", shadow: this.shadow ?? null });
        this.refine();
        onGround({ levels: reply.roofs, half: reply.half });
      }
      this.viewer.scene.requestRender();
    };
    this.send({ type: "plan", url: url && new URL(url, location.href).href, size: textureSize, trees, reach, lamps: this.options.lamps });
  }

  /** Ground and sky are drawn last, only where nothing stands in front of them. */
  private behind(): void {
    for (const primitive of this.primitives.slice(0, 2)) this.viewer.scene.primitives.raiseToTop(primitive);
  }

  private send(request: PlanRequest): void { this.worker?.postMessage(request); }

  private texture(image: ImageBitmap) {
    const texture = new Texture({ context: (this.viewer.scene as any).context, source: image, flipY: false,
      sampler: new Sampler({ minificationFilter: TextureMinificationFilter.LINEAR_MIPMAP_LINEAR, magnificationFilter: TextureMagnificationFilter.LINEAR, maximumAnisotropy: 8 }) });
    texture.generateMipmap();
    image.close();
    return texture;
  }

  /** The buildings' painted shadows: metres east and north per metre of height, or null for none. */
  setShadow(shadow: readonly [number, number] | null): void {
    if (this.shadow !== undefined && String(shadow) === String(this.shadow)) return;
    this.shadow = shadow;
    if (!this.drawn) return;
    this.send({ type: "light", shadow });
    this.fine = null;
    this.refine();
  }

  /** The point looked at (metres east and north) and how far away it is: the ground there is drawn finer once the view rests. */
  setFocus(east: number, north: number, distance: number): void {
    const window = detailWindow(east, north, distance);
    if (this.wanted && window.half === this.wanted.half && Math.hypot(window.x - this.wanted.x, window.y - this.wanted.y) < 1) return;
    this.wanted = window;
    globalThis.clearTimeout(this.refineTimer);
    this.refineTimer = globalThis.setTimeout(() => this.refine(), REFINE_AFTER_MS);
  }

  private refine(): void {
    const { wanted, fine } = this;
    if (!this.drawn || this.asked || !wanted || !this.worker) return;
    if (fine && fine.half === wanted.half && Math.hypot(fine.x - wanted.x, fine.y - wanted.y) < 0.3 * fine.half) return;
    this.fine = wanted;
    this.asked = true;
    this.send({ type: "detail", window: wanted, size: this.options.detailSize, shadow: this.shadow ?? null });
  }

  /** Cars are on the streets. */
  get lively(): boolean { return (this.streets?.traffic.count ?? 0) > 0; }

  /** All buildings are drawn. */
  get complete(): boolean { return this.buildings?.complete ?? false; }

  /** `sun`: towards it, Earth-fixed. */
  setSun(sun: Cartesian3, night: number): void {
    for (const things of [this.buildings, this.streets]) if (things) { Cartesian3.clone(sun, things.sun); things.night = night; }
    for (const material of this.materials) material.uniforms.night = night;
  }

  /** Light of a firework at `at` (metres in the city's frame); black for none. */
  setBurst(at: Cartesian3, color: Cartesian3): void {
    Cartesian3.clone(at, this.ground.uniforms.burst);
    Cartesian3.clone(color, this.ground.uniforms.burstColor);
    for (const things of [this.buildings, this.streets]) if (things) { Cartesian3.clone(at, things.burst); Cartesian3.clone(color, things.burstColor); }
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (this.buildings) this.buildings.show = visible;
    if (this.streets) this.streets.show = visible;
    for (const primitive of this.primitives) primitive.show = visible;
  }

  dispose(): void {
    globalThis.clearTimeout(this.refineTimer);
    this.worker?.terminate();
    this.worker = null;
    if (this.viewer.isDestroyed()) return;
    if (this.buildings) this.viewer.scene.primitives.remove(this.buildings);
    this.buildings = null;
    if (this.streets) this.viewer.scene.primitives.remove(this.streets);
    this.streets = null;
    for (const primitive of this.primitives.splice(0)) this.viewer.scene.primitives.remove(primitive);
    // A primitive leaves its material, and so the plan's textures, to its owner.
    for (const material of this.materials.splice(0)) if (!material.isDestroyed()) material.destroy();
  }
}
