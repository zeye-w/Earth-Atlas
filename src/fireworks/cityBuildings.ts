import { BoundingSphere, Cartesian2, Cartesian3, Cartesian4, Color, ComponentDatatype, IndexDatatype, Matrix4, PrimitiveType, TextureMagnificationFilter, TextureMinificationFilter } from "cesium";
import { Buffer, BufferUsage, DrawCommand, Pass, RenderState, ShaderProgram, VertexArray, type CesiumCommand, type Destroyable } from "../stars/cesiumRenderer.ts";
import { cityLean } from "../performance.ts";
import { LEVEL, Sampler, SHADE_GLSL, Texture, type Footing } from "./cityTerrain.ts";
import { BURST_GLSL, FACADE_GLSL } from "./cityFacade.ts";
import { FITTINGS, LANDMARK_TINTS, PLAIN, ROOFS, TINTS, VERTEX_BYTES, type MeshChunk } from "./cityMesh.ts";

const tintList = [...TINTS.glass, ...TINTS.masonry, TINTS.plain, ...TINTS.pearl, ...TINTS.fittings, ...TINTS.roofs, ...TINTS.landmarks].map((css) => {
  const { red, green, blue } = Color.fromCssColorString(css);
  return `vec3(${red.toFixed(4)}, ${green.toFixed(4)}, ${blue.toFixed(4)})`;
});

const VS = `
in vec2 a_across;
in vec2 a_heightNumber;
in vec4 a_normalTint;
in float a_ground;
in vec2 a_wall;
out vec2 v_wall;
flat out float v_top;
out float v_ground;
out float v_sun;
out vec3 v_place;
out vec3 v_positionEC;
out vec3 v_normalEC;
flat out vec3 v_facing;
flat out float v_number;
flat out float v_tint;
${SHADE_GLSL}
void main() {
  v_place = vec3(a_across, a_heightNumber.x) * 0.1;
  v_ground = a_ground;
  v_wall = a_wall * 0.01;
  v_top = v_place.z;
  v_sun = mountainSun(v_place.xy);
  v_facing = a_normalTint.xyz;
  v_number = a_heightNumber.y;
  v_tint = a_normalTint.w * 127.0;
  v_positionEC = (czm_modelView * vec4(v_place.xy, v_place.z + a_ground, 1.0)).xyz;
  v_normalEC = czm_normal * a_normalTint.xyz;
  gl_Position = czm_projection * vec4(v_positionEC, 1.0);
}`;

