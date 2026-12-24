import { BoundingSphere, Cartesian3, Cartesian4, ComponentDatatype, IndexDatatype, Matrix4, PrimitiveType, TextureMagnificationFilter, TextureMinificationFilter } from "cesium";
// @ts-expect-error -- exported by Cesium, not in its type definitions (see src/stars/cesiumRenderer.ts)
import { Sampler as CesiumSampler, Texture as CesiumTexture, TextureWrap } from "cesium";
import { Buffer, BufferUsage, DrawCommand, Pass, RenderState, ShaderProgram, VertexArray, type CesiumCommand, type Destroyable } from "../stars/cesiumRenderer.ts";
import { BURST_GLSL, HAZE_GLSL } from "./cityFacade.ts";
import { MEADOW_KEY } from "./cityPlan.ts";
import type { TerrainChunk, TerrainImage } from "./terrain.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Texture = Destroyable & { generateMipmap(): void };
export const Texture = CesiumTexture as new (options: Record<string, unknown>) => Texture;
export const Sampler = CesiumSampler as new (options: Record<string, unknown>) => unknown;

const VS = `
in vec3 a_position;
out vec3 v_place;
out vec3 v_positionEC;
void main() {
  v_place = a_position;
  v_positionEC = (czm_modelView * vec4(a_position, 1.0)).xyz;
  gl_Position = czm_projection * vec4(v_positionEC, 1.0);
}`;

