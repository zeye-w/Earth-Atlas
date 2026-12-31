import { BoundingSphere, Cartesian3, Cartesian4, ComponentDatatype, IndexDatatype, Matrix4, PrimitiveType } from "cesium";
import { Buffer, BufferUsage, DrawCommand, Pass, RenderState, ShaderProgram, VertexArray, type CesiumCommand, type Destroyable } from "../stars/cesiumRenderer.ts";
import { BURST_GLSL, HAZE_GLSL } from "./cityFacade.ts";
import { LEVEL, SHADE_GLSL, type Footing } from "./cityTerrain.ts";
import { NEAR_CARS_M, NEAR_LAMPS_M, NEAR_TREES_M } from "./streetLife.ts";
import { StopLines, HALF_CYCLE, AMBER, TURN, peopleAbout } from "../worldStreetLife.ts";
import { BODY, Traffic, type StreetNet } from "./cityTraffic.ts";

/** What stands and moves in the streets, from the worker: lamps as x, y, heading; boats as x, y, heading, length. */
export interface StreetThings { /** The streets on the ground only, for those on foot, where `net` has viaducts too. */ paths?: StreetNet; walks?:Float32Array; crossings?:Float32Array; net?: StreetNet; lamps?: Float32Array; boats?: Float32Array; /** x, y, height, tone from 0 to 1. */ trees?: Float32Array }

/** Surfaces, told apart in the shader. */
const PAINT = 0, WINDOW = 1, WHITE_LIGHT = 2, RED_LIGHT = 3, METAL = 4, LAMP = 5, SHADE = 6, LEAVES = 7, BARK = 8, NEEDLES = 9;
type Corner = readonly [number, number, number];

/** A small model: x to the right, y ahead, z up, in shares of the instance's width, length and height. */
class Model {
  readonly vertices: number[] = [];
  readonly indices: number[] = [];
  /** Counter-clockwise from outside. */
  face(corners: readonly Corner[], part: number, spread: readonly (readonly [number, number])[] = []): this {
    const [a, b, c] = corners, u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n) || 1, first = this.vertices.length / 9;
    corners.forEach((corner, i) => this.vertices.push(...corner, ...n.map((w) => w / size), part, ...(spread[i] ?? [0, 0])));
    for (let i = 1; i + 1 < corners.length; i++) this.indices.push(first, first + i, first + i + 1);
    return this;
  }
  /** Between a lower and an upper rectangle ([west, east, back, front, height]); no underside. */
  block(low: readonly number[], high: readonly number[], sides: number, roof = sides): this {
    const [w, e, s, n, z] = low, [W, E, S, N, Z] = high;
    this.face([[w, s, z], [e, s, z], [E, S, Z], [W, S, Z]], sides).face([[e, s, z], [e, n, z], [E, N, Z], [E, S, Z]], sides);
    this.face([[e, n, z], [w, n, z], [W, N, Z], [E, N, Z]], sides).face([[w, n, z], [w, s, z], [W, S, Z], [W, N, Z]], sides);
    return this.face([[W, S, Z], [E, S, Z], [E, N, Z], [W, N, Z]], roof);
  }
  /** A light shining along y by `way`: a square turned to the eye in the shader. */
  light(x: number, y: number, z: number, way: 1 | -1, part: number): this {
    const at: Corner = [x, y, z], square = [[way, -1], [-way, -1], [-way, 1], [way, 1]] as const;
    const first = this.vertices.length / 9;
    for (const corner of square) this.vertices.push(...at, 0, way, 0, part, ...corner);
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    return this;
  }
}

const car = () => {
  const model = new Model().face([[-0.56, -0.53, 0.05], [0.56, -0.53, 0.05], [0.56, 0.53, 0.05], [-0.56, 0.53, 0.05]], SHADE)
    .block([-0.5, 0.5, -0.5, 0.5, 0.14], [-0.48, 0.48, -0.49, 0.48, 0.60], PAINT).block([-0.46, 0.46, -0.36, 0.22, 0.60], [-0.38, 0.38, -0.27, 0.06, 1], WINDOW, PAINT);
  for (const x of [-0.34, 0.34]) model.light(x, 0.515, 0.42, 1, WHITE_LIGHT).light(x, -0.515, 0.45, -1, RED_LIGHT);
  return model;
};
/** In metres: an instance's sizes are 1. The arm reaches ahead. */
const lamp = () => new Model().block([-0.09, 0.09, -0.09, 0.09, 0], [-0.06, 0.06, -0.06, 0.06, 8.6], METAL).block([-0.05, 0.05, 0, 2.2, 8.5], [-0.05, 0.05, 0, 2.2, 8.62], METAL)
  .block([-0.16, 0.16, 1.6, 2.5, 8.38], [-0.14, 0.14, 1.6, 2.5, 8.54], METAL)
  .light(0, 2.05, 8.36, 1, LAMP);
// Parts 10–13 are paint and signal lenses, 14–17 are clothing, face and limbs.
function pedestrian() {
  const m=new Model().block([-.16,.16,-.11,.11,.77],[-.21,.21,-.12,.12,1.4],14)
    .block([-.09,.09,-.08,.12,1.41],[-.12,.12,-.11,.13,1.67],15)
    .block([-.13,.13,-.13,.1,1.62],[-.09,.09,-.1,.08,1.73],16);
  for(const side of [-1,1]) {
    const leg=side*.095,arm=side*.25;
    m.block([leg-.065,leg+.065,-.08,.14,0],[leg-.08,leg+.08,-.09,.09,.84],16)
      .block([arm-.05,arm+.05,-.05,.05,.78],[arm-.065,arm+.065,-.08,.08,1.38],17);
  }
  return m;
}
function signal() {
  const m=new Model().block([-.08,.08,-.08,.08,0],[-.07,.07,-.07,.07,4],METAL)
    .block([-.25,.25,-.19,.19,3],[-.25,.25,-.19,.19,4.45],SHADE);
  for(let i=0;i<3;i++) m.light(0,.21,3.3+i*.42,1,11+i);
  return m;
}
const boat = () => {
  const hull = (z: number, wide: number, bow: number): Corner[] => [[-wide, -0.5, z], [wide, -0.5, z], [wide, 0.22, z], [0, bow, z], [-wide, 0.22, z]];
  const low = hull(0, 0.4, 0.44), high = hull(0.42, 0.5, 0.5), model = new Model();
  for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; model.face([low[i], low[j], high[j], high[i]], PAINT); }
  return model.face(high, METAL).block([-0.36, 0.36, -0.38, 0.12, 0.42], [-0.34, 0.34, -0.37, 0.08, 0.82], WINDOW, PAINT).block([-0.2, 0.2, -0.12, 0.05, 0.82], [-0.18, 0.18, -0.1, 0.02, 1.05], PAINT)
    .light(0, 0.1, 1.1, 1, WHITE_LIGHT).light(0, -0.4, 0.7, -1, WHITE_LIGHT);
};