const FS = `
in vec3 v_place;
in float v_ground;
in vec2 v_wall;
flat in float v_top;
in float v_sun;
in vec3 v_positionEC;
in vec3 v_normalEC;
flat in vec3 v_facing;
flat in float v_number;
flat in float v_tint;
uniform vec3 u_sunLocal;
uniform vec3 u_eye;
uniform vec4 u_air;
uniform vec4 u_season;
uniform float u_wet;
uniform float u_thin;
uniform float u_sparkle;
uniform float u_style;
uniform sampler2D u_heights;
uniform float u_half;
uniform float u_top;
uniform sampler2D u_shops;
uniform sampler2D u_signs;
uniform float u_shopped;
uniform float u_march;
uniform bool u_lean;
uniform float u_night;
uniform vec2 u_occupancy;
uniform vec3 u_burst;
uniform vec3 u_burstColor;
const vec3 CITY_TINTS[${tintList.length}] = vec3[${tintList.length}](${tintList.join(", ")});
${FACADE_GLSL}
${BURST_GLSL}
void main() {
  vec3 tint = CITY_TINTS[clamp(int(v_tint + 0.5), 0, ${tintList.length - 1})];
  vec3 n = normalize(v_facing), ray = vec3(v_place.xy, v_place.z + v_ground) - u_eye;
  float far = length(ray);
  cityAt = v_place.z + v_ground; cityThin = u_thin; citySunShare = v_sun; cityWall = vec3(v_wall, v_top);
  cityToward = dot(normalize(ray.xy + 1e-5), normalize(u_sunLocal.xy + 1e-5));
  vec3 color = v_tint > ${(LANDMARK_TINTS - 0.5).toFixed(1)}
    ? cityLandmark(v_place, n, ray / far, far, tint, v_tint - ${LANDMARK_TINTS}.0, u_night, u_march)
    : v_tint > ${(ROOFS - 0.5).toFixed(1)}
    ? cityIronRoof(v_place, n, far, tint, v_number, u_night, u_march)
    : v_tint > ${(FITTINGS - 0.5).toFixed(1)}
    ? cityFitting(v_place, n, far, tint, v_number, step(${(FITTINGS + 1.5).toFixed(1)}, v_tint), u_night, u_march)
    : cityFacade(v_place, n, ray / far, far, tint, v_number, u_night, u_march);
  // For a feast the landmarks glitter, as the Eiffel Tower does on the hour.
  if (u_sparkle > 0.0 && (v_tint > ${(LANDMARK_TINTS - 0.5).toFixed(1)} || (v_tint > ${(PLAIN - 0.5).toFixed(1)} && v_tint < ${(PLAIN + 2.5).toFixed(1)} && v_number < 0.5))) {
    float size = max(1.5, far * 0.0024); vec3 cell = floor((v_place + n * 0.3) / size);
    float spark = cityHash(cell.xy + cell.z * vec2(17.0, 59.0) + floor(u_sparkle * 3.0 + cityHash(cell.yz + cell.x * 7.0)) * vec2(3.1, 7.7));
    color += vec3(3.4, 3.1, 2.5) * step(0.965, spark) * u_night * step(length(fract((v_place + n * 0.3) / size).xz - 0.5), 0.42);
  }
  if (u_burstColor.r + u_burstColor.g + u_burstColor.b > 0.002) {
    color += cityBurst(vec3(v_place.xy, v_place.z + v_ground), normalize(v_facing), u_burst, u_burstColor) * 0.8;
    // Curtain walls mirror it.
    if (tint.b > tint.r + 0.015) color += u_burstColor * cityBurstGlint(vec3(v_place.xy, v_place.z + v_ground), v_positionEC, normalize(v_normalEC), u_burst, 40.0) * 0.5;
  }
  out_FragColor = vec4(czm_linearToSrgb(color) * tint, 1.0);
}`;

function shopTextures(context: unknown, pictures: ImageBitmap, signs: HTMLCanvasElement): [Texture, Texture] {
  const smooth = { minificationFilter: TextureMinificationFilter.LINEAR_MIPMAP_LINEAR, magnificationFilter: TextureMagnificationFilter.LINEAR };
  return [new Texture({ context, source: pictures, flipY: false, sampler: new Sampler(smooth) }), new Texture({ context, source: signs, flipY: false, sampler: new Sampler({ ...smooth, maximumAnisotropy: 4 }) })].map((texture) => { texture.generateMipmap(); return texture; }) as [Texture, Texture];
}

interface FrameState { context: unknown; camera: { positionWC: Cartesian3 }; passes: { render: boolean }; commandList: CesiumCommand[]; afterRender: Array<() => boolean> }

/** Squares sent to the graphics card per frame: the city fills in without a hitch. */
const UPLOADS_PER_FRAME = 3;
/** What stands on the roofs follows, in smaller pieces. */
const FITTING_UPLOADS_PER_FRAME = 8;