const FS = `
in vec3 v_place;
in vec3 v_positionEC;
uniform vec3 u_level;
uniform float u_base;
uniform sampler2D u_relief;
uniform sampler2D u_cover;
uniform sampler2D u_shade;
uniform sampler2D u_plan;
uniform sampler2D u_noise;
uniform sampler2D u_light;
uniform sampler2D u_fine;
uniform sampler2D u_fineLight;
uniform vec3 u_finePlace;
uniform float u_fineDrawn;
uniform float u_planHalf;
uniform vec3 u_eye;
uniform vec3 u_sunLocal;
uniform vec4 u_air;
uniform vec4 u_season;
uniform float u_wet;
uniform float u_night;
uniform vec4 u_glow;
uniform vec3 u_burst;
uniform vec3 u_burstColor;
${HAZE_GLSL}
${BURST_GLSL}
float noise(vec2 p) { return texture(u_noise, p / 256.0).r; }
// Several sizes at once; the small ones even out by themselves from afar (the noise is a picture with smaller copies).
float rough(vec2 p, float size) {
  p /= size;
  return 0.42 * noise(p) + 0.27 * noise(p * 2.31 + 17.3) + 0.18 * noise(p * 5.37 + 41.9) + 0.13 * noise(p * 12.7 + 83.1);
}
void main() {
  vec2 uv = (v_place.xy - u_level.xy) / (2.0 * u_level.z) + 0.5;
  vec3 ray = v_place - u_eye;
  float far = length(ray);
  cityAt = v_place.z; cityThin = 0.36;
  cityToward = dot(normalize(ray.xy + 1e-5), normalize(u_sunLocal.xy + 1e-5));
  vec4 relief = texture(u_relief, uv), cover = texture(u_cover, uv);
  vec2 lean = (relief.xy * 255.0 - 128.0) / 127.0;
  vec3 n = normalize(vec3(lean, sqrt(max(0.02, 1.0 - dot(lean, lean)))));
  float steep = 1.0 - n.z, stands = (relief.b * 255.0 - 128.0) / 127.0, above = u_base + v_place.z;
  // Coordinates that do not stretch down a wall.
  vec2 across = normalize(vec2(-n.y, n.x) + 1e-4);
  vec2 wall = vec2(dot(v_place.xy, across), v_place.z * 1.15), flatly = v_place.xy;
  float upright = smoothstep(0.18, 0.42, steep);
  float patchy = rough(flatly, 260.0), grain = mix(rough(flatly, 21.0), rough(wall, 26.0), upright);
  float gully = rough(vec2(wall.x, wall.y * 0.22) + 40.0, 70.0);

  // Rock: gneiss, grey and rusty, in slanting beds; scree where it is less steep.
  float beds = rough(vec2(wall.x * 0.10, wall.y + wall.x * 0.18), 44.0);
  vec3 stone = mix(vec3(0.115, 0.104, 0.096), vec3(0.265, 0.235, 0.205), beds) * (0.62 + 0.76 * grain);
  stone = mix(stone, stone * vec3(1.22, 0.96, 0.76), smoothstep(0.55, 0.8, patchy));
  vec3 scree = vec3(0.235, 0.222, 0.205) * (0.70 + 0.6 * grain);
  vec3 ground = mix(scree, stone, smoothstep(0.10, 0.30, steep));

  // Meadows, yellower higher up.
  float high = smoothstep(2000.0, 2750.0, above + 260.0 * (patchy - 0.5));
  vec3 grass = mix(vec3(0.112, 0.148, 0.058), vec3(0.172, 0.160, 0.092), high) * (0.68 + 0.64 * grain);
  grass = mix(grass, vec3(0.205, 0.158, 0.082) * (0.7 + 0.6 * grain), u_season.y * 0.8);
  grass = mix(grass, grass * vec3(1.02, 1.14, 0.85), u_season.x * 0.6);
  grass = mix(grass, vec3(0.20, 0.165, 0.095) * (0.7 + 0.6 * grain), u_season.z * 0.8);
  ground = mix(ground, grass, smoothstep(0.25, 0.60, cover.g + 0.35 * (patchy - 0.5) + 0.2 * (grain - 0.5)) * (1.0 - smoothstep(0.30, 0.50, steep)));

  // The floor of the forest and, from afar, its crowns: spruce, stone pine and larch.
  float crowns = rough(flatly + 9.0, 11.0), wood = smoothstep(0.35, 0.65, cover.r + 0.25 * (crowns - 0.5));
  float larch = smoothstep(0.45, 0.62, rough(flatly + 300.0, 90.0) * 0.6 + 0.4 * crowns);
  vec3 trees = mix(vec3(0.022, 0.042, 0.018), vec3(0.055, 0.085, 0.026), crowns);
  trees = mix(trees, mix(vec3(0.075, 0.115, 0.030), vec3(0.27, 0.165, 0.040), u_season.y), larch * 0.75 * (1.0 - u_season.z));
  trees = mix(trees, vec3(0.10, 0.078, 0.052), larch * 0.75 * u_season.z);
  ground = mix(ground, trees, wood);

  // The town's own drawing: streets, tracks and water on a key colour that stands for the natural ground.
  vec2 at = v_place.xy / u_planHalf;
  float town = u_planHalf > 0.0 ? 1.0 - smoothstep(0.90, 0.98, length(at)) : 0.0;
  vec3 lit = vec3(0.0);
  float paved = 0.0, water = 0.0;
  if (town > 0.0) {
    vec2 near = (v_place.xy - u_finePlace.xy) / u_finePlace.z;
    float close = u_fineDrawn * (1.0 - smoothstep(0.90, 0.98, max(abs(near.x), abs(near.y))));
    vec3 drawn = mix(texture(u_plan, at * 0.5 + 0.5).rgb, texture(u_fine, near * 0.5 + 0.5).rgb, close);
    lit = mix(texture(u_light, at * 0.5 + 0.5).rgb, texture(u_fineLight, near * 0.5 + 0.5).rgb, close) * town;
    const vec3 KEY = vec3(${MEADOW_KEY.map((v) => (v / 255).toFixed(4)).join(", ")});
    float key = clamp((drawn.g - max(drawn.r, drawn.b)) / (KEY.g - max(KEY.r, KEY.b)), 0.0, 1.0);
    vec3 made = clamp((drawn - KEY * key) / max(1.0 - key, 0.05), 0.0, 1.0);
    water = town * (1.0 - key) * step(0.05, made.b - made.r);
    paved = town * (1.0 - key) - water;
    // Between the houses gardens, gravel and paving by turns.
    vec3 yard = mix(grass * 0.95, vec3(0.225, 0.222, 0.212) * (0.75 + 0.5 * grain), smoothstep(0.54, 0.65, rough(flatly + 71.0, 26.0) + 0.16 * lit.g));
    ground = mix(ground, yard, max(cover.a, 0.5 * smoothstep(0.05, 0.30, lit.g)) * (1.0 - wood) * town);
    ground = mix(ground, pow(made, vec3(2.2)) * (0.78 + 0.44 * grain), town * (1.0 - key));
    // A mountain stream, white over its stones.
    ground = mix(ground, mix(vec3(0.17, 0.23, 0.22), vec3(0.62, 0.68, 0.68), smoothstep(0.50, 0.75, rough(flatly * vec2(1.0, 0.6), 5.0))), water);
  }

  // Snow: always on glaciers and high up, lower in the cold seasons, never on walls too steep to hold it.
  float line = 3180.0 - 820.0 * u_season.x - 420.0 * u_season.y - 2600.0 * u_season.z - 2900.0 * u_season.w;
  float holds = 1.0 - smoothstep(0.24, 0.47, steep - 0.22 * (gully - 0.5) + 0.12 * stands - 0.10 * smoothstep(3300.0, 4300.0, above));
  float lies = smoothstep(-260.0, 320.0, above - line + 520.0 * (patchy - 0.5) - 260.0 * stands) * holds;
  float ice = smoothstep(0.35, 0.70, cover.b + 0.3 * (patchy - 0.5)) * (1.0 - smoothstep(0.40, 0.58, steep - 0.15 * (gully - 0.5)));
  float white = max(lies, ice);
  white *= 1.0 - 0.62 * wood * (0.4 + 0.6 * crowns);
  white *= 1.0 - 0.75 * paved * (1.0 - 0.4 * u_season.w);
  white *= 1.0 - water;
  // Old ice shows blue and grey in its crevasses.
  float cracks = smoothstep(0.60, 0.74, rough(vec2(dot(flatly, normalize(n.xy + 1e-4)) * 1.0, dot(flatly, across) * 0.16), 40.0)) * ice * smoothstep(0.03, 0.12, steep);
  vec3 snow = mix(vec3(0.80, 0.85, 0.91) * (0.93 + 0.12 * grain), vec3(0.40, 0.53, 0.62), 0.55 * cracks);
  float bareIce = ice * (1.0 - smoothstep(2500.0, 2900.0, above + 300.0 * (patchy - 0.5))) * (1.0 - max(u_season.z, u_season.w));
  snow = mix(snow, vec3(0.36, 0.38, 0.39) * (0.7 + 0.6 * grain), 0.75 * bareIce);
  ground = mix(ground, snow, white);
  ground *= 1.0 - 0.35 * u_wet * (1.0 - white) * (1.0 - water);

  // The small ups and downs that the heights do not hold.
  float bump = (1.0 - white * 0.75) * (1.0 - paved) * mix(0.35, 1.0, upright);
  n = normalize(n + bump * (vec3(grain, noise(wall / 9.0 + 5.0), beds) - 0.5) * vec3(1.1, 1.1, 0.5));
  float shade = texture(u_shade, uv).r, sun = max(0.0, dot(n, u_sunLocal)) * shade * (1.0 - min(1.0, lit.r) * 0.9);
  float hollow = clamp(1.0 + 0.40 * stands, 0.55, 1.2) * (1.0 - 0.45 * lit.g);
  vec3 day = ground * (citySunColor() * sun + citySkyColor(0.5 + 0.5 * n.z) * hollow * mix(vec3(1.0), vec3(0.86, 0.98, 1.16), 0.7 * white));
  // By night the snow still tells the mountains from the sky.
  float moon = 0.45 + 0.75 * max(0.0, dot(n, normalize(vec3(0.55, 0.35, 0.75))));
  vec3 dark = ground * vec3(0.042, 0.051, 0.084) * moon * hollow;
  float lamps = max(u_night, min(1.0, 1.7 * u_night * u_air.x));
  vec3 color = mix(day, dark, u_night) + ground * vec3(1.55, 0.72, 0.24) * lit.b * lamps;
  if (u_glow.w > 0.0) { vec2 off = v_place.xy - u_glow.xy; color += ground * vec3(1.55, 0.72, 0.24) * u_glow.w * exp(-dot(off, off) / (u_glow.z * u_glow.z)) * lamps; }
  if (u_burstColor.r + u_burstColor.g + u_burstColor.b > 0.002) color += ground * cityBurst(v_place, n, u_burst, u_burstColor);
  float hidden = max(cityHazeAmount(far), smoothstep(12500.0, 16200.0, max(abs(v_place.x), abs(v_place.y))));
  // Far slopes turn blue before they turn pale.
  vec3 air = pow(cityHaze(u_night), vec3(2.2)) * mix(vec3(0.70, 0.86, 1.08), vec3(1.0), max(smoothstep(0.25, 0.85, hidden), max(u_air.x, u_air.z)));
  // Sunlit snow is far brighter than all else: it must not burn out.
  color = 0.93 * (1.0 - exp(-color * mix(1.30, 1.02, white)));
  out_FragColor = vec4(pow(mix(color, air, hidden), vec3(1.0 / 2.2)), 1.0);
}`;