/** A round, uneven crown on a stem: 1 wide and 1 high. The shader breaks its outline up into leaves. */
export const tree = () => {
  const COLUMNS = 7, ROWS = 5, model = new Model().block([-0.035, 0.035, -0.035, 0.035, 0], [-0.02, 0.02, -0.02, 0.02, 0.4], BARK), first = model.vertices.length / 9;
  for (let row = 0; row <= ROWS; row++) {
    const angle = -Math.PI / 2 + Math.PI * row / ROWS;
    for (let column = 0; column <= COLUMNS; column++) {
      const turn = column % COLUMNS / COLUMNS * 2 * Math.PI, bump = 1 + 0.16 * Math.sin(turn * 3 + row * 2.1) * Math.cos(angle) + 0.09 * Math.sin(turn * 5 - row * 1.7) * Math.cos(angle);
      const x = Math.cos(turn) * Math.cos(angle), y = Math.sin(turn) * Math.cos(angle), z = Math.sin(angle);
      // Widest below the middle, drawn in towards the top.
      model.vertices.push(x * bump * 0.5 * (1.04 - 0.16 * z), y * bump * 0.5 * (1.04 - 0.16 * z), 0.60 + z * 0.40 * (0.94 + 0.06 * bump), x, y, z, LEAVES, 0, 0);
      if (row < ROWS && column < COLUMNS) { const a = first + row * (COLUMNS + 1) + column, b = a + COLUMNS + 1; model.indices.push(a, a + 1, b + 1, a, b + 1, b); }
    }
  }
  return model;
};

/** Spruce, stone pine or larch: three skirts of branches. */
export const fir = () => {
  const SIDES = 6, model = new Model().block([-0.05, 0.05, -0.05, 0.05, 0], [-0.03, 0.03, -0.03, 0.03, 0.2], BARK);
  for (const [low, high, wide] of [[0.10, 0.56, 0.5], [0.36, 0.80, 0.37], [0.62, 1, 0.23]]) {
    const first = model.vertices.length / 9, slope = wide / (high - low), long = Math.hypot(1, slope);
    for (let i = 0; i <= SIDES; i++) {
      const turn = i % SIDES / SIDES * 2 * Math.PI + low * 3, x = Math.cos(turn), y = Math.sin(turn), reach = wide * (i % 2 ? 0.86 : 1);
      model.vertices.push(x * reach, y * reach, low + (i % 2 ? 0.03 : 0), x / long, y / long, slope / long, NEEDLES, 0, 0, x * 0.02, y * 0.02, high, x / long, y / long, slope / long, NEEDLES, 0, 0);
      if (i < SIDES) { const a = first + i * 2; model.indices.push(a, a + 2, a + 3, a, a + 3, a + 1); }
    }
  }
  return model;
};

/** A coconut palm: a thin leaning stem and drooping fronds, seen from both sides. `fronds`: how many; `parts`: how many pieces each. */
export const palm = (fronds = 13, parts = 3) => {
  const model = new Model().block([-0.035, 0.035, -0.035, 0.035, 0], [0.05, 0.085, -0.02, 0.02, 0.5], BARK).block([0.05, 0.085, -0.02, 0.02, 0.5], [0.09, 0.115, -0.015, 0.015, 0.88], BARK);
  for (let i = 0; i < fronds; i++) {
    const turn = (i + 0.3 * (i % 2)) / fronds * 2 * Math.PI, c = Math.cos(turn), s = Math.sin(turn), up = [0.13, 0.05, 0.09][i % 3], width = (t: number) => 0.095 * Math.sin(Math.PI * (0.16 + 0.80 * t));
    const at = (t: number, side: number): Corner => { const r = 0.52 * t, z = 0.87 + up * Math.sin(Math.PI * Math.min(1, t * 1.25)) - (0.17 + 0.05 * (i % 3)) * t * t; return [0.1 + c * r - s * side * width(t), s * r + c * side * width(t), z]; };
    for (let k = 0; k < parts; k++) { const a = at(k / parts, -1), b = at((k + 1) / parts, -1), d = at((k + 1) / parts, 1), e = at(k / parts, 1); model.face([a, b, d, e], LEAVES).face([e, d, b, a], LEAVES); }
  }
  return model;
};

