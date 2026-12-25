// @ts-expect-error -- exported by cesium.js, missing from its type declarations.
import { TextureWrap } from "cesium";
import { BoundingSphere, Cartesian3, ComponentDatatype, IndexDatatype, Matrix4, PixelDatatype, PixelFormat, PrimitiveType, TextureMagnificationFilter, TextureMinificationFilter } from "cesium";
import { Buffer as GpuBuffer, BufferUsage, DrawCommand, Pass, RenderState, ShaderProgram, VertexArray, type CesiumCommand, type Destroyable } from "../stars/cesiumRenderer.ts";
import { HAZE_GLSL, HEIGHTS_GLSL } from "./cityFacade.ts";
import { Sampler, Texture } from "./cityTerrain.ts";

/** One of the people in public/data/people (scripts/people/build.mjs): lengths in metres, times in seconds, places in people.bin as [byte, count]. */
export interface AvatarInfo { name: string; /** Metres walked in one round of the walk. */ stride: number; /** Length of the round of standing about. */ rest: number; /** The hand that holds an umbrella. */ hand: [number, number, number]; vertices: [number, number]; near: [number, number]; far: [number, number]; poses: number }
export interface AvatarList { bones: number; frames: number; span: number; people: AvatarInfo[] }
export interface AvatarSet extends AvatarList { bin: ArrayBuffer; pictures: ImageBitmap[] }

export function checkAvatars(list: AvatarList, bytes: number): AvatarList {
  const whole = list?.bones > 0 && list.frames > 0 && list.people?.length > 0 && list.people.every(({ vertices, near, far, poses, stride }) =>
    stride > 0.5 && vertices[0] + vertices[1] * 24 <= bytes && near[0] + near[1] * 2 <= bytes && far[0] + far[1] * 2 <= bytes && poses + list.frames * 3 * list.bones * 24 <= bytes);
  if (!whole) throw new Error("Unexpected people data");
  return list;
}