/** Even noise that repeats without a seam. */
function noiseImage(): TerrainImage {
  const size = 256, pixels = new Uint8Array(size * size * 4);
  let state = 20260223;
  for (let i = 0; i < pixels.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = state >>> 24; pixels[i + 3] = 255;
  }
  return { size, pixels };
}

interface FrameState { context: any; camera: { positionWC: Cartesian3 }; passes: { render: boolean }; commandList: CesiumCommand[] }

/** The ground of a city among mountains (a Cesium scene primitive), in place of the level sheet of cityScenery.ts. */
export class CityTerrain {
  show = true;
  /** The town's drawing (cityScenery.ts keeps it) and all that cities share: a Cesium material's uniforms. */
  uniforms: Record<string, any> | null = null;
  readonly sunLocal = new Cartesian3(0, 0, 1);
  air = new Cartesian4();
  /** Middle, reach and strength of a feast's lights (cityScenery.ts). */
  glow = new Cartesian4();
  season = new Cartesian4();
  private readonly frame: Matrix4;
  private readonly toCity: Matrix4;
  private readonly eye = new Cartesian3();
  private readonly base: number;
  private readonly places: Cartesian3[];
  private chunks: TerrainChunk[];
  private images: { relief: TerrainImage[]; cover: TerrainImage[] } | null;
  private shades: TerrainImage[] | null = null;
  private noise: Texture | null = null;
  private relief: Texture[] = [];
  private cover: Texture[] = [];
  private shade: Texture[] = [];
  private commands: Array<CesiumCommand & Record<string, any>> | null = null;
  private resources: Destroyable[] = [];
  private destroyed = false;