/** The same crown for far away, where it is some twenty pixels high: a quarter of the corners, and no stem. */
export const plainTree = () => {
  const COLUMNS = 5, model = new Model(), ring = (angle: number, turned: number) => {
    const first = model.vertices.length / 9;
    for (let column = 0; column < COLUMNS; column++) {
      const turn = (column + turned) / COLUMNS * 2 * Math.PI, x = Math.cos(turn) * Math.cos(angle), y = Math.sin(turn) * Math.cos(angle), z = Math.sin(angle);
      // A little wider, for the sides cut off between so few corners.
      model.vertices.push(x * 0.56 * (1.04 - 0.16 * z), y * 0.56 * (1.04 - 0.16 * z), 0.60 + z * 0.40, x, y, z, LEAVES, 0, 0);
    }
    return first;
  };
  const low = ring(-0.45, 0), high = ring(0.55, 0.5), poles = model.vertices.length / 9;
  model.vertices.push(0, 0, 0.20, 0, 0, -1, LEAVES, 0, 0, 0, 0, 1, 0, 0, 1, LEAVES, 0, 0);
  for (let i = 0; i < COLUMNS; i++) { const j = (i + 1) % COLUMNS; model.indices.push(poles, low + j, low + i, low + i, low + j, high + i, low + j, high + j, high + i, high + i, high + j, poles + 1); }
  return model;
};
/** Two bare cones for a far spruce, stone pine or larch. */
export const plainFir = () => {
  const SIDES = 5, model = new Model();
  for (const [low, high, wide] of [[0.10, 0.70, 0.47], [0.44, 1, 0.33]]) {
    const first = model.vertices.length / 9, slope = wide / (high - low), long = Math.hypot(1, slope);
    for (let i = 0; i < SIDES; i++) { const turn = i / SIDES * 2 * Math.PI + low * 3, x = Math.cos(turn), y = Math.sin(turn); model.vertices.push(x * wide, y * wide, low, x / long, y / long, slope / long, NEEDLES, 0, 0); }
    model.vertices.push(0, 0, high, 0, 0, 1, NEEDLES, 0, 0);
    for (let i = 0; i < SIDES; i++) model.indices.push(first + i, first + (i + 1) % SIDES, first + SIDES);
  }
  return model;
};