const BASE = "/data/people/";
/** Fetches the people, all or only so many; nobody is about where that fails. */
export async function loadAvatars(most: number): Promise<AvatarSet> {
  const get = async (name: string) => { const response = await fetch(BASE + name); if (!response.ok) throw new Error("People HTTP " + response.status); return response; };
  const [list, bin] = await Promise.all([get("people.json").then((response) => response.json() as Promise<AvatarList>), get("people.bin").then((response) => response.arrayBuffer())]);
  checkAvatars(list, bin.byteLength);
  // Women and men by turns.
  const women = list.people.filter(({ name }) => name.includes("Female")), men = list.people.filter(({ name }) => !name.includes("Female")), people = list.people.map((_, i) => (i % 2 ? men : women)[i >> 1]).filter(Boolean).slice(0, most);
  const pictures = await Promise.all(people.map(async ({ name }) => createImageBitmap(await (await get(name + ".webp")).blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" })));
  return { ...list, people, bin, pictures };
}

const VS = `
in vec3 a_corner;
in vec3 a_normal;
in vec2 a_uv;
in vec4 a_bones;
in vec4 a_weights;
in vec4 a_place;
in vec4 a_gait;
uniform sampler2D u_poses;
uniform vec3 u_size;
uniform float u_wet;
uniform float u_rest;
uniform float u_time;
uniform vec3 u_sunLocal;
uniform sampler2D u_heights;
uniform float u_half;
uniform float u_top;
const bool u_lean = true;
out vec3 v_place;
out vec3 v_normal;
out vec3 v_positionEC;
out vec2 v_uv;
flat out float v_who;
flat out vec2 v_lit;
${HEIGHTS_GLSL}
mat4 pose(float clip, float share) {
  // Between two of the frames that were kept.
  float at = fract(share) * u_size.y, first = floor(at), part = at - first;
  int a = int(clip * u_size.y + first), b = int(clip * u_size.y + mod(first + 1.0, u_size.y));
  mat4 sum = mat4(0.0);
  for (int i = 0; i < 4; i++) {
    if (a_weights[i] <= 0.0) continue;
    int bone = int(a_bones[i] + 0.5) * 3;
    for (int row = 0; row < 3; row++) sum[row] += a_weights[i] * mix(texelFetch(u_poses, ivec2(bone + row, a), 0), texelFetch(u_poses, ivec2(bone + row, b), 0), part);
  }
  return sum;
}
void main() {
  // a_gait: height of the ground, how far through a pair of steps (0 to 1), how much they walk, who it is; its whole part times 0.01 adds to the size.
  float walk = clamp(a_gait.z, 0.0, 1.0), who = fract(a_gait.w), size = 0.9 + 0.01 * floor(a_gait.w);
  mat4 rows = mat4(0.0);
  if (walk > 0.02 || u_wet > 0.35) rows += pose(u_wet > 0.35 ? 2.0 : 0.0, a_gait.y) * (u_wet > 0.35 ? 1.0 : walk);
  if (walk < 0.98 && u_wet <= 0.35) rows += pose(1.0, u_time / u_rest + who * 7.0) * (walk > 0.02 ? 1.0 - walk : 1.0);
  vec4 corner = vec4(a_corner * u_size.z, 1.0);
  vec3 p = vec3(dot(rows[0], corner), dot(rows[1], corner), dot(rows[2], corner)) * size, n = vec3(dot(rows[0].xyz, a_normal), dot(rows[1].xyz, a_normal), dot(rows[2].xyz, a_normal));
  vec2 ahead = a_place.zw, right = vec2(ahead.y, -ahead.x);
  vec3 at = vec3(a_place.xy + right * p.x + ahead * p.y, p.z + a_gait.x);
  v_place = at; v_uv = a_uv; v_who = who;
  v_normal = vec3(right * n.x + ahead * n.y, n.z);
  vec3 middle = vec3(a_place.xy, a_gait.x + 1.0);
  v_lit = vec2(citySunlit(middle, vec3(0.0, 0.0, 0.3)), citySky(middle, vec3(0.0, 0.0, 1.0)));
  v_positionEC = (czm_modelView * vec4(at, 1.0)).xyz;
  gl_Position = czm_projection * vec4(v_positionEC, 1.0);
}`;
const FS = `
in vec3 v_place;
in vec3 v_normal;
in vec3 v_positionEC;
in vec2 v_uv;
flat in float v_who;
flat in vec2 v_lit;
uniform sampler2D u_picture;
uniform float u_night;
uniform float u_reach;
uniform float u_thin;
uniform float u_wet;
uniform vec3 u_eye;
uniform vec3 u_sunLocal;
uniform vec4 u_air;
uniform vec4 u_season;
${HAZE_GLSL}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  float far = length(v_positionEC);
  if (hash(gl_FragCoord.xy) < smoothstep(u_reach * 0.86, u_reach, far)) discard;
  vec4 texel = texture(u_picture, v_uv);
  if (texel.a < 0.42) discard;
  vec3 ray = normalize(v_place - u_eye), n = normalize(v_normal);
  if (dot(n, ray) > 0.0) n = -n;
  cityAt = v_place.z; cityThin = u_thin;
  cityToward = dot(normalize(ray.xy + 1e-5), normalize(u_sunLocal.xy + 1e-5));
  // Clothes in several shades, so that nobody meets a double; faces and hands as they are.
  vec3 paint = texel.rgb;
  float skin = smoothstep(0.10, 0.20, paint.r - paint.b) * smoothstep(0.02, 0.07, paint.g - paint.b) * smoothstep(0.02, 0.08, paint.r - paint.g), cloth = v_uv.x < 0.624 ? 1.0 - skin : 0.0, dye = fract(v_who * 7.31);
  vec3 other = dye < 0.34 ? paint : dye < 0.56 ? paint.bgr : dye < 0.78 ? mix(vec3(dot(paint, vec3(0.3, 0.5, 0.2))), paint, 0.25) : mix(paint.grb, vec3(dot(paint, vec3(0.3, 0.5, 0.2))), 0.55);
  paint = mix(paint, other * (0.78 + 0.40 * fract(v_who * 23.7)), cloth);
  vec3 base = pow(paint, vec3(2.2)) * (1.0 - 0.25 * u_wet * cloth);
  float facing = dot(n, u_sunLocal), lit = v_lit.x * step(0.02, u_sunLocal.z), feet = smoothstep(-0.2, 1.0, v_place.z);
  // Skin lets a little light round its edge.
  float sun = max(0.0, mix(facing, 0.82 * facing + 0.18, 0.4 + 0.5 * skin)), rim = pow(1.0 - max(0.0, -dot(n, ray)), 3.0);
  vec3 day = citySunColor() * lit * (sun + 0.22 * rim * max(0.0, dot(ray, u_sunLocal))) + citySkyColor(0.5 + 0.5 * n.z) * mix(0.62, 1.0, v_lit.y) * mix(0.75, 1.05, feet) + vec3(0.05, 0.045, 0.04) * lit;
  vec3 dark = vec3(0.030, 0.034, 0.052) + vec3(0.17, 0.105, 0.048) * (0.60 + 0.40 * n.z) + vec3(0.05, 0.055, 0.07) * u_season.w;
  vec3 color = base * mix(day, dark, u_night);
  vec3 h = normalize(u_sunLocal - ray);
  color += citySunColor() * lit * (1.0 - u_night) * 0.05 * (0.3 + skin) * pow(max(0.0, dot(n, h)), 22.0);
  out_FragColor = vec4(pow(mix(color, pow(cityHaze(u_night), vec3(2.2)), cityHazeAmount(far)), vec3(1.0 / 2.2)), 1.0);
}`;
const LOCATIONS = { a_corner: 0, a_normal: 1, a_uv: 2, a_bones: 3, a_weights: 4, a_place: 5, a_gait: 6 };
const ROW = 8;
type Moving = Destroyable & { copyFromArrayView(view: Float32Array, offset?: number): void };
interface Troop { rows: Float32Array; count: number; buffer: Moving; command: CesiumCommand & { instanceCount: number } }

/** Draws many people from a few models: with all their corners close by, with fewer farther off. */
export class Avatars {
  readonly set: AvatarSet;
  private readonly most: number;
  private readonly troops: Troop[] = [];
  private readonly resources: Destroyable[] = [];

  /** `most`: of each one; `uniforms`: what they share with the street (streetLife.ts). */
  constructor(context: unknown, set: AvatarSet, most: number, frame: Matrix4, uniforms: Record<string, () => unknown>) {
    this.set = set; this.most = most;
    const { bones, frames, span, people, bin, pictures } = set, shader = ShaderProgram.fromCache({ context, vertexShaderSource: VS, fragmentShaderSource: FS, attributeLocations: LOCATIONS });
    this.resources.push(shader);
    people.forEach((person, i) => {
      const usage = BufferUsage.STATIC_DRAW, corners = GpuBuffer.createVertexBuffer({ context, typedArray: new Uint8Array(bin, person.vertices[0], person.vertices[1] * 24), usage });
      const poses = new Texture({ context, width: bones * 3, height: frames * 3, pixelFormat: PixelFormat.RGBA, pixelDatatype: PixelDatatype.HALF_FLOAT, flipY: false, source: { width: bones * 3, height: frames * 3, arrayBufferView: new Uint16Array(bin, person.poses, frames * 3 * bones * 12) },
        sampler: new Sampler({ wrapS: TextureWrap.CLAMP_TO_EDGE, wrapT: TextureWrap.CLAMP_TO_EDGE, minificationFilter: TextureMinificationFilter.NEAREST, magnificationFilter: TextureMagnificationFilter.NEAREST }) });
      const picture = new Texture({ context, source: pictures[i], flipY: false, sampler: new Sampler({ minificationFilter: TextureMinificationFilter.LINEAR_MIPMAP_LINEAR, magnificationFilter: TextureMagnificationFilter.LINEAR, maximumAnisotropy: 4 }) });
      picture.generateMipmap();
      this.resources.push(poses, picture);
      for (const [at, count] of [person.near, person.far]) {
        const rows = new Float32Array(most * ROW), buffer = GpuBuffer.createVertexBuffer({ context, typedArray: rows, usage: BufferUsage.STREAM_DRAW }) as Moving;
        const indexBuffer = GpuBuffer.createIndexBuffer({ context, typedArray: new Uint16Array(bin, at, count), usage, indexDatatype: IndexDatatype.UNSIGNED_SHORT });
        const vertex = { vertexBuffer: corners, strideInBytes: 24 }, instance = { vertexBuffer: buffer, componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 4, strideInBytes: ROW * 4, instanceDivisor: 1 };
        const vertexArray = new VertexArray({ context, indexBuffer, attributes: [
          { ...vertex, index: 0, componentsPerAttribute: 3, componentDatatype: ComponentDatatype.SHORT, normalize: true, offsetInBytes: 0 }, { ...vertex, index: 1, componentsPerAttribute: 3, componentDatatype: ComponentDatatype.BYTE, normalize: true, offsetInBytes: 8 },
          { ...vertex, index: 2, componentsPerAttribute: 2, componentDatatype: ComponentDatatype.UNSIGNED_SHORT, normalize: true, offsetInBytes: 12 }, { ...vertex, index: 3, componentsPerAttribute: 4, componentDatatype: ComponentDatatype.UNSIGNED_BYTE, normalize: false, offsetInBytes: 16 },
          { ...vertex, index: 4, componentsPerAttribute: 4, componentDatatype: ComponentDatatype.UNSIGNED_BYTE, normalize: true, offsetInBytes: 20 }, { ...instance, index: 5, offsetInBytes: 0 }, { ...instance, index: 6, offsetInBytes: 16 },
        ] });
        this.resources.push(vertexArray);
        const size = new Cartesian3(bones, frames, span);
        const command = new DrawCommand({
          vertexArray, shaderProgram: shader, owner: this, primitiveType: PrimitiveType.TRIANGLES, count, instanceCount: 0, boundingVolume: new BoundingSphere(Matrix4.getTranslation(frame, new Cartesian3()), 4_500), modelMatrix: frame, pass: Pass.OPAQUE, castShadows: false,
          renderState: RenderState.fromCache({ depthTest: { enabled: true }, depthMask: true, cull: { enabled: false } }), uniformMap: { ...uniforms, u_poses: () => poses, u_picture: () => picture, u_size: () => size, u_rest: () => person.rest },
        }) as Troop["command"];
        this.troops.push({ rows, count: 0, buffer, command });
      }
    });
  }

  clear(): void { for (const troop of this.troops) troop.count = 0; }

  /** `phase` and `who` from 0 to 1. */
  add(model: number, close: boolean, x: number, y: number, sin: number, cos: number, z: number, phase: number, walk: number, who: number): void {
    const troop = this.troops[model * 2 + (close ? 0 : 1)];
    if (troop.count >= this.most) return;
    // Between 0.93 and 1.05 of the model's size.
    troop.rows.set([x, y, sin, cos, z, phase, walk, 3 + Math.floor(who * 131 % 1 * 12.99) + Math.min(0.999, who)], troop.count++ * ROW);
  }
  static sizeOf(who: number): number { return 0.9 + 0.01 * (3 + Math.floor(who * 131 % 1 * 12.99)); }

  draw(list: CesiumCommand[]): void {
    for (const { rows, count, buffer, command } of this.troops) {
      if (!count) continue;
      buffer.copyFromArrayView(rows.subarray(0, count * ROW));
      command.instanceCount = count;
      list.push(command);
    }
  }

  destroy(): void { for (const resource of this.resources.splice(0)) if (!resource.isDestroyed()) resource.destroy(); }
}