  /** `places`: middle and half side of each level. */
  constructor(chunks: TerrainChunk[], images: { relief: TerrainImage[]; cover: TerrainImage[] }, places: [number, number, number][], base: number, frame: Matrix4) {
    this.chunks = chunks;
    this.images = images;
    this.places = places.map((place) => new Cartesian3(...place));
    this.base = base;
    this.frame = frame;
    this.toCity = Matrix4.inverseTransformation(frame, new Matrix4());
  }

  /** Where the Sun reaches, by level (terrain.ts: shadeImage). */
  setShades(shades: TerrainImage[]): void { this.shades = shades; }

  /** The town level's shade and its place, for what stands on it. */
  get townShade(): unknown { return this.shade[1] ?? null; }
  get townHalf(): number { return this.shade[1] ? this.places[1].z : 0; }

  private texture(context: unknown, { size, pixels }: TerrainImage, repeat = false): Texture {
    const texture = new Texture({ context, width: size, height: size, source: { width: size, height: size, arrayBufferView: pixels }, flipY: false,
      sampler: new Sampler({ minificationFilter: TextureMinificationFilter.LINEAR_MIPMAP_LINEAR, magnificationFilter: TextureMagnificationFilter.LINEAR, maximumAnisotropy: 4, ...(repeat ? { wrapS: TextureWrap.REPEAT, wrapT: TextureWrap.REPEAT } : {}) }) });
    texture.generateMipmap();
    return texture;
  }