/** The city's buildings, drawn straight from cityMesh.ts's packed vertices (a Cesium scene primitive). */
export class CityBuildings {
  show = true;
  night = 0;
  readonly occupancy = new Cartesian2(1, 1);
  /** Towards the Sun, Earth-fixed. */
  readonly sun = new Cartesian3(0, 0, 1);
  /** Dusk, grey sky, fog and the eye's height (cityFacade.ts: hazeGlsl). */
  air = new Cartesian4();
  /** Spring, autumn, winter and lying snow; and how wet everything is. */
  season = new Cartesian4();
  wet = 0;
  /** Landmarks glitter. */
  sparkle = 0;
  /** How the older houses look (cityStyle.ts). */
  style = 0;
  /** Mountains around: their shade, and clearer air. */
  footing: Footing = LEVEL;
  /** Roof heights around (cityFacade.ts: HEIGHTS_GLSL), over a square of this half side; and whether shadows are worked out from them. */
  heights: unknown = null;
  half = 0;
  private readonly top: number;
  march = true;
  private readonly sunLocal = new Cartesian3(0, 0, 1);
  private readonly eye = new Cartesian3();
  private readonly toCity: Matrix4;
  /** A bursting firework, in the city's frame, and its light. */
  readonly burst = new Cartesian3(0, 0, 300);
  readonly burstColor = new Cartesian3();
  private waiting: MeshChunk[];
  private readonly frame: Matrix4;
  private commands: Array<CesiumCommand & Record<string, any>> = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  detailed = new Set<string>();
  private readonly sites = new Map<unknown,{id:string;detail:boolean}>();
  private readonly reach = new Map<unknown, number>();
  private resources: Destroyable[] = [];
  private shader: Destroyable | null = null;
  /** Pictures of shops and their signs, once somebody walks by. */
  shops: { pictures: ImageBitmap; signs: HTMLCanvasElement } | null = null;
  private shopping: ReturnType<typeof shopTextures> | null = null;
  private destroyed = false;

  constructor(chunks: MeshChunk[], frame: Matrix4) {
    // The buildings before what is on their roofs, the middle first.
    this.waiting = [...chunks].sort((a, b) => Number(Boolean(a.reach)) - Number(Boolean(b.reach)) || Math.hypot(a.center[0], a.center[1]) - Math.hypot(b.center[0], b.center[1]));
    this.frame = frame;
    this.top = Math.max(0, ...chunks.map(({ center, radius }) => center[2] * 2 || radius)) + 3;
    this.toCity = Matrix4.inverseTransformation(frame, new Matrix4());
  }

  /** All buildings are on the graphics card. */
  get complete(): boolean { return !this.waiting.length || Boolean(this.waiting[0].reach); }

  update(frameState: FrameState): void {
    if (this.destroyed || !this.show || !frameState.passes.render) return;
    for (const chunk of this.waiting.splice(0, this.complete ? FITTING_UPLOADS_PER_FRAME : UPLOADS_PER_FRAME)) this.upload(chunk, frameState.context);
    if (this.shops && !this.shopping) this.resources.push(...this.shopping = shopTextures(frameState.context, this.shops.pictures, this.shops.signs));
    // More to come: ask for another frame.
    if (this.waiting.length) frameState.afterRender.push(() => true);
    Matrix4.multiplyByPointAsVector(this.toCity, this.sun, this.sunLocal);
    Matrix4.multiplyByPoint(this.toCity, frameState.camera.positionWC, this.eye);
    // Nearest first, so what stands behind is mostly skipped before its facade is worked out.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const eye = frameState.camera.positionWC, away = ({ boundingVolume }: Record<string, any>) => Cartesian3.distance(eye, boundingVolume.center) - boundingVolume.radius;
    for (const command of this.commands.sort((a, b) => away(a) - away(b))) {
      const site=this.sites.get(command);
      if (site && this.detailed.has(site.id)!==site.detail) continue;
      if (away(command) < (this.reach.get(command) ?? Infinity)) frameState.commandList.push(command);
    }
  }

