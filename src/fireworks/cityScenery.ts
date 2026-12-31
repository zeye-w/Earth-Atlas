import {
  BoundingSphere, Cartesian3, Cartesian4, Color, ComponentDatatype, Geometry, GeometryAttribute, GeometryAttributes, GeometryInstance, Material,
  MaterialAppearance, Matrix4, Primitive, PrimitiveType, ShadowMode, TextureMagnificationFilter, TextureMinificationFilter, type Viewer,
} from "cesium";
// @ts-expect-error -- exported by Cesium, not in its type definitions (see src/stars/cesiumRenderer.ts)
import { Sampler as CesiumSampler, Texture as CesiumTexture } from "cesium";
import { CityBuildings } from "./cityBuildings.ts";
import { CityFestive } from "./cityFestive.ts";
import { treeSize } from "./cityFestival.ts";
import type { StreetNet } from "./cityTraffic.ts";
import type { Blocked } from "./cityWalk.ts";
import { loadAvatars, type AvatarSet } from "./avatars.ts";
import { drawSigns, loadShops, tongueOf } from "./cityShops.ts";
import { StreetLife } from "./streetLife.ts";
import type { StreetSet } from "./streetPlaces.ts";
import type { WalkGrid } from "./walkGrid.ts";

let people: Promise<AvatarSet> | null = null, peopleEast = false, shops: Promise<ImageBitmap> | null = null;
/** A drawn map, its first row the southernmost, and the landmark in the middle of a show if the plan names one. */
export type CityMap = Extract<PlanReply, { type: "map" }>;
export interface Walkable { grid: WalkGrid; set: StreetSet }
import type { Festival, FestivePlaces } from "./cityFestival.ts";
import { CityTerrain, LEVEL } from "./cityTerrain.ts";
import { gentleGround, groundAt, type Terrain } from "./terrain.ts";
import { CityStreets } from "./cityStreets.ts";
import { BURST_GLSL, hazeGlsl } from "./cityFacade.ts";
import { CLEAR, type Conditions, type Season } from "./cityWeather.ts";
import { AROUND_GLSL, AURORA_GLSL, NORTHERN_AIR, aroundMesh, auroraAt, LANDS, readAround, reliefAt, seaPicture, type Around, type Land } from "./around.ts";
import { unzipped } from "./unzipped.ts";
import { GROUND_COLOR, type PlanWindow } from "./cityPlan.ts";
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
  return { x: Math.round(east), y: Math.round(north), half: distance < 100 ? 200 : distance < 700 ? 350 : distance < 1_500 ? 700 : 1_400 };
}