  update(frameState: FrameState): void {
    if (this.destroyed || !this.show || !frameState.passes.render) return;
    const { context } = frameState;
    if (this.images) {
      this.relief = this.images.relief.map((image) => this.texture(context, image));
      this.cover = this.images.cover.map((image) => this.texture(context, image));
      this.noise = this.texture(context, noiseImage(), true);
      this.images = null;
    }
    if (this.shades) {
      for (const old of this.shade) old.destroy();
      this.shade = this.shades.map((image) => this.texture(context, image));
      this.shades = null;
    }
    // Not before it is known where the Sun shines.
    if (!this.shade.length || !this.uniforms) return;
    this.commands ??= this.build(context);
    Matrix4.multiplyByPoint(this.toCity, frameState.camera.positionWC, this.eye);
    frameState.commandList.push(...this.commands);
  }

  private build(context: any): Array<CesiumCommand & Record<string, any>> {
    const shader = ShaderProgram.fromCache({ context, vertexShaderSource: VS, fragmentShaderSource: FS, attributeLocations: { a_position: 0 } });
    this.resources.push(shader);
    const own = (name: string) => () => { const value = this.uniforms![name]; return typeof value === "string" ? context.defaultTexture : value; };
    const commands = this.chunks.map(({ vertices, indices, center, radius, level }) => {
      const vertexArray = new VertexArray({ context,
        indexBuffer: Buffer.createIndexBuffer({ context, typedArray: indices, usage: BufferUsage.STATIC_DRAW, indexDatatype: IndexDatatype.UNSIGNED_INT }),
        attributes: [{ index: 0, vertexBuffer: Buffer.createVertexBuffer({ context, typedArray: vertices, usage: BufferUsage.STATIC_DRAW }), componentsPerAttribute: 3, componentDatatype: ComponentDatatype.FLOAT, strideInBytes: 12, offsetInBytes: 0 }] });
      this.resources.push(vertexArray);
      return new DrawCommand({
        vertexArray, shaderProgram: shader, owner: this, primitiveType: PrimitiveType.TRIANGLES, count: indices.length, modelMatrix: this.frame, pass: Pass.OPAQUE,
        boundingVolume: new BoundingSphere(Matrix4.multiplyByPoint(this.frame, new Cartesian3(...center), new Cartesian3()), radius), castShadows: false, receiveShadows: level === 1,
        renderState: RenderState.fromCache({ depthTest: { enabled: true }, depthMask: true, cull: { enabled: true } }),
        uniformMap: {
          u_level: () => this.places[level], u_noise: () => this.noise, u_base: () => this.base, u_relief: () => this.relief[level], u_cover: () => this.cover[level], u_shade: () => this.shade[level],
          u_plan: own("plan"), u_light: own("light"), u_fine: own("fine"), u_fineLight: own("fineLight"), u_finePlace: own("finePlace"), u_fineDrawn: own("fineDrawn"),
          u_planHalf: () => level === 1 && this.uniforms!.drawn ? this.uniforms!.half : 0,
          u_eye: () => this.eye, u_sunLocal: () => this.sunLocal, u_air: () => this.air, u_season: () => this.season, u_glow: () => this.glow, u_wet: own("wet"), u_night: own("night"), u_burst: own("burst"), u_burstColor: own("burstColor"),
        },
      }) as CesiumCommand & Record<string, any>;
    });
    this.chunks = [];
    return commands;
  }

  isDestroyed(): boolean { return this.destroyed; }

  destroy(): void {
    for (const resource of [...this.resources, ...this.relief, ...this.cover, ...this.shade, ...(this.noise ? [this.noise] : [])]) if (!resource.isDestroyed()) resource.destroy();
    this.resources = []; this.relief = []; this.cover = []; this.shade = []; this.noise = null;
    this.commands = null;
    this.uniforms = null;
    this.destroyed = true;
  }
}

/** Ground of a level city: nothing to stand on, no mountains in the Sun's way. */
export interface Footing { shade: unknown; half: number }
export const LEVEL: Footing = { shade: null, half: 0 };
/** In a vertex shader: how much sun mountains let through at a place. */
export const SHADE_GLSL = `
uniform sampler2D u_shade;
uniform float u_shadeHalf;
float mountainSun(vec2 p) { return u_shadeHalf > 0.0 ? textureLod(u_shade, p / (2.0 * u_shadeHalf) + 0.5, 0.0).r : 1.0; }
`;