  private upload(chunk: MeshChunk, context: unknown): void {
    const vertexBuffer = Buffer.createVertexBuffer({ context, typedArray: new Uint8Array(chunk.vertices), usage: BufferUsage.STATIC_DRAW });
    const indexBuffer = Buffer.createIndexBuffer({ context, typedArray: chunk.indices, usage: BufferUsage.STATIC_DRAW, indexDatatype: IndexDatatype.UNSIGNED_INT });
    const shared = { vertexBuffer, strideInBytes: VERTEX_BYTES };
    const vertexArray = new VertexArray({ context, indexBuffer, attributes: [
      { ...shared, index: 0, componentsPerAttribute: 2, componentDatatype: ComponentDatatype.SHORT, offsetInBytes: 0 },
      { ...shared, index: 1, componentsPerAttribute: 2, componentDatatype: ComponentDatatype.UNSIGNED_SHORT, offsetInBytes: 4 },
      { ...shared, index: 2, componentsPerAttribute: 4, componentDatatype: ComponentDatatype.BYTE, normalize: true, offsetInBytes: 8 },
      chunk.ground ? { index: 3, vertexBuffer: Buffer.createVertexBuffer({ context, typedArray: chunk.ground, usage: BufferUsage.STATIC_DRAW }), componentsPerAttribute: 1, componentDatatype: ComponentDatatype.FLOAT, strideInBytes: 4, offsetInBytes: 0 }
        : { index: 3, value: [0], componentsPerAttribute: 1 },
      { ...shared, index: 4, componentsPerAttribute: 2, componentDatatype: ComponentDatatype.UNSIGNED_SHORT, offsetInBytes: 12 },
    ] });
    this.shader ??= ShaderProgram.fromCache({ context, vertexShaderSource: VS, fragmentShaderSource: FS, attributeLocations: { a_across: 0, a_heightNumber: 1, a_normalTint: 2, a_ground: 3, a_wall: 4 } });
    this.resources.push(vertexArray);
    const center = Matrix4.multiplyByPoint(this.frame, new Cartesian3(...chunk.center), new Cartesian3());
    const command = new DrawCommand({
      vertexArray, shaderProgram: this.shader, owner: this, primitiveType: PrimitiveType.TRIANGLES, count: chunk.indices.length,
      boundingVolume: new BoundingSphere(center, chunk.radius), modelMatrix: this.frame, pass: Pass.OPAQUE,
      castShadows: true, receiveShadows: true,
      renderState: RenderState.fromCache({ depthTest: { enabled: true }, depthMask: true, cull: { enabled: true } }),
      uniformMap: { u_occupancy: () => this.occupancy, u_sunLocal: () => this.sunLocal, u_eye: () => this.eye, u_air: () => this.air, u_season: () => this.season, u_wet: () => this.wet, u_sparkle: () => this.sparkle && this.night > 0.2 ? 1 + performance.now() / 1000 % 1000 : 0, u_style: () => this.style, u_shade: () => this.footing.shade ?? (context as { defaultTexture: unknown }).defaultTexture, u_shadeHalf: () => this.footing.half, u_thin: () => this.footing.half ? 0.36 : 1, u_heights: () => this.heights ?? (context as { defaultTexture: unknown }).defaultTexture, u_half: () => this.heights ? this.half : 0, u_top: () => this.top, u_shops: () => this.shopping?.[0] ?? (context as { defaultTexture: unknown }).defaultTexture, u_signs: () => this.shopping?.[1] ?? (context as { defaultTexture: unknown }).defaultTexture, u_shopped: () => this.shopping ? 1 : 0, u_march: () => this.march ? 1 : 0, u_lean: cityLean, u_night: () => this.night, u_burst: () => this.burst, u_burstColor: () => this.burstColor },
    });
    this.commands.push(command);
    const id=chunk.detailFor ?? chunk.fallbackFor;
    if (id) this.sites.set(command,{id,detail:!!chunk.detailFor});
    if (chunk.reach) this.reach.set(command, chunk.reach);
  }

  isDestroyed(): boolean { return this.destroyed; }

  destroy(): void {
    // Vertex arrays own their buffers.
    for (const resource of this.resources) if (!resource.isDestroyed()) resource.destroy();
    if (this.shader && !this.shader.isDestroyed()) this.shader.destroy();
    this.resources = [];
    this.sites.clear();
    this.reach.clear();
    this.commands = [];
    this.waiting = [];
    this.destroyed = true;
  }
}