export interface SceneryOptions {
  /** Ground plan's address, and how much to make of it. */
  url: string | null; /** Coast and mountains in the distance, drawn at every so many nodes, and northern lights over them (around.ts). */ around?: { url: string; stride: number; aurora: number; land: Land; /** Share of the trees that are palms. */ palms: number; close: boolean }; /** The mountains around, if any. */ terrain?: string; onTerrain?: (ground: { at: (x: number, y: number) => number; gentle: (x: number, y: number) => number }) => void; trees: number; textureSize: number; detailSize: number; reach: number; cars: number; lamps: number;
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
  private trees: CityStreets | null = null;
  private festive: CityFestive | null = null;
  private lamps: Float32Array | null = null;
  private festivePlaces: FestivePlaces | null = null;
  private walkable: Promise<Walkable> | null = null;
  private readonly mapWaits: Array<(map: CityMap) => void> = [];
  private readonly walkWaits: Array<(found: Walkable) => void> = [];
  private life: StreetLife | null = null;
  private treePlaces = new Float32Array(0);
  private palms: CityStreets | null = null;
  /** Metres that mountains among the houses rise over the level streets. */
  private relief: ((x: number, y: number) => number) | null = null;
  /** Trees wait for them. */
  private awaited = false;
  /** The streets, once they are known. */
  net: StreetNet | null = null;
  private festiveAsked = false;
  /** Middle, reach and strength of the great tree's light on the ground. */
  private readonly glow = new Cartesian4();
  /** Lights in the street trees: middle, reach, share of them; the kind of light is its sign's. */
  private readonly strung = new Cartesian4();
  private mountains: CityTerrain | null = null;
  private terrain: Terrain | null = null;
  private shaded: readonly [number, number, number] | null = null;
  private heights: ReturnType<CityScenery["texture"]> | null = null;
  private half = 0;
  /** The Sun in the city's frame, for the ground and the sky. */
  private readonly sunLocal = new Cartesian3(0, 0, 1);
  private readonly toCity: Matrix4;
  /** Dusk, grey sky, fog and the eye's height (cityFacade.ts: hazeGlsl). */
  private readonly air = new Cartesian4();
  private readonly season = new Cartesian4();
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
    this.toCity = Matrix4.inverseTransformation(frame, new Matrix4());
    this.options = options;
    this.awaited = options.around?.close ?? false;
    this.ground = new Material({ translucent: false, fabric: {
      type: "TerraScopeCityGround",
      uniforms: { northern: 0, land: 0, sea: Material.DefaultImageId, seaHalf: 0, aurora: 0, clock: 0, plan: Material.DefaultImageId, light: Material.DefaultImageId, base: Color.fromCssColorString(GROUND_COLOR), half: SHEET_M, drawn: 0, outpost: new Cartesian3(0, 0, 0.001), fine: Material.DefaultImageId, fineLight: Material.DefaultImageId, finePlace: new Cartesian3(0, 0, 1), fineDrawn: 0, wild: 0, night: 0, cityAir: new Cartesian4(), season: new Cartesian4(), wet: 0, sun: new Cartesian3(0, 0, 1), heights: Material.DefaultImageId, burst: new Cartesian3(0, 0, 300), burstColor: new Cartesian3(), glow: new Cartesian4(), leafy: 0 },
      source: `${hazeGlsl("cityAir")}${BURST_GLSL}
      float groundHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float groundNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(groundHash(i), groundHash(i + vec2(1.0, 0.0)), f.x), mix(groundHash(i + vec2(0.0, 1.0)), groundHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float skyNoise(vec2 p) { return groundNoise(p); }
      ${AURORA_GLSL}
      vec2 waterSlope(vec2 p) { return vec2(groundNoise(p), groundNoise(p + 57.3)) * 2.0 - 1.0; }
      czm_material czm_getMaterial(czm_materialInput materialInput) {
        czm_material m = czm_getDefaultMaterial(materialInput);
        vec2 metres = (materialInput.st - 0.5) * 2.0 * ${SHEET_M.toFixed(1)};
        vec2 at = metres / half;
        vec2 uv = at * 0.5 + 0.5;
        float far = length(materialInput.positionToEyeEC);
        // The plan's square edge melts into the plain ground around it.
        float inside = drawn * (1.0 - smoothstep(0.80, 0.98, length(at)));
        // A landmark at the very edge keeps its surroundings, up to the end of the drawing.
        inside = max(inside, drawn * (1.0 - smoothstep(outpost.z * 0.7, outpost.z * 1.25, distance(metres, outpost.xy))) * (1.0 - smoothstep(0.975, 0.998, max(abs(at.x), abs(at.y)))));
        // A finer piece of the same drawing lies around the point looked at.
        vec2 near = (metres - finePlace.xy) / finePlace.z;
        float close = fineDrawn * (1.0 - smoothstep(0.90, 0.98, max(abs(near.x), abs(near.y))));
        vec2 fineUv = near * 0.5 + 0.5;
        vec3 color = mix(base.rgb, mix(texture(plan, uv).rgb, texture(fine, fineUv).rgb, close), inside);
        float bare_ground = leafy * inside * (1.0 - smoothstep(0.012, 0.045, distance(color, base.rgb)));
        vec3 lit = mix(texture(light, uv).rgb, texture(fineLight, fineUv).rgb, close) * inside;
        // Under a tree the Sun comes through the leaves in spots; only seen from the pavement.
        float strolling = 1.0 - smoothstep(4.0, 30.0, cityAir.w);
        if (strolling > 0.0 && lit.r > 0.03 && lit.r < 0.86) {
          float leaves = 0.50 * groundNoise(metres * 1.3) + 0.32 * groundNoise(metres * 3.1 + 5.0) + 0.18 * groundNoise(metres * 7.7);
          float crown = smoothstep(0.03, 0.42, lit.r) * (1.0 - smoothstep(0.62, 0.86, lit.r));
          lit.r = mix(lit.r, clamp(lit.r * 0.30 + smoothstep(0.62, 0.34, leaves) * 1.25 * smoothstep(0.0, 0.5, lit.r + 0.25 * leaves), 0.0, 1.0), crown * strolling * (1.0 - 0.75 * season.z));
        }
        // What is known of the country around: its sea, and how far the suburbs go.
        float offshore = 0.0, country = 0.0, shallows = 0.0, surf = 0.0;
        if (seaHalf > 0.0) {
          vec2 chart = metres / seaHalf * 0.5 + 0.5;
          offshore = smoothstep(0.42, 0.58, texture(sea, chart).r + 0.10 * (groundNoise(metres / 60.0) - 0.5));
          // Where the plan fades out, water stays water.
          color += (vec3(0.235, 0.345, 0.420) - base.rgb) * offshore * (1.0 - inside);
          // A lagoon out to the reef, where the swell breaks.
          if (land > 1.5) {
            float shore = texture(sea, chart).g + 0.09 * (groundNoise(metres / 230.0) - 0.5), swell = groundNoise(metres / 26.0);
            shallows = smoothstep(0.26, 0.44, shore);
            surf = smoothstep(0.27, 0.32, shore) * (1.0 - smoothstep(0.34, 0.40, shore)) * smoothstep(0.42, 0.60, 0.6 * swell + 0.4 * groundNoise(metres / 9.0 + 0.06 * clock)) * smoothstep(0.30, 0.45, groundNoise(metres / 700.0 + 3.0)) * max(offshore, inside);
          }
          country = land > 0.5 && land < 1.5 ? 0.0 : smoothstep(4500.0, 9500.0, length(metres) + 2600.0 * (groundNoise(metres / 1300.0) - 0.5));
          cityThin = mix(1.0, land > 0.5 ? 0.62 : ${NORTHERN_AIR.toFixed(2)}, smoothstep(2200.0, 5200.0, far));
        }
        // Beyond the plan the city goes on, too far off to make out: roofs, streets and gardens as one mottled tone.
        float outside = 1.0 - max(inside, wild);
        if (outside > 0.0) {
          // Quarters, each turned its own way: streets, and roofs with a lit and a shaded side between them. From farther off, their mean.
          float quarter = groundNoise(metres / 900.0), turn = floor(quarter * 7.0) * 0.45, span = far * 0.0012 / max(0.06, abs(dot(normalize(materialInput.positionToEyeEC), materialInput.normalEC)));
          vec2 g = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * metres, block = g / vec2(118.0, 84.0), lot = g / vec2(23.6, 21.0);
          float h = groundHash(floor(lot)), park = 0.75 * smoothstep(0.62, 0.84, 0.7 * groundNoise(metres / 410.0) + 0.3 * groundNoise(metres / 90.0) + 0.10 * (groundHash(floor(block)) - 0.5));
          vec2 b = abs(fract(block) - 0.5) * vec2(118.0, 84.0), l = fract(lot) * vec2(23.6, 21.0);
          float street = smoothstep(0.0, 1.5, max(b.x - 52.0, b.y - 35.0)), yard = step(0.80, groundHash(floor(lot) + 9.0));
          vec3 roofs = mix(vec3(0.44, 0.43, 0.42), mix(vec3(0.70, 0.67, 0.62), vec3(0.58, 0.43, 0.36), step(0.72, groundHash(floor(lot) + 3.0))), h);
          roofs *= 1.0 - 0.45 * max(step(l.x, 2.0 + 5.0 * h), step(l.y, 2.0 + 4.0 * h));
          vec3 leafy = vec3(0.30, 0.345, 0.235) * (0.8 + 0.4 * groundNoise(metres / 17.0));
          roofs = mix(mix(roofs, leafy, yard), vec3(0.36, 0.37, 0.38), street);
          vec3 even = vec3(0.415, 0.415, 0.400) * (0.82 + 0.36 * groundNoise(metres / 210.0));
          vec3 town = mix(mix(roofs, even, 0.85 * smoothstep(8.0, 60.0, span)), leafy, park);
          town = mix(town, land > 1.5 ? mix(vec3(0.17, 0.25, 0.11), vec3(0.27, 0.35, 0.16), groundNoise(metres / 60.0)) : mix(vec3(0.35, 0.36, 0.24), vec3(0.42, 0.38, 0.28), groundNoise(metres / 260.0)) * (0.85 + 0.3 * groundNoise(metres / 60.0)), country);
          color = mix(color, mix(town, vec3(0.235, 0.345, 0.420), offshore), outside);
        }
        // Open country, dusty under a high sun, is paler than its map colour.
        color = mix(color, mix(vec3(dot(color, vec3(0.3, 0.6, 0.1))), color, 0.62) * 0.92, wild * step(0.02, max(color.r, color.g) - color.b));
        // Lawns and shrubs in the open spaces between the houses, as many as are usual there; paving and car parks for the rest.
        if (bare_ground > 0.0) {
          float bed = groundNoise(metres / 26.0) * 0.62 + groundNoise(metres / 8.0) * 0.38, garden = smoothstep(0.0, 0.035, bed - mix(0.74, 0.40, leafy));
          color = mix(color, mix(vec3(0.405, 0.445, 0.320), vec3(0.350, 0.400, 0.275), groundNoise(metres / 5.3) * 0.6 + groundNoise(metres / 1.9) * 0.4), garden * step(0.001, bare_ground) * smoothstep(0.0, 0.3, bare_ground / max(leafy, 0.01)));
          color = mix(color, vec3(0.47, 0.475, 0.48), 0.65 * (1.0 - garden) * smoothstep(0.50, 0.58, groundNoise(metres / 47.0 + 7.0)));
        }
        // Wear and stains at every size, so that no area is flat paint.
        float close_by = 1.0 - smoothstep(150.0, 900.0, far);
        float wear = 0.5 * groundNoise(metres / 14.0) + 0.3 * groundNoise(metres / 3.7) + 0.2 * mix(0.5, groundNoise(metres / 0.6), close_by);
        float road = 1.0 - smoothstep(0.42, 0.50, max(color.r, color.b));
        float paved = 1.0 - smoothstep(0.03, 0.09, max(color.g, color.r) - color.b);
        color *= 0.80 + 0.40 * wear;
        // Grain of asphalt and stone, blades of grass: only underfoot.
        float underfoot = 1.0 - smoothstep(7.0, 34.0, far);
        if (underfoot > 0.0) color *= 1.0 + underfoot * mix(0.55, 0.26, paved) * (0.5 * groundNoise(metres * mix(vec2(9.0, 23.0), vec2(16.0), paved)) + 0.5 * groundNoise(metres * mix(vec2(31.0, 12.0), vec2(47.0), paved)) - 0.5);
        // Close by, asphalt is stones in tar: pale and dark chips, fine cracks, stripes worn off where wheels pass.
        float strides = (1.0 - smoothstep(5.0, 26.0, far)) * (1.0 - wild) * inside * paved * strolling;
        if (strides > 0.0) {
          float stripe = smoothstep(0.62, 0.74, min(color.r, color.b)) * step(road, 0.5), tarred = max(road, 0.0);
          vec2 grit = metres * 62.0, grain = floor(grit); float chip = groundHash(grain), size_of = length(fract(grit) - 0.5 - 0.25 * (vec2(groundHash(grain + 7.0), groundHash(grain + 13.0)) - 0.5));
          float stones = smoothstep(0.46, 0.30, size_of) * (chip - 0.45) * (1.0 - smoothstep(2.5, 9.0, far));
          color *= 1.0 + strides * (0.55 * tarred + 0.22 * (1.0 - tarred)) * stones;
          // Cracks: where a bent noise passes its middle, in some places only.
          vec2 bent = metres + 0.45 * vec2(groundNoise(metres * 2.3), groundNoise(metres * 2.3 + 31.0)) + 0.10 * vec2(groundNoise(metres * 11.0), groundNoise(metres * 11.0 + 31.0));
          float rift = abs(groundNoise(bent * 0.55) - 0.5), fork = abs(groundNoise(bent * 1.9 + 11.0) - 0.5), old = smoothstep(0.52, 0.70, groundNoise(metres / 6.5 + 3.0));
          float width_of = 0.0016 + 0.0005 * far, crack = max(1.0 - smoothstep(width_of, width_of * 2.2, rift), (1.0 - smoothstep(width_of * 2.0, width_of * 4.5, fork)) * step(0.62, groundNoise(metres / 1.7))) * old;
          color *= 1.0 - 0.55 * crack * strides * mix(0.12, 1.0, tarred);
          float worn = smoothstep(0.42, 0.72, 0.55 * groundNoise(metres * 2.3) + 0.45 * groundNoise(metres * 11.0));
          color = mix(color, color * 0.62, strides * stripe * worn * 0.75);
          // Drops of oil in the middle of a lane, gum on the pavement.
          vec2 lot_of = metres / 0.9, spot = floor(lot_of); float blot = groundHash(spot + 41.0);
          color *= 1.0 - strides * 0.30 * step(0.90, blot) * smoothstep(0.16 * fract(blot * 57.0) + 0.02, 0.0, length(fract(lot_of) - 0.3 - 0.4 * vec2(fract(blot * 91.0), fract(blot * 37.0))));
        }
        // Slabs on pavements and squares.
        vec2 slab = abs(fract(metres / 3.0) - 0.5);
        color *= 1.0 - 0.13 * paved * (1.0 - smoothstep(90.0, 320.0, far)) * step(0.55, color.r + 0.1) * smoothstep(0.485, 0.495, max(slab.x, slab.y));
        // Grass is fresh in spring, dull in autumn with leaves on it, straw in winter.
        vec3 tuft = mix(color, color * vec3(0.99, 1.05, 0.93), season.x);
        tuft = mix(tuft, mix(color * vec3(1.06, 0.95, 0.88), vec3(0.40, 0.31, 0.19), 0.7 * smoothstep(0.60, 0.85, groundNoise(metres / 4.0))), season.y * 0.8);
        tuft = mix(tuft, vec3(dot(color, vec3(0.4, 0.5, 0.1))) * vec3(1.12, 1.02, 0.78), season.z * 0.75);
        color = mix(color, tuft, 1.0 - paved);
        // In the far north it is thin, and mixed with moss.
        color = mix(color, mix(vec3(dot(color, vec3(0.4, 0.5, 0.1))), color, 0.55) * mix(vec3(1.02, 0.98, 0.88), vec3(1.16, 1.02, 0.84), groundNoise(metres / 33.0)), northern * (1.0 - paved));
        // Grass is mown, trodden and dry in places.
        color = mix(color, color * mix(vec3(0.82, 0.92, 0.80), vec3(1.16, 1.06, 0.92), groundNoise(metres / 27.0)), (1.0 - paved) * 0.8);
        float water = max(offshore * (1.0 - inside), smoothstep(0.10, 0.17, color.b - color.r) * max(inside, offshore));
        color = mix(color, mix(vec3(0.090, 0.345, 0.400), vec3(0.210, 0.510, 0.510), smoothstep(0.25, 0.80, 0.6 * groundNoise(metres / 310.0) + 0.4 * groundNoise(metres / 85.0))), water * shallows * mix(0.85, 0.62, inside));
        color = mix(color, vec3(0.90, 0.93, 0.94), water * surf * 0.85);
        // Open country is patchy; roads, concrete (grey) and water are not.
        float bare = wild * (1.0 - water) * smoothstep(0.03, 0.10, max(color.r, color.g) - color.b);
        color *= 1.0 + bare * ((groundNoise(metres / 38.0) - 0.5) * 0.20 + (groundNoise(metres / 310.0) - 0.5) * 0.26 + (groundNoise(metres / 9.0) - 0.5) * 0.10 * (1.0 - smoothstep(400.0, 2500.0, far)));
        vec3 toEye = normalize(materialInput.positionToEyeEC);
        float glance = pow(1.0 - clamp(dot(toEye, materialInput.normalEC), 0.0, 1.0), 4.0);
        vec3 sight = (vec4(-toEye, 0.0) * czm_modelView).xyz;
        cityToward = dot(normalize(sight.xy + 1e-5), normalize(sun.xy + 1e-5));
        // Snow: deep on grass and roofs, trodden on pavements, wheel tracks and slush on the streets.
        if (season.w > 0.0) {
          float lying = mix(1.0, 0.62, paved) * mix(1.0, 0.45, road * paved) * season.w;
          float cover = smoothstep(0.0, 0.40, lying * 1.35 - 0.60 * groundNoise(metres / 9.0) - 0.25 * groundNoise(metres / 1.7));
          color = mix(color, vec3(0.86, 0.885, 0.92) * (0.93 + 0.10 * wear), cover * (1.0 - water) * 0.95);
        }
        // Rain darkens everything and leaves puddles in the hollows of paved ground.
        float hollow = groundNoise(metres / 7.0) * 0.6 + groundNoise(metres / 23.0) * 0.4;
        // Seen from the pavement they have an edge, frayed by the grain of the road.
        hollow = mix(smoothstep(0.50, 0.64, hollow), smoothstep(0.555, 0.585, hollow + 0.030 * (groundNoise(metres * 2.6) - 0.5) + 0.012 * (groundNoise(metres * 17.0) - 0.5)), strolling * 0.85);
        float puddle = wet * paved * (1.0 - water) * (0.30 + 0.70 * hollow);
        color *= 1.0 - 0.42 * wet * (1.0 - water);
        float mirror = max(water, puddle);
        vec3 shine = vec3(0.0);
        if (mirror > 0.0) {
          // Ripples tilt the mirror; it shows the sky, and by day or night the buildings behind.
          vec2 ripple = mix(0.25, 1.0, step(0.01, water)) * (0.05 * waterSlope(metres / 19.0) + 0.035 * waterSlope(metres / 4.3) * (1.0 - smoothstep(300.0, 1800.0, far)));
          vec3 ray = sight;
          vec3 mirrored = normalize(vec3(ray.xy + ripple, abs(ray.z) + 0.01));
          vec3 zenith = mix(mix(vec3(0.40, 0.51, 0.64), vec3(0.02, 0.025, 0.05), night), vec3(0.27, 0.27, 0.42), cityAir.x);
          vec3 seen = mix(cityHaze(night), mix(zenith, cityHaze(night) * 0.9, max(cityAir.y, cityAir.z)), smoothstep(0.0, 0.7, mirrored.z));
          if (aurora > 0.0) seen += aurora * 0.55 * cityAurora(atan(mirrored.y, mirrored.x), asin(clamp(mirrored.z, 0.0, 1.0)), clock);
          // For somebody standing in the street the roof map is too coarse: house fronts as a soft band, their lights drawn out towards the eye.
          float afoot = 1.0 - smoothstep(4.0, 22.0, cityAir.w), t = 12.0;
          if (afoot > 0.0) {
            float bearing = atan(mirrored.y, mirrored.x), front = 1.0 - smoothstep(0.22, 0.62, mirrored.z + 0.10 * groundNoise(vec2(bearing * 6.0, 2.0)));
            float lights = smoothstep(0.52, 0.80, groundNoise(vec2(bearing * 26.0, 7.0))) * (1.0 - smoothstep(0.05, 0.35, mirrored.z));
            seen = mix(seen, mix(vec3(0.33, 0.35, 0.36), vec3(0.055, 0.050, 0.055) + vec3(0.62, 0.42, 0.22) * lights, night), front * 0.9 * afoot);
          }
          if (afoot < 1.0) for (int i = 0; i < 18; i++) {
            vec3 at_mirror = vec3(metres, 0.0) + mirrored * t;
            float roof = textureLod(heights, at_mirror.xy / (2.0 * half) + 0.5, 0.0).r * 637.5;
            if (roof > at_mirror.z + 1.0) {
              float lit = step(0.70, groundHash(floor(vec2(at_mirror.z / 7.0, (at_mirror.x + at_mirror.y) / 9.0))));
              seen = mix(seen, mix(vec3(0.36, 0.39, 0.41), vec3(0.05, 0.05, 0.06) + vec3(0.75, 0.55, 0.32) * lit, night), smoothstep(1.0, 30.0, roof - at_mirror.z) * 0.85); break;
            }
            t *= 1.25;
          }
          color = mix(color * mix(1.0, 0.35, night * water), seen, water * (0.16 + 0.72 * glance));
          shine = seen * puddle * (0.14 + 0.80 * glance);
        }
        // Shade is lit by the blue sky alone.
        vec3 day = color * mix(mix(vec3(1.14, 1.12, 1.07), vec3(1.10, 0.80, 0.62), cityAir.x), mix(vec3(0.42, 0.48, 0.59), vec3(0.42, 0.38, 0.50), cityAir.x), min(1.0, lit.r) * (1.0 - 0.75 * water) * (1.0 - 0.85 * max(cityAir.y, cityAir.z))) * (1.0 - 0.45 * lit.g);
        vec3 dark = color * mix(vec3(0.10, 0.115, 0.16) * (1.0 - 0.4 * lit.g), vec3(1.0), water) + color * vec3(1.55, 0.98, 0.50) * lit.b * (0.8 + 0.4 * wear) * (1.0 + 1.3 * puddle);
        // A great Christmas tree, or the lanterns in its place.
        if (glow.w > 0.0) { vec2 off = metres - glow.xy; dark += color * vec3(1.40, 0.92, 0.52) * glow.w * exp(-dot(off, off) / (glow.z * glow.z)); }
        // Snow keeps a night from being quite dark.
        dark += color * vec3(0.07, 0.075, 0.09) * season.w * (1.0 - water);
        dark += color * vec3(0.012, 0.075, 0.042) * aurora * (1.0 - water);
        // Under a dusk sky the street lamps are already on.
        dark += color * vec3(1.55, 0.98, 0.50) * lit.b * 0.7 * cityAir.x;
        m.diffuse = mix(mix(day, dark, night) * (1.0 - puddle * (0.10 + 0.5 * glance)) + shine, cityHaze(night), cityHazeAmount(far));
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
    const sky = new Material({ translucent: false, fabric: {
      type: "TerraScopeCitySky", uniforms: { night: 0, cityAir: new Cartesian4(), sun: new Cartesian3(0, 0, 1), aurora: 0, clock: 0 },
      source: `${hazeGlsl("cityAir")}
      float skyHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float skyNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x), mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      ${AURORA_GLSL}
      czm_material czm_getMaterial(czm_materialInput materialInput) {
        czm_material m = czm_getDefaultMaterial(materialInput);
        float angle = -0.35 + 1.9208 * materialInput.st.y, up = sin(max(angle, 0.0));
        float turn = materialInput.st.x * 6.2831853;
        cityToward = cos(turn - atan(sun.y, sun.x));
        vec3 high = mix(mix(vec3(0.20, 0.44, 0.79), vec3(0.012, 0.018, 0.045), night), vec3(0.15, 0.19, 0.38), cityAir.x);
        vec3 color = mix(cityHaze(night), high, pow(smoothstep(0.0, 0.62, up), 0.55));
        if (aurora > 0.0) {
          // Stars, thinner towards the horizon.
          vec2 field = vec2(turn * 0.5 * cos(angle) + 3.0, angle) * 160.0; float star = skyHash(floor(field));
          color += vec3(0.75, 0.82, 1.0) * step(0.986, star) * smoothstep(0.30, 0.05, length(fract(field) - 0.5)) * smoothstep(0.04, 0.4, up) * (0.25 + 40.0 * (star - 0.986)) * aurora;
          color += cityAurora(turn, angle, clock) * aurora * 0.85;
        }
        vec2 p = vec2(cos(turn), sin(turn)) * cos(angle) / (up + 0.12);
        // Heaps with ragged edges: bent by a slower noise, down to small wisps.
        vec2 bent = p + 0.35 * vec2(skyNoise(p * 1.1 + 9.0), skyNoise(p * 1.1 + 21.0));
        float cloud = 0.46 * skyNoise(bent * 1.7 + 3.0) + 0.26 * skyNoise(bent * 3.9) + 0.14 * skyNoise(bent * 8.3) + 0.07 * skyNoise(bent * 17.0) + 0.045 * skyNoise(bent * 36.0) + 0.025 * skyNoise(bent * 75.0);
        // Thicker towards the Sun means shade on this side.
        vec2 sunward = bent + normalize(sun.xy + 1e-4) * 0.16;
        float beyond = 0.46 * skyNoise(sunward * 1.7 + 3.0) + 0.26 * skyNoise(sunward * 3.9) + 0.14 * skyNoise(sunward * 8.3) + 0.07;
        float shaded = smoothstep(-0.08, 0.16, beyond - cloud) * 0.6 + 0.4 * smoothstep(0.58, 0.82, cloud);
        color = mix(color, mix(mix(vec3(1.0, 0.99, 0.97), vec3(0.66, 0.71, 0.79), shaded), vec3(0.05, 0.055, 0.08), night), smoothstep(0.52, 0.68, cloud) * smoothstep(0.015, 0.14, up) * 0.86 * (1.0 - cityAir.x));
        // Clouds catch the low Sun from below.
        color = mix(color, mix(vec3(0.44, 0.33, 0.46), vec3(1.0, 0.52, 0.34), smoothstep(-0.5, 0.9, cityToward) * (1.0 - 0.6 * up)), cityAir.x * smoothstep(0.46, 0.74, cloud) * smoothstep(0.01, 0.14, up) * 0.8);
        // The air is bright around the Sun.
        vec3 way = vec3(cos(turn) * cos(angle), sin(turn) * cos(angle), sin(angle));
        float toSun = max(0.0, dot(way, sun));
        color += (vec3(1.0, 0.85, 0.60) * (0.16 * pow(toSun, 6.0) + 0.35 * pow(toSun, 90.0)) + vec3(1.0) * smoothstep(0.9994, 0.9998, toSun)) * (1.0 - max(cityAir.y, cityAir.z)) * mix(1.0 - night, 1.0, cityAir.x) * mix(vec3(1.0), vec3(1.0, 0.72, 0.45), cityAir.x);
        // Rain falls from one low sheet of cloud.
        vec3 sheet = cityHaze(night) * (0.72 + 0.45 * cloud);
        color = mix(color, mix(cityHaze(night), sheet, smoothstep(0.0, 0.22, up)), cityAir.y);
        float depth = FOG_TOP * exp(-max(cityAir.w, 0.0) / FOG_TOP) / max(up, 0.004);
        color = mix(color, cityHaze(night), cityAir.z * (1.0 - exp(-depth / 330.0 - 0.10 / (up + 0.10))));
        m.diffuse = color;
        m.alpha = 1.0;
        return m;
      }`,
    } });
    this.ground.uniforms.northern = options.around ? [1, 0.9, 0.15][LANDS[options.around.land]] : 0;
    this.ground.uniforms.land = options.around ? LANDS[options.around.land] : 0;
    this.materials = [this.ground, sky];

    const s = SHEET_M;
    this.add(geometry(new Float64Array([-s, -s, 0, s, -s, 0, s, s, 0, -s, s, 0]), new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), new Uint16Array([0, 1, 2, 0, 2, 3])),
      this.ground, ShadowMode.RECEIVE_ONLY);
    this.add(skyGeometry(), sky, ShadowMode.DISABLED);
    this.load();
    if (options.around) void this.surround(options.around).catch((error) => { console.warn("Nothing around the city.", error); this.awaited = false; this.plant(); });
  }

  private add(shape: Geometry, material: Material, shadows: ShadowMode): void {
    this.primitives.push(this.viewer.scene.primitives.add(new Primitive({
      geometryInstances: new GeometryInstance({ geometry: shape }), modelMatrix: this.frame, asynchronous: false, allowPicking: false, shadows, show: this.visible && !(shadows === ShadowMode.RECEIVE_ONLY && this.options.terrain),
      appearance: new MaterialAppearance({ material, flat: true, translucent: false, closed: false, materialSupport: MaterialAppearance.MaterialSupport.TEXTURED,
        renderState: { depthTest: { enabled: true }, depthMask: true, cull: { enabled: false } } }),
    })));
  }

  private async surround({ url, stride }: { url: string; stride: number }): Promise<void> {
    const response = await fetch(url);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const land = readAround(await unzipped(await response.arrayBuffer())), sea = await createImageBitmap(seaPicture(land));
    if (this.viewer.isDestroyed() || !this.materials.length) { sea.close(); return; }
    const material = new Material({ translucent: false, fabric: { type: "TerraScopeCityAround", uniforms: { night: 0, cityAir: new Cartesian4(), sun: new Cartesian3(0, 0, 1), season: new Cartesian4(), aurora: 0, land: this.ground.uniforms.land, extent: land.step * (land.nodes - 1) }, source: AROUND_GLSL } });
    this.materials.push(material);
    const { positions, normals, st, indices } = aroundMesh(land, stride);
    this.add(geometry(positions, normals, st, indices), material, ShadowMode.DISABLED);
    this.ground.uniforms.sea = this.texture(sea);
    this.ground.uniforms.seaHalf = land.step * (land.nodes - 1) / 2;
    if (land.close) {
      const relief = (x: number, y: number) => reliefAt(land, x, y);
      this.relief = relief;
      this.options.onTerrain?.({ at: relief, gentle: relief });
    }
    this.awaited = false;
    this.plant();
    this.behind();
    this.viewer.scene.requestRender();
  }

  /** Trees, once their places and the slopes that some stand on are known; palms apart, which look the same from everywhere. */
  private plant(): void {
    if (!this.treePlaces.length || this.trees || this.awaited) return;
    const { primitives } = this.viewer.scene, share = this.options.around?.palms ?? 0, leafy: number[] = [], palms: number[] = [];
    const bare = this.relief && this.options.around?.land === "fynbos" ? this.relief : null;
    for (let i = 0; i < this.treePlaces.length; i += 4) if (!bare || bare(this.treePlaces[i], this.treePlaces[i + 1]) < 12 || i % 28 === 0) (share && this.treePlaces[i + 3] * 1_013 % 1 < share ? palms : leafy).push(...this.treePlaces.subarray(i, i + 4));
    const stand = (places: number[]) => { const trees = primitives.add(new CityStreets({ trees: Float32Array.from(places) }, 0, this.frame, this.relief ?? this.standing)) as CityStreets; trees.streamed = this.relief !== null; trees.show = this.visible; return trees; };
    this.treePlaces = Float32Array.from(leafy);
    this.trees = stand(leafy);
    if (palms.length) { this.palms = stand(palms); this.palms.palms = true; }
  }

  private load(): void {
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
        this.buildings.style = reply.look;
        this.ground.uniforms.leafy = reply.green;
        this.behind();
      } else if (reply.type === "streets") {
        this.streets = this.viewer.scene.primitives.add(new CityStreets(reply.things, this.options.cars, this.frame, this.standing)) as CityStreets;
        this.streets.show = this.visible;
        this.lamps = reply.things.lamps ?? null;
        this.net = reply.things.paths ?? reply.things.net ?? null;
        this.behind();
      } else if (reply.type === "terrain") {
        const { terrain } = reply;
        this.terrain = terrain;
        this.mountains = this.viewer.scene.primitives.add(new CityTerrain(reply.chunks, reply, terrain.levels.map(({ x, y, nodes, step }) => [x, y, step * (nodes - 1) / 2]), terrain.base, this.frame)) as CityTerrain;
        this.mountains.uniforms = this.ground.uniforms;
        this.mountains.show = this.visible;
        if (this.shaded) this.send({ type: "sun", sun: this.shaded });
        this.options.onTerrain?.({ at: (x, y) => groundAt(terrain, x, y), gentle: (x, y) => gentleGround(terrain, x, y) });
        this.behind();
      } else if (reply.type === "festival") {
        this.festivePlaces = reply.places;
      } else if (reply.type === "walk") {
        this.walkWaits.splice(0).forEach((resolve) => resolve({ grid: this.offSlopes(reply.grid), set: reply.set }));
      } else if (reply.type === "map") {
        // Answered in the order asked.
        this.mapWaits.shift()?.(reply);
      } else if (reply.type === "shade") {
        this.mountains?.setShades(reply.shades);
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
        this.heights = this.texture(reply.heights, false);
        this.half = reply.half;
        this.ground.uniforms.heights = this.heights;
        if (reply.outpost) this.ground.uniforms.outpost = new Cartesian3(...reply.outpost);
        if (reply.trees.length) {
          this.treePlaces = Float32Array.from(reply.trees.flatMap(({ x, y, height, tone }) => [x, y, height, tone]));
          this.plant();
        }
        this.behind();
        this.send({ type: "light", shadow: this.shadow ?? null });
        this.refine();
        onGround({ levels: reply.roofs, half: reply.half });
      }
      this.viewer.scene.requestRender();
    };
    this.send({ type: "plan", url: url && new URL(url, location.href).href, terrain: this.options.terrain && new URL(this.options.terrain, location.href).href, size: textureSize, trees, reach, lamps: this.options.lamps });
  }

  /** Ground and sky are drawn last, only where nothing stands in front of them. */
  private behind(): void {
    if (this.mountains) this.viewer.scene.primitives.raiseToTop(this.mountains);
    // Mountains in the distance come before the sky and the sea.
    for (const primitive of [...this.primitives.slice(2), ...this.primitives.slice(0, 2)]) this.viewer.scene.primitives.raiseToTop(primitive);
    // Shades lie on the ground.
    if (this.life) this.viewer.scene.primitives.raiseToTop(this.life.shades);
  }

  /** Ground heights for what stands in the streets, or null where it is level. */
  private get standing(): ((x: number, y: number) => number) | null { const { terrain } = this; return terrain && ((x, y) => groundAt(terrain, x, y)); }

  /** The streets are level: nobody walks into the foot of a mountain. */
  private offSlopes(grid: WalkGrid): WalkGrid {
    const { relief } = this, side = Math.ceil(2 * grid.half / grid.cell), STEP = 8;
    if (relief) for (let row = 0; row < side; row += STEP) for (let column = 0; column < side; column += STEP) {
      if (relief((column + STEP / 2) * grid.cell - grid.half, (row + STEP / 2) * grid.cell - grid.half) < 0.3) continue;
      for (let r = row; r < Math.min(side, row + STEP); r++) for (let c = column; c < Math.min(side, column + STEP); c++) grid.bits[(r * side + c) >> 3] |= 1 << ((r * side + c) & 7);
    }
    return grid;
  }

  /** Where one can go on foot; worked out when first asked for. */
  walkGrid(): Promise<Walkable> {
    return this.walkable ??= new Promise((resolve) => { this.walkWaits.push(resolve); this.send({ type: "walk" }); });
  }

  /** A part of the city as a map, `size` pixels a side. */
  drawMap(window: PlanWindow, size: number): Promise<CityMap> { return new Promise((resolve) => { this.mapWaits.push(resolve); this.send({ type: "map", window, size }); }); }
  /** How many of the most people are about: see streetCrowd.ts. */
  busy = 1;
  /** Somebody is in the streets there, or nobody: people, cars, trees and pavements close by come with them. */
  setWalker(walker: { east: number; north: number } | null, set?: StreetSet, blocked?: Blocked): void {
    if (walker && !this.life && set && blocked) {
      const { primitives } = this.viewer.scene, small = window.innerWidth < 760;
      this.life = primitives.add(new StreetLife({ set, trees: this.treePlaces, net: this.net, streets: this.streets, frame: this.frame, blocked, ground: this.standing, east: walker.east, north: walker.north, people: this.options.terrain ? 14 : small ? 20 : 34, busy: this.busy, small, look: this.buildings?.style ?? 0 })) as StreetLife;
      primitives.add(this.life.shades);
      this.behind();
      const { life } = this;
      // Kept for the next walk.
      const east = Math.atan2(this.frame[13], this.frame[12]) > Math.PI / 2 && this.frame[14] > 0;
      if (east !== peopleEast) { people = null; peopleEast = east; }
      people ??= loadAvatars(small ? 6 : 20, east);
      people.then((cast) => { if (this.life === life) { life.setCast(cast); this.viewer.scene.requestRender(); } }, (error) => { if (peopleEast === east) people = null; console.warn("Nobody about in the streets.", error); });
      shops ??= loadShops(small);
      shops.then((pictures) => { if (this.buildings) { this.buildings.shops ??= { pictures, signs: drawSigns(tongueOf(this.options.url)) }; this.viewer.scene.requestRender(); } }, (error) => { shops = null; console.warn("Plain shop windows only.", error); });
    } else if (!walker && this.life) {
      const { primitives } = this.viewer.scene;
      primitives.remove(this.life.shades); primitives.remove(this.life);
      this.life = null;
    }
    for (const things of [this.trees, this.streets]) if (things) things.onFoot = this.life !== null;
    if (!this.life || !walker) return;
    this.life.walker = { east: walker.east, north: walker.north };
    const { night, wet } = this.ground.uniforms;
    Object.assign(this.life, { night, wet, busy: this.busy, heights: this.heights, half: this.half, air: this.air, season: this.season, strung: this.strung, sunLocal: this.sunLocal });
  }
  /** What makes a sound around the walker. */
  get heard() { return { cars: this.streets?.traffic ?? null, ...(this.life?.company ?? { trees: 0, people: 0 }) }; }
  /** Trunks, posts and parked cars beside the walker. */
  readonly posts = (east: number, north: number): boolean => this.life?.solid(east, north) ?? false;

  /** Stalls, and the great tree or lanterns: places not to walk into, x, y and radius. */
  get festiveBodies(): Array<[number, number, number]> {
    const { festive, festivePlaces: places } = this;
    if (!festive || !places) return [];
    const { spot, stalls } = places;
    return [[spot.x, spot.y, treeSize(spot.clear).wide * 0.86], ...Array.from({ length: stalls.length / 3 }, (_, i): [number, number, number] => [stalls[i * 3], stalls[i * 3 + 1], 1.4])];
  }

  private send(request: PlanRequest): void { this.worker?.postMessage(request); }

  private texture(image: ImageBitmap, smaller = true) {
    const texture = new Texture({ context: (this.viewer.scene as any).context, source: image, flipY: false,
      sampler: new Sampler({ minificationFilter: smaller ? TextureMinificationFilter.LINEAR_MIPMAP_LINEAR : TextureMinificationFilter.LINEAR, magnificationFilter: TextureMagnificationFilter.LINEAR, maximumAnisotropy: smaller ? 8 : 1 }) });
    if (smaller) texture.generateMipmap();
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
  get lively(): boolean { return (this.streets?.traffic?.count ?? 0) > 0 || this.life !== null; }

  /** All buildings are drawn. */
  get complete(): boolean { return (this.buildings?.complete ?? false) && (!this.options.terrain || Boolean(this.mountains?.townHalf)); }

  /** `sun`: towards it, Earth-fixed; `cast`: the scene's shadow map does the shadows. */
  setSun(sun: Cartesian3, night: number, cast = false, dusk = 0, conditions: Conditions = CLEAR, season: Season = "summer"): void {
    // No seasons in the tropics.
    if (this.options.around?.land === "tropic") season = "summer";
    const eye = Matrix4.multiplyByPoint(this.toCity, this.viewer.camera.positionWC, new Cartesian3());
    Cartesian4.fromElements(dusk, conditions.overcast, conditions.fog, eye.z, this.air);
    Cartesian4.fromElements(season === "spring" ? 1 : 0, season === "autumn" ? 1 : 0, season === "winter" ? 1 : 0, conditions.snow, this.season);
    for (const things of [this.buildings, this.streets, this.trees, this.palms]) if (things) { Cartesian3.clone(sun, things.sun); things.night = night; things.air = this.air; things.season = this.season; }
    if (this.buildings) this.buildings.wet = conditions.wet;
    Object.assign(this.ground.uniforms, { season: this.season, wet: conditions.wet });
    Matrix4.multiplyByPointAsVector(this.toCity, sun, this.sunLocal);
    if (this.options.terrain) {
      // The mountains' shade is worked out anew for each degree the Sun moves.
      const { x, y, z } = this.sunLocal, last = this.shaded;
      if (!last || last[0] * x + last[1] * y + last[2] * z < 0.99985) { this.shaded = [x, y, z]; if (this.terrain) this.send({ type: "sun", sun: this.shaded }); }
      if (this.mountains) {
        Cartesian3.clone(this.sunLocal, this.mountains.sunLocal); this.mountains.air = this.air; this.mountains.season = this.season;
        const footing = this.mountains.townHalf ? { shade: this.mountains.townShade, half: this.mountains.townHalf } : LEVEL;
        for (const things of [this.buildings, this.streets, this.trees]) if (things) things.footing = footing;
      }
    }
    const aurora = auroraAt(this.options.around?.aurora ?? 0, this.sunLocal.z, night, conditions.overcast, conditions.fog), clock = performance.now() / 1_000 % 20_000;
    for (const { uniforms } of this.materials) {
      uniforms.night = night; uniforms.sun = this.sunLocal; uniforms.cityAir = this.air; uniforms.aurora = aurora;
      if ("clock" in uniforms) uniforms.clock = clock;
      if ("extent" in uniforms) uniforms.season = this.season;
    }
    if (this.buildings) { this.buildings.heights = this.heights; this.buildings.half = this.half; this.buildings.march = !cast; }
  }

  /** Decorations for a feast, or none. `wished`: where the great tree should stand; `flying`: the sleigh is out. */
  setFestival(feast: Festival | null, wished: readonly [number, number], flying: boolean, place: string): void {
    if (feast && !this.festiveAsked && this.lamps) { this.festiveAsked = true; this.send({ type: "festival", wished }); }
    const { festivePlaces: places, lamps } = this, shown = places && lamps ? feast : null;
    if (this.festive && this.festive.feast !== shown) { this.viewer.scene.primitives.remove(this.festive); this.festive = null; }
    if (shown && !this.festive) {
      this.festive = this.viewer.scene.primitives.add(new CityFestive(shown, places!, lamps!, this.frame, this.standing, place, places!.towers ?? null)) as CityFestive;
      this.behind();
    }
    Cartesian4.fromElements(places?.spot.x ?? 0, places?.spot.y ?? 0, 58, shown ? 0.72 : 0, this.glow);
    Cartesian4.fromElements(places?.spot.x ?? 0, places?.spot.y ?? 0, this.options.terrain ? 520 : 1_300, shown ? (shown === "lunar" ? -1 : 1) * (this.options.terrain ? 0.12 : shown === "lunar" ? 0.28 : 0.42) : 0, this.strung);
    this.ground.uniforms.glow = this.glow;
    if (this.mountains) this.mountains.glow = this.glow;
    if (this.buildings) this.buildings.sparkle = shown ? 1 : 0;
    if (this.trees) this.trees.strung = this.strung;
    if (!this.festive) return;
    Object.assign(this.festive, { show: this.visible, night: this.ground.uniforms.night, air: this.air, season: this.season, thin: this.options.terrain ? 0.36 : 1, flying });
    Cartesian3.clone(this.sunLocal, this.festive.sunLocal);
  }

  /** Where the great tree stands, once known. */
  get festiveSpot(): { x: number; y: number; clear: number } | null { return this.festive ? this.festivePlaces?.spot ?? null : null; }

  /** Light of a firework at `at` (metres in the city's frame); black for none. */
  setBurst(at: Cartesian3, color: Cartesian3): void {
    Cartesian3.clone(at, this.ground.uniforms.burst);
    Cartesian3.clone(color, this.ground.uniforms.burstColor);
    for (const things of [this.buildings, this.streets, this.trees, this.palms]) if (things) { Cartesian3.clone(at, things.burst); Cartesian3.clone(color, things.burstColor); }
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (this.buildings) this.buildings.show = visible;
    for (const things of [this.streets, this.trees, this.palms]) if (things) things.show = visible;
    if (this.mountains) this.mountains.show = visible;
    if (this.festive) this.festive.show = visible;
    // Among mountains there is no level sheet.
    this.primitives.forEach((primitive, i) => { primitive.show = visible && !(i === 0 && this.options.terrain); });
  }

  dispose(): void {
    globalThis.clearTimeout(this.refineTimer);
    this.worker?.terminate();
    this.worker = null;
    if (this.viewer.isDestroyed()) return;
    this.setWalker(null);
    if (this.buildings) this.viewer.scene.primitives.remove(this.buildings);
    this.buildings = null;
    for (const things of [this.streets, this.trees, this.palms]) if (things) this.viewer.scene.primitives.remove(things);
    if (this.mountains) this.viewer.scene.primitives.remove(this.mountains);
    if (this.festive) this.viewer.scene.primitives.remove(this.festive);
    this.mountains = null;
    this.festive = null;
    this.streets = this.trees = this.palms = null;
    this.heights = null;
    for (const primitive of this.primitives.splice(0)) this.viewer.scene.primitives.remove(primitive);
    // A primitive leaves its material, and so the plan's textures, to its owner.
    for (const material of this.materials.splice(0)) if (!material.isDestroyed()) material.destroy();
  }
}