/** Trees are drawn by the square they stand in, metres a side: whole squares out of the picture are left out, and far ones drawn plain. */
const GROVE_M = 500;
/** Closer than this, metres from above and on foot, trees have all their corners. */
const FULL_TREES_M = 600, FULL_TREES_AFOOT_M = 380;
/** Some trees that stand together: the first and how many in the new order, and a circle round them. */
export interface Grove { from: number; count: number; x: number; y: number; radius: number; /** Height of the ground there. */ z: number }
/** `trees`: x, y, height and tone of each. Returns them in the order of their squares. */
export function plantGroves(trees: Float32Array): { order: number[]; groves: Grove[] } {
  const squares = new Map<string, number[]>();
  for (let i = 0; i < trees.length / 4; i++) { const key = Math.floor(trees[i * 4] / GROVE_M) + "," + Math.floor(trees[i * 4 + 1] / GROVE_M), list = squares.get(key); if (list) list.push(i); else squares.set(key, [i]); }
  const order: number[] = [], groves: Grove[] = [];
  for (const list of squares.values()) {
    const xs = list.map((i) => trees[i * 4]), ys = list.map((i) => trees[i * 4 + 1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
    groves.push({ from: order.length, count: list.length, x, y, z: 0, radius: Math.max(...list.map((i) => Math.hypot(trees[i * 4] - x, trees[i * 4 + 1] - y) + trees[i * 4 + 2])) });
    order.push(...list);
  }
  return { order, groves };
}

const VS = `
in vec3 a_corner;
in vec4 a_normalPart;
in vec2 a_spread;
in vec4 a_place;
in vec4 a_body;
// Metres the ground lies above the city's middle, and how much it rises per metre ahead.
in vec2 a_ground;
uniform vec3 u_eye;
out float v_sun;
uniform float u_reach;
uniform float u_clock;
uniform vec4 u_strung;
uniform float u_gap;
uniform float u_night;
out vec3 v_place;
out vec3 v_normal;
out vec3 v_positionEC;
out vec2 v_spread;
flat out float v_part;
flat out float v_paint;
flat out float v_kept;
${SHADE_GLSL}
void main() {
  vec2 ahead = a_place.zw, right = vec2(ahead.y, -ahead.x);
  vec3 p = a_corner;
  // Buses and vans: windows all along.
  if (a_normalPart.w == ${WINDOW}.0 || (a_normalPart.w == ${PAINT}.0 && p.z > 0.9)) { if (a_body.z > 2.2 && a_body.z < 4.0) p.y = sign(p.y + 0.12) * 0.485; }
  float part=a_normalPart.w;
  vec3 normal=a_normalPart.xyz;
  if(part>=14.0) {
    // Walk there and back along the slope. Negative spans use the red interval.
    float span=abs(a_body.w), travel, turned, pace=1.0;
    if(a_body.w<0.0) {
      float t=mod(u_clock+a_body.x, ${4*HALF_CYCLE}.0);
      float progress=clamp((mod(t,${2*HALF_CYCLE}.0)-${HALF_CYCLE+2}.0)/20.0,0.0,1.0);
      turned=t<${2*HALF_CYCLE}.0?1.0:0.0;
      travel=(1.0-2.0*turned)*(2.0*progress-1.0);
    } else {
      // walkPeriod in worldStreetLife.ts.
      float leg=span<=4.9?8.0:span<=7.8?12.0:span<=10.7?16.0:24.0;
      float t=mod(u_clock+a_body.x,2.0*leg), back=step(leg,t);
      t-=back*leg;
      travel=(1.0-2.0*back)*(2.0*min(t/(leg-${TURN}),1.0)-1.0);
      turned=back+smoothstep(leg-${TURN},leg,t);
      pace=clamp((1.0-abs(travel))*span*2.0,0.0,1.0);
    }
    float stride=sin(travel*span*4.8)*sign(p.x)*pace;
    if(part==16.0 && p.z<.85) p.y+=stride*(.85-p.z)*.34;
    if(part==17.0) p.y-=stride*(1.4-p.z)*.39;
    float c=cos(turned*3.14159265), s=sin(turned*3.14159265);
    mat2 turn=mat2(c,s,-s,c);
    p.xy=turn*p.xy;
    normal.xy=turn*normal.xy;
    p.y+=travel*span;
  } else p *= a_body.xyz;
  vec3 at = vec3(a_place.xy + right * p.x + ahead * p.y, p.z + a_ground.x + a_ground.y * p.y);
  v_sun = mountainSun(a_place.xy);
  vec3 middle = (czm_modelView * vec4(a_place.xy, 1.0 + a_ground.x, 1.0)).xyz;
  float far = length(middle);
  v_place = at;
  v_normal = vec3(right * normal.x + ahead * normal.y, normal.z);
  v_part = a_normalPart.w;
  v_paint = a_body.w;
  if(part>=14.0) v_paint=a_body.y;
  if(part>=11.0 && part<=13.0) {
    float tick=mod(u_clock+a_body.w,${2*HALF_CYCLE}.0);
    v_paint=tick<${HALF_CYCLE-AMBER}.0?11.0:tick<${HALF_CYCLE}.0?12.0:13.0;
  }
  v_positionEC = (czm_modelView * vec4(at, 1.0)).xyz;
  v_spread = a_spread;
  if (a_spread.x != 0.0) {
    // Lights are round and turned to the eye, and stay visible as sparks from far off.
    bool street = a_normalPart.w == ${LAMP}.0;
    float lamps = min(1.0, 1.7 * u_night);
    float size = street ? max(0.24 + 0.16 * lamps, far * 0.0015 * lamps) : max(0.12 + 0.05 * lamps, far * 0.00115 * lamps);
    if(part>=11.0) size=max(.17,far*.00135);
    vec3 way = normalize(czm_normal * v_normal);
    // Not through the car: only from where it shines to.
    if (!street && dot(way, v_positionEC) > 0.0) size = 0.0;
    v_positionEC += vec3(-a_normalPart.y * a_spread.x, a_spread.y, 0.0) * size - normalize(v_positionEC) * (size + 0.3);
  }
  gl_Position = czm_projection * vec4(v_positionEC, 1.0);
  // No tree right in front of the camera on a wooded slope.
  if (u_shadeHalf > 0.0 && a_normalPart.w > ${LEAVES - 0.5} && far < u_gap) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  // Close to somebody on foot streetLife.ts draws trees, cars and lamps, with every leaf and wheel; one gives way to the other bit by bit.
  float apart = distance(a_place.xy, u_eye.xy), edge = a_normalPart.w > ${LEAVES - 0.5} ? ${NEAR_TREES_M}.0 : ${NEAR_CARS_M}.0;
  // Boats have metal too, but are longer than 1.
  bool lamp = a_normalPart.w == ${LAMP}.0 || (a_normalPart.w == ${METAL}.0 && a_body.y < 1.5);
  if (lamp) { edge = ${NEAR_LAMPS_M}.0; apart = far; }
  v_kept = u_gap < 10.0 && (lamp || a_normalPart.w != ${METAL}.0) ? smoothstep(edge * 0.86, edge, apart) : 1.0;
  if (v_kept <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  // Cars do not drive through somebody on foot.
  if (u_gap < 10.0 && far < 3.6 && (a_normalPart.w < ${METAL - 0.5} || a_normalPart.w == ${SHADE}.0)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  // The market around the great tree has no other trees in it.
  if (u_strung.w != 0.0 && a_normalPart.w > ${LEAVES - 0.5} && distance(a_place.xy, u_strung.xy) < 38.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (far > u_reach) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FS = `
in vec3 v_place;
in vec3 v_normal;
in vec3 v_positionEC;
in vec2 v_spread;
flat in float v_part;
flat in float v_paint;
flat in float v_kept;
in float v_sun;
uniform float u_thin;
uniform vec3 u_sun;
uniform float u_night;
uniform vec3 u_burst;
uniform vec3 u_burstColor;
uniform vec3 u_eye;
uniform vec4 u_air;
uniform vec4 u_season;
uniform vec3 u_sunLocal;
uniform vec4 u_strung;
uniform float u_gap;
uniform float u_palm;
float leafHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float leafNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec4 low = vec4(leafHash(i), leafHash(i + vec3(1, 0, 0)), leafHash(i + vec3(0, 1, 0)), leafHash(i + vec3(1, 1, 0)));
  vec4 high = vec4(leafHash(i + vec3(0, 0, 1)), leafHash(i + vec3(1, 0, 1)), leafHash(i + vec3(0, 1, 1)), leafHash(i + vec3(1, 1, 1)));
  vec4 m = mix(low, high, f.z); vec2 k = mix(m.xz, m.yw, f.x); return mix(k.x, k.y, f.y);
}
${HAZE_GLSL}
${BURST_GLSL}
// Mixed as light, as the facades are: otherwise dark trees stand out of the fog in front of pale houses.
vec3 behindAir(vec3 color, float hidden) { return pow(mix(pow(color, vec3(2.2)), pow(cityHaze(u_night), vec3(2.2)), hidden), vec3(1.0 / 2.2)); }
const vec3 PAINTS[8] = vec3[8](vec3(0.90, 0.91, 0.91), vec3(0.72, 0.74, 0.76), vec3(0.16, 0.17, 0.19), vec3(0.42, 0.44, 0.47), vec3(0.88, 0.89, 0.88), vec3(0.17, 0.28, 0.46), vec3(0.62, 0.13, 0.12), vec3(0.86, 0.66, 0.16));
void main() {
  int part = int(v_part + 0.5);
  if (dot(v_spread, v_spread) > 1.0) discard;
  // The same lot as in streetLife.ts: each pixel shows the one or the other.
  if (v_kept < 1.0 && leafHash(gl_FragCoord.xyx) >= v_kept) discard;
  float far = length(v_positionEC);
  vec3 n = normalize(v_normal), ray = v_place - u_eye;
  cityAt = v_place.z; cityThin = u_thin;
  cityToward = dot(normalize(ray.xy + 1e-5), normalize(u_sunLocal.xy + 1e-5));
  float lamps = max(u_night, min(1.0, 1.7 * u_night * u_air.x)), overcast = max(u_air.y, u_air.z);
  if(part>=10) {
    vec3 color=vec3(.87,.87,.81);
    if(part>=14) color=part==15 ? vec3(.73,.49,.34) : part==16 ? vec3(.13,.16,.21) : PAINTS[int(v_paint)];
    color*=mix(.91,.32,u_night);
    if(part>=11 && part<=13) color=part!=int(v_paint) ? vec3(.08) :
      part==11 ? vec3(.08,1.,.38) : part==12 ? vec3(1.,.65,.03) : vec3(1.,.06,.025);
    out_FragColor=vec4(behindAir(color,cityHazeAmount(far)),1.);
    return;
  }
  if (part >= ${LEAVES}) {
    vec3 leaf = vec3(0.20, 0.16, 0.12);
    float dense = 1.0;
    // Fairy lights in some of them, for a feast; from afar they are a shimmer.
    vec2 off = v_place.xy - u_strung.xy;
    float shimmer = 0.0;
    if (u_strung.w != 0.0 && part != ${BARK} && fract(v_paint * 37.3) < abs(u_strung.w) && dot(off, off) < u_strung.z * u_strung.z) {
      vec3 cell = v_place * 1.25; float seed = leafHash(floor(cell)), close = 1.0 - smoothstep(160.0, 520.0, far);
      vec3 bulb = u_strung.w < 0.0 ? (seed > 0.90 ? vec3(1.0, 0.72, 0.28) : vec3(1.0, 0.20, 0.10)) : vec3(1.0, 0.80, 0.48);
      if (seed > 0.76 && close > 0.0 && length(fract(cell) - 0.5) < 0.24 + far * 0.0009) { out_FragColor = vec4(mix(mix(leaf, bulb, 0.35 + 0.65 * lamps), bulb * 0.55, 1.0 - close), 1.0); return; }
      shimmer = lamps * (0.35 + 0.65 * (1.0 - close));
    }
    if (part == ${NEEDLES}) {
      float detail = 1.0 - smoothstep(350.0, 900.0, far), clump = detail > 0.0 ? mix(0.5, leafNoise(v_place * vec3(1.9, 1.9, 1.1)), detail) : 0.5;
      if (abs(dot(n, normalize(v_place - u_eye))) < 0.55 * clump * detail) discard;
      float kind = fract(v_paint * 71.7), larch = step(0.58, kind);
      // Larches drop their needles: only their branches are left.
      if (larch > 0.5 && u_season.z > 0.5 && leafHash(vec3(gl_FragCoord.xy, 5.0)) < 0.45) discard;
      leaf = mix(vec3(0.120, 0.165, 0.105), vec3(0.165, 0.205, 0.120), v_paint * 0.7 + 0.3 * clump);
      leaf = mix(leaf, mix(mix(vec3(0.22, 0.28, 0.13), vec3(0.58, 0.41, 0.13), u_season.y), vec3(0.30, 0.25, 0.20), u_season.z), larch);
      leaf = mix(leaf, vec3(0.80, 0.84, 0.90), max(u_season.w, 0.32 * u_season.z) * smoothstep(0.25, 0.75, n.z + 0.9 * (clump - 0.5)));
      dense = 0.62 + 0.75 * (clump - 0.5) + 0.25;
      n = normalize(n + 0.7 * (vec3(clump, leafHash(floor(v_place * 1.7)), clump) - 0.5) * detail);
    } else if (part == ${LEAVES} && u_palm > 0.5) {
      // Fronds: narrow leaflets with gaps between them close by, yellower towards the tips.
      float detail = 1.0 - smoothstep(60.0, 260.0, far), slit = detail > 0.0 ? leafNoise(v_place * vec3(7.0, 7.0, 5.0)) : 0.5;
      if (slit < 0.36 * detail) discard;
      leaf = mix(vec3(0.115, 0.185, 0.075), vec3(0.245, 0.300, 0.130), 0.55 * slit + 0.45 * v_paint);
      leaf = mix(leaf, vec3(0.80, 0.84, 0.90), 0.8 * u_season.w * step(0.0, n.z));
      n = normalize(vec3(n.xy, abs(n.z) + 0.7)); dense = 0.95;
    } else if (part == ${LEAVES}) {
      float detail = 1.0 - smoothstep(500.0, 1300.0, far), clump = leafNoise(v_place * 0.85), fine = detail > 0.0 ? mix(0.5, leafNoise(v_place * 2.9), detail) : 0.5;
      // Gaps where the crown is seen edge-on.
      float facing = abs(dot(n, normalize(v_place - u_eye)));
      if (facing < 0.42 * (0.55 * clump + 0.75 * fine) * detail + 0.02) discard;
      // Which kind of tree it is: some evergreen, some that blossom.
      float kind = fract(v_paint * 71.7);
      bool bare = u_season.z > 0.5 && kind > 0.22;
      if (bare) {
        // Twigs: thin crossing lines close by, a haze of them from farther off.
        float twig = min(abs(fine - 0.5), abs(leafNoise(v_place * vec3(4.1, 4.1, 1.6)) - 0.5));
        if (mix(leafHash(vec3(gl_FragCoord.xy, 3.0)) * 0.13, twig, detail) > 0.055) discard;
      }
      leaf = mix(mix(vec3(0.17, 0.25, 0.10), vec3(0.30, 0.36, 0.15), v_paint), vec3(0.24, 0.27, 0.11), 0.5 * clump);
      vec3 turned = mix(mix(vec3(0.50, 0.33, 0.06), vec3(0.47, 0.17, 0.05), smoothstep(0.35, 0.75, kind)), vec3(0.36, 0.10, 0.05), smoothstep(0.85, 0.95, kind));
      leaf = mix(leaf, turned * (0.75 + 0.5 * clump), u_season.y * step(0.22, kind));
      vec3 young = kind > 0.80 ? vec3(0.72, 0.50, 0.55) : mix(leaf, vec3(0.31, 0.42, 0.13), 0.6);
      leaf = mix(leaf, young, u_season.x * step(0.22, kind));
      if (bare) leaf = vec3(0.40, 0.345, 0.30);
      leaf = mix(leaf, vec3(0.80, 0.84, 0.90), u_season.w * smoothstep(bare ? 0.45 : 0.05, bare ? 0.9 : 0.55, n.z + 0.5 * (clump - 0.5)));
      dense = 0.45 + 0.55 * clump + 0.45 * (fine - 0.5);
      n = normalize(n + 0.9 * (vec3(clump, fine, (detail > 0.0 ? leafNoise(v_place * 1.3 + 9.0) : clump)) - 0.5));
    }
    float top = max(0.0, dot(n, u_sunLocal));
    vec3 shade = mix(vec3(0.52, 0.60, 0.70) * (0.75 + 0.45 * n.z) + mix(vec3(1.45, 1.30, 0.95), vec3(2.6, 1.25, 0.50), u_air.x) * top * v_sun * (1.0 - 0.9 * overcast), vec3(0.13, 0.12, 0.13), u_night);
    // Seen from below, light comes through the crown.
    if (u_gap < 10.0) shade += vec3(0.42, 0.46, 0.30) * (1.0 - u_night) * (1.0 - n.z) * (1.0 - 0.6 * overcast);
    vec3 crown = leaf * shade * dense + (u_strung.w < 0.0 ? vec3(0.36, 0.075, 0.03) : vec3(0.34, 0.235, 0.10)) * shimmer * (0.5 + 0.7 * dense);
    if (u_burstColor.r + u_burstColor.g + u_burstColor.b > 0.002) crown += leaf * cityBurst(v_place, n, u_burst, u_burstColor);
    out_FragColor = vec4(behindAir(crown, cityHazeAmount(far)), 1.0);
    return;
  }
  vec3 color = part == ${PAINT} ? PAINTS[clamp(int(v_paint + 0.5), 0, 7)] : part == ${WINDOW} ? vec3(0.13, 0.16, 0.19) : part == ${SHADE} ? vec3(0.24, 0.25, 0.27) : vec3(0.42, 0.43, 0.44);
  // u_sun is Earth-fixed; the normal is in the city's frame.
  float sun = max(0.0, dot(normalize(czm_normal * n), normalize(czm_viewRotation * u_sun))) * v_sun;
  vec3 lit = color * mix(0.50 + 0.20 * n.z + 0.50 * sun * (1.0 - 0.9 * overcast), 0.10, u_night);
  if (part == ${SHADE}) lit = color * mix(1.0, 0.22, u_night);
  if (part == ${WHITE_LIGHT}) lit = mix(vec3(0.92), vec3(1.0, 0.95, 0.82), lamps);
  if (part == ${RED_LIGHT}) lit = mix(vec3(0.55, 0.08, 0.07), vec3(1.0, 0.13, 0.08), lamps);
  if (part == ${LAMP}) lit = mix(vec3(0.85), vec3(1.0, 0.80, 0.50), lamps);
  if (u_burstColor.r + u_burstColor.g + u_burstColor.b > 0.002) lit += color * cityBurst(v_place, n, u_burst, u_burstColor);
  float hidden = cityHazeAmount(far);
  if (part == ${WHITE_LIGHT} || part == ${RED_LIGHT} || part == ${LAMP}) hidden *= 1.0 - 0.45 * lamps;
  out_FragColor = vec4(behindAir(lit, hidden), 1.0);
}`;

const LOCATIONS = { a_corner: 0, a_normalPart: 1, a_spread: 2, a_place: 3, a_body: 4, a_ground: 5 };
type Moving = Destroyable & { copyFromArrayView(view: Float32Array, offset?: number): void };
interface FrameState { context: unknown; camera: { positionWC: Cartesian3 }; passes: { render: boolean }; commandList: CesiumCommand[] }

/** Cars, street lamps, boats and trees (a Cesium scene primitive). Cars drive on while pictures are drawn; it never asks for one itself. */
export class CityStreets {
  show = true;
  /** Streaming tiles share the terrain code but are not all alpine. */
  streamed = false;
  /** Its trees are palms, drawn the same for those on foot. */
  palms = false;
  treeReach = Infinity;
  fullTreeReach = FULL_TREES_M;
  night = 0;
  air = new Cartesian4();
  season = new Cartesian4();
  /** Lights in the trees (cityScenery.ts). */
  strung = new Cartesian4();
  /** Somebody is walking there. */
  onFoot = false;
  readonly sun = new Cartesian3(0, 0, 1);
  readonly burst = new Cartesian3(0, 0, 300);
  readonly burstColor = new Cartesian3();
  readonly traffic: Traffic | null;
  footing: Footing = LEVEL;
  /** x, y, heading of each. */
  get lamps(): Float32Array { return this.things.lamps ?? new Float32Array(0); }
  private readonly ground: ((x: number, y: number) => number) | null;
  private lifts: { data: Float32Array; buffer: Moving } | null = null;
  private readonly things: StreetThings;
  private readonly frame: Matrix4;
  private commands: CesiumCommand[] | null = null;
  private groves: Array<Grove & { full: CesiumCommand; plain: CesiumCommand }> = [];
  private moving: Moving | null = null;
  private driving: CesiumCommand[] = [];
  private resources: Destroyable[] = [];
  private last = 0;
  private clock=0;
  lifeReach=540;
  /** Which share of the people is about, 0 to 1. */
  busy=1;
  private crowd:{drawn:CesiumCommand;count:number}|null=null;
  private readonly sunLocal = new Cartesian3(0, 0, 1);
  private readonly eye = new Cartesian3();
  private readonly toCity: Matrix4;
  private destroyed = false;

  constructor(things: StreetThings, cars: number, frame: Matrix4, ground: ((x: number, y: number) => number) | null = null) {
    this.ground = ground;
    this.things = things;
    this.frame = frame;
    this.toCity = Matrix4.inverseTransformation(frame, new Matrix4());
    this.traffic = things.net ? new Traffic(things.net, cars) : null;
    if(this.traffic && things.crossings?.length) this.traffic.stopLines=new StopLines(things.crossings);
  }

  update(frameState: FrameState): void {
    if (this.destroyed || !this.show || !frameState.passes.render) return;
    this.commands ??= this.build(frameState.context);
    if (this.crowd) (this.crowd.drawn as unknown as {instanceCount:number}).instanceCount=peopleAbout(this.crowd.count,this.busy);
    const now = performance.now();
    this.clock=(now/1000)%(4*HALF_CYCLE);
    // After a rest they go on from where they stood.
    if (this.traffic && this.moving && this.last) { this.traffic.advance(Math.min(0.12, (now - this.last) / 1000),this.clock); if (!this.onFoot) this.moving.copyFromArrayView(this.traffic.places); if (this.lifts && !this.onFoot) { this.lift(this.traffic.places, this.lifts.data); this.lifts.buffer.copyFromArrayView(this.lifts.data); } }
    this.last = now;
    Matrix4.multiplyByPointAsVector(this.toCity, this.sun, this.sunLocal);
    Matrix4.multiplyByPoint(this.toCity, frameState.camera.positionWC, this.eye);
    // For somebody on foot streetLife.ts draws the few cars around them, and there are no others.
    for (const c of this.commands) if (this.onFoot && this.driving.includes(c)) continue; else if (c!==this.crowd?.drawn || peopleAbout(this.crowd.count,this.busy)) frameState.commandList.push(c);
    const near = this.onFoot ? FULL_TREES_AFOOT_M : this.fullTreeReach, { x, y, z } = this.eye;
    for (const { full, plain, x: east, y: north, z: ground, radius } of this.groves) {
      const distance=Math.hypot(east-x,north-y,z-ground)-radius;
      if (distance<this.treeReach) frameState.commandList.push(distance<near ? full : plain);
    }
  }

  /** How high each thing stands, and for those that drive how steep the way ahead is. */
  private lift(places: Float32Array, out: Float32Array, slopes = true): Float32Array {
    const { ground } = this;
    if (!ground && this.traffic?.lifts && places === this.traffic.places) { out.set(this.traffic.lifts); return out; }
    if (ground) for (let i = 0; i < places.length / 4; i++) {
      const [x, y, sin, cos] = [places[i * 4], places[i * 4 + 1], places[i * 4 + 2], places[i * 4 + 3]];
      if (slopes) { const ahead = ground(x + sin * 3, y + cos * 3), behind = ground(x - sin * 3, y - cos * 3); out[i * 2] = (ahead + behind) / 2 + 0.12; out[i * 2 + 1] = (ahead - behind) / 6; }
      else out[i * 2] = ground(x, y) - 0.25;
    }
    return out;
  }

  private build(context: unknown): CesiumCommand[] {
    const { lamps = new Float32Array(0), boats = new Float32Array(0), trees } = this.things, { traffic } = this;
    const shader = ShaderProgram.fromCache({ context, vertexShaderSource: VS, fragmentShaderSource: FS, attributeLocations: LOCATIONS });
    this.resources.push(shader);
    const command = (model: Model, places: Float32Array, bodies: Float32Array, reach: number, usage: unknown, castShadows = false, groves?: readonly Grove[], slope=false): { drawn: CesiumCommand[]; places: Destroyable } => {
      const shape = Buffer.createVertexBuffer({ context, typedArray: Float32Array.from(model.vertices), usage: BufferUsage.STATIC_DRAW });
      const where = Buffer.createVertexBuffer({ context, typedArray: places, usage }), what = Buffer.createVertexBuffer({ context, typedArray: bodies, usage: BufferUsage.STATIC_DRAW });
      const indexBuffer = Buffer.createIndexBuffer({ context, typedArray: Uint32Array.from(model.indices), usage: BufferUsage.STATIC_DRAW, indexDatatype: IndexDatatype.UNSIGNED_INT });
      const float = { componentDatatype: ComponentDatatype.FLOAT }, vertex = { ...float, vertexBuffer: shape, strideInBytes: 36 }, instance = { ...float, componentsPerAttribute: 4, strideInBytes: 16, offsetInBytes: 0, instanceDivisor: 1 };
      const lifts = this.lift(places, new Float32Array(places.length / 2), slope || usage === BufferUsage.STREAM_DRAW), raised = Buffer.createVertexBuffer({ context, typedArray: lifts, usage });
      if ((this.ground || this.traffic?.lifts) && usage === BufferUsage.STREAM_DRAW) this.lifts = { data: lifts, buffer: raised as Moving };
      const renderState = RenderState.fromCache({ depthTest: { enabled: true }, depthMask: true, cull: { enabled: true } }), uniformMap = { u_clock:()=>this.clock, u_sun: () => this.sun, u_night: () => this.night, u_burst: () => this.burst, u_burstColor: () => this.burstColor, u_reach: () => reach, u_eye: () => this.eye, u_air: () => this.air, u_season: () => this.season, u_gap: () => this.onFoot ? 4 : 130, u_palm: () => this.palms ? 1 : 0, u_strung: () => this.strung, u_sunLocal: () => this.sunLocal, u_shade: () => this.footing.shade ?? (context as { defaultTexture: unknown }).defaultTexture, u_shadeHalf: () => this.footing.half, u_thin: () => this.footing.half ? 0.36 : 1 };
      const middle = Matrix4.getTranslation(this.frame, new Cartesian3());
      const all = (groves ?? [null]).map((grove) => {
        const from = grove?.from ?? 0, vertexArray = new VertexArray({ context, indexBuffer, attributes: [
          { ...vertex, index: 0, componentsPerAttribute: 3, offsetInBytes: 0 }, { ...vertex, index: 1, componentsPerAttribute: 4, offsetInBytes: 12 }, { ...vertex, index: 2, componentsPerAttribute: 2, offsetInBytes: 28 },
          { ...instance, index: 3, vertexBuffer: where, offsetInBytes: from * 16 }, { ...instance, index: 4, vertexBuffer: what, offsetInBytes: from * 16 }, { ...instance, index: 5, vertexBuffer: raised, componentsPerAttribute: 2, strideInBytes: 8, offsetInBytes: from * 8 },
        ] });
        // They share their buffers, which are destroyed once.
        this.resources.push(vertexArray);
        let bounds = new BoundingSphere(middle, 4_500);
        if (grove) {
          const heights = this.ground ? Array.from({ length: grove.count }, (_, k) => lifts[(from + k) * 2]) : [0], low = Math.min(...heights), high = Math.max(...heights);
          grove.z = (low + high) / 2;
          bounds = new BoundingSphere(Matrix4.multiplyByPoint(this.frame, new Cartesian3(grove.x, grove.y, grove.z), new Cartesian3()), Math.hypot(grove.radius, (high - low) / 2 + 40));
        }
        return new DrawCommand({
          vertexArray, shaderProgram: shader, owner: this, primitiveType: PrimitiveType.TRIANGLES, count: model.indices.length, instanceCount: grove?.count ?? places.length / 4,
          boundingVolume: bounds, modelMatrix: this.frame, pass: Pass.OPAQUE, castShadows, renderState, uniformMap,
        });
      });
      return { drawn: all, places: where };
    };
    const commands: CesiumCommand[] = [];
    if (traffic?.count) {
      const { drawn, places } = command(car(), traffic.places, traffic.bodies, 3_200, BufferUsage.STREAM_DRAW);
      commands.push(...drawn);
      this.driving = drawn;
      this.moving = places as Moving;
    }
    const {walks,crossings}=this.things;
    if(walks?.length || crossings?.length) {
      const people:number[]=[], clothes:number[]=[], poles:number[]=[], phases:number[]=[], stripes:number[]=[], sizes:number[]=[];
      // The first of them are about when there are few: some of the walks and some of the crossings, all over.
      const all:Array<{turn:number;place:number[];offset:number;span:number}>=[];
      const walker=(turn:number,x:number,y:number,dx:number,dy:number,span:number,offset:number)=>{ all.push({turn,place:[x,y,dx,dy],offset,span}); };
      if(walks) for(let i=0;i<walks.length;i+=5)
        walker(i/walks.length,walks[i],walks[i+1],walks[i+2],walks[i+3],walks[i+4],(i*1.618)%48);
      if(crossings) for(let i=0;i<crossings.length;i+=6) {
        const [x,y,dx,dy,width,offset]=crossings.subarray(i,i+6);
        const side=-(this.things.net?.side??1)*(width/2+.8);
        poles.push(x+dy*side+dx*2,y-dx*side+dy*2,dx,dy);
        phases.push(1,1,1,offset);
        walker(i/6*.618034%1,x,y,dy,-dx,-(width/2+1),offset);
        for(let d=-width/2+.55;d<width/2;d+=1) {
          stripes.push(x+dy*d,y-dx*d,dx,dy);
          sizes.push(1,1,1,1);
        }
      }
      const batch=(model:Model,places:number[],bodies:number[],slope:boolean)=>{
        if(places.length) commands.push(...command(model,Float32Array.from(places),Float32Array.from(bodies),this.lifeReach,BufferUsage.STATIC_DRAW,false,undefined,slope).drawn);
      };
      all.sort((a,b)=>a.turn-b.turn).forEach(({place,offset,span},i)=>{ people.push(...place); clothes.push(offset,i%8,1,span); });
      batch(pedestrian(),people,clothes,true);
      if(all.length) this.crowd={drawn:commands[commands.length-1],count:all.length};
      batch(signal(),poles,phases,false);
      batch(new Model().face([[-.26,-1.5,.08],[.26,-1.5,.08],[.26,1.5,.08],[-.26,1.5,.08]],10),stripes,sizes,true);
    }
    if (lamps.length) {
      const places = new Float32Array(lamps.length / 3 * 4), bodies = new Float32Array(places.length).fill(1);
      for (let i = 0; i < lamps.length / 3; i++) places.set([lamps[i * 3], lamps[i * 3 + 1], Math.sin(lamps[i * 3 + 2]), Math.cos(lamps[i * 3 + 2])], i * 4);
      commands.push(...command(lamp(), places, bodies, 1_700, BufferUsage.STATIC_DRAW).drawn);
    }
    if (boats.length) {
      const places = new Float32Array(boats.length), bodies = new Float32Array(boats.length / 4 * BODY);
      for (let i = 0; i < boats.length / 4; i++) {
        const long = boats[i * 4 + 3];
        places.set([boats[i * 4], boats[i * 4 + 1], Math.sin(boats[i * 4 + 2]), Math.cos(boats[i * 4 + 2])], i * 4);
        bodies.set([long * 0.24, long, 4 + long * 0.12, [0, 4, 5, 0, 6][i % 5]], i * BODY);
      }
      commands.push(...command(boat(), places, bodies, 5_000, BufferUsage.STATIC_DRAW).drawn);
    }
    if (trees?.length) {
      const { order, groves } = plantGroves(trees), places = new Float32Array(trees.length), bodies = new Float32Array(trees.length);
      order.forEach((tree, k) => {
        const i = tree * 4, [x, y, height, tone] = trees.subarray(i, i + 4), wide = height * (this.ground && !this.streamed ? 0.34 + 0.12 * tone : this.palms ? 0.66 : 0.62 + 0.2 * tone);
        places.set([x, y, Math.sin(i * 2.4), Math.cos(i * 2.4)], k * 4);
        bodies.set([wide, wide * 0.94, height, tone], k * 4);
      });
      const kinds = this.ground && !this.streamed ? [fir(), plainFir()] : this.palms ? [palm(), palm(7, 2)] : [tree(), plainTree()], [full, plain] = kinds.map((kind) => command(kind, places, bodies, 1e6, BufferUsage.STATIC_DRAW, true, groves).drawn);
      this.groves = groves.map((grove, i) => ({ ...grove, full: full[i], plain: plain[i] }));
    }
    return commands;
  }

  isDestroyed(): boolean { return this.destroyed; }

  destroy(): void {
    for (const resource of this.resources) if (!resource.isDestroyed()) resource.destroy();
    this.resources = [];
    this.commands = null;
    this.crowd = null;
    this.groves = [];
    this.driving = [];
    this.moving = null;
    this.destroyed = true;
  }
}
