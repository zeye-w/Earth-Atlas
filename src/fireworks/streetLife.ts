import { BlendingState, BoundingSphere, Cartesian3, Cartesian4, ComponentDatatype, IndexDatatype, Matrix4, PrimitiveType } from "cesium";
import { Buffer, BufferUsage, DrawCommand, Pass, RenderState, ShaderProgram, VertexArray, type CesiumCommand, type Destroyable } from "../stars/cesiumRenderer.ts";
import { HAZE_GLSL, HEIGHTS_GLSL } from "./cityFacade.ts";
import type { CityStreets } from "./cityStreets.ts";
import type { StreetNet } from "./cityTraffic.ts";
import type { Blocked } from "./cityWalk.ts";
import { PassersBy } from "./passersBy.ts";
import * as models from "./streetModels.ts";
import { M } from "./streetModels.ts";
import { THING, THINGS, type StreetSet, type Thing } from "./streetPlaces.ts";

/** Within these distances (metres) trees and cars are drawn in detail here, and left out of cityStreets.ts. */
export const NEAR_TREES_M = 230, LEAFY_TREES_M = 72, NEAR_CARS_M = 110;
/** How far each thing on the pavement is drawn. */
const REACH: Record<Thing, number> = { kerb: 85, parked: 80, bench: 70, bin: 70, bollard: 60, bicycles: 60, planter: 60, awning: 130, cafe: 60 };
const MOST: Record<Thing, number> = { kerb: 700, parked: 130, bench: 60, bin: 60, bollard: 180, bicycles: 50, planter: 90, awning: 220, cafe: 80 };
const PEOPLE_REACH_M = 135, FLOATS = 12;

const VS = `
in vec3 a_corner;
in vec4 a_normalPart;
in vec2 a_mark;
in vec4 a_place;
in vec4 a_body;
in vec4 a_extra;
uniform float u_time;
uniform float u_wet;
uniform vec4 u_season;
uniform vec4 u_strung;
uniform vec4 u_air;
uniform vec3 u_eye;
uniform vec3 u_sunLocal;
uniform sampler2D u_heights;
uniform float u_half;
uniform float u_top;
const bool u_lean = true;
out vec3 v_place;
out vec3 v_normal;
out vec3 v_positionEC;
out vec2 v_mark;
out vec3 v_own;
flat out float v_part;
flat out float v_paint;
flat out float v_moving;
flat out vec2 v_lit;
${HEIGHTS_GLSL}
// Forwards (+y) by an angle about a joint at height z.
vec3 swing(vec3 p, float z, float a) { float c = cos(a), s = sin(a), h = p.z - z; return vec3(p.x, p.y * c - h * s, z + p.y * s + h * c); }
vec3 swung(vec3 n, float a) { float c = cos(a), s = sin(a); return vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c); }
void main() {
  int part = int(a_normalPart.w + 0.5);
  vec3 p = a_corner, n = a_normalPart.xyz;
  v_own = a_corner;
  bool gone = false;
  if (part <= ${M.RUBBER} || part == ${M.BAG} || part == ${M.BROLLY}) {
    // People: extra.y how far through a pair of steps, extra.z how much they stride. Anything on wheels has extra.w below 0.
    if (a_extra.w >= 0.0) {
      float amount = a_extra.z, limb = a_mark.x, side = mod(limb, 2.0) > 0.5 ? 1.0 : -1.0, phase = a_extra.y + (side > 0.0 ? 3.14159 : 0.0);
      bool rain = u_wet > 0.35;
      if (part <= ${M.RUBBER} && limb > 0.5 && limb < 2.5) {
        float thigh = 0.46 * sin(phase) * amount, knee = -(0.06 + 0.92 * max(0.0, cos(phase)) * amount);
        if (a_mark.y > 0.5) { p = swing(p, 0.50, knee); n = swung(n, knee); }
        p = swing(p, 0.92, thigh); n = swung(n, thigh);
      } else if (part <= ${M.RUBBER} && limb > 2.5) {
        float upper = -0.40 * sin(phase) * amount, lower = 0.16 + 0.22 * amount;
        if (rain && limb > 3.5) { upper = 0.35; lower = 1.75; }
        if (a_mark.y > 0.5) { p = swing(p, 1.13, lower); n = swung(n, lower); }
        p = swing(p, 1.41, upper); n = swung(n, upper);
        if (rain && limb > 3.5) p.x -= 0.10 * step(0.5, a_mark.y);
      }
      // Long hair for some.
      if (part == ${M.HAIR} && p.z < 1.56 && fract(a_body.w * 47.0) > 0.52) { p.z -= 0.13; p.xy *= vec2(1.25, 1.15); }
      // With the legs apart the hips are lower: the foot in front stays on the ground.
      p.z -= 0.90 * (1.0 - cos(0.46 * sin(a_extra.y) * amount));
      p.x += 0.012 * sin(a_extra.y) * amount;
      if (part == ${M.JACKET} && limb < 0.5 && p.z < 0.9) p.xy *= 1.0 + 0.16 * u_season.z;
      gone = (part == ${M.BAG} && fract(a_body.w * 17.3) > 0.42) || (part == ${M.BROLLY} && !rain);
    }
  }
  if (part == ${M.LEAF} || part == ${M.NEEDLE} || part == ${M.PLANT}) {
    float gust = 0.5 + 0.5 * sin(u_time * 0.43 + a_place.x * 0.05);
    p.xy += (part == ${M.PLANT} ? 0.010 : 0.0045) * (0.5 + gust) * vec2(sin(u_time * 1.9 + a_mark.x * 3.0 + a_place.x), cos(u_time * 1.6 + a_mark.x * 2.0 + a_place.y));
    float kind = fract(a_body.w * 71.7), off = distance(a_place.xy, u_strung.xy);
    bool lamps = part == ${M.LEAF} && u_strung.w != 0.0 && fract(a_body.w * 37.3) < abs(u_strung.w) && off < u_strung.z && mod(floor(a_mark.x / 2.0), 2.0) < 0.5;
    // Bare in winter, all but a few evergreen ones; larches among the spruces too.
    if (part == ${M.LEAF} && u_season.z > 0.5 && kind > 0.22 && !lamps) gone = true;
    if (part == ${M.NEEDLE} && u_season.z > 0.5 && kind > 0.58 && mod(floor(a_mark.x / 2.0), 3.0) > 0.5) gone = true;
  }
  p *= a_body.xyz;
  vec2 ahead = a_place.zw, right = vec2(ahead.y, -ahead.x);
  float slope = a_extra.w < 0.0 ? a_extra.w + 2.0 : 0.0;
  vec3 at = vec3(a_place.xy + right * p.x + ahead * p.y, p.z + a_extra.x + (a_extra.w < 0.0 ? slope * p.y : 0.0));
  v_place = at;
  v_normal = vec3(right * (n.x / a_body.x) + ahead * (n.y / a_body.y), n.z / a_body.z);
  v_part = a_normalPart.w; v_mark = a_mark; v_paint = a_body.w; v_moving = a_extra.w < 0.0 ? a_extra.z : 0.0;
  vec3 middle = vec3(a_place.xy + ahead * (part == ${M.CLOTH} ? 1.5 : 0.0), a_extra.x + 0.5);
  v_lit = vec2(citySunlit(middle, vec3(0.0, 0.0, 0.3)), citySky(middle, vec3(0.0, 0.0, 1.0)));
  v_positionEC = (czm_modelView * vec4(at, 1.0)).xyz;
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : czm_projection * vec4(v_positionEC, 1.0);
}`;

const list = (colors: readonly string[]) => colors.map((hex) => `vec3(${[1, 3, 5].map((i) => ((parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2).toFixed(4)).join(", ")})`).join(", ");
const JACKETS = ["#23262e", "#3a4658", "#6b6257", "#8a2f2c", "#c7bda9", "#2f4a3c", "#55524e", "#a58457", "#7c8794", "#1c1d20", "#c9ccd0", "#46324a"], TROUSERS = ["#22252c", "#2f3d57", "#5a5245", "#17181b", "#43566f", "#7a7060"], SKINS = ["#f0c9ab", "#e0ac86", "#c58a62", "#8d5b3c", "#5c3a28"], HAIRS = ["#17130f", "#2c1f16", "#5a3c22", "#a57c46", "#8f8d89"];
// The paints of cityStreets.ts, so that a car keeps its colour on coming near.
const PAINTS = ["#e6e8e8", "#b8bdc2", "#292b30", "#6b7078", "#e0e3e0", "#2b4775", "#9e211f", "#dba829"], CLOTHS = ["#8f1f24", "#1f4a38", "#233a5e", "#7a5a34", "#2b2b2e", "#a8552d"];

const FS = `
in vec3 v_place;
in vec3 v_normal;
in vec3 v_positionEC;
in vec2 v_mark;
in vec3 v_own;
flat in float v_part;
flat in float v_paint;
flat in float v_moving;
flat in vec2 v_lit;
uniform float u_night;
uniform float u_time;
uniform float u_reach;
uniform float u_from;
uniform float u_thin;
uniform float u_wet;
uniform vec3 u_eye;
uniform vec3 u_sunLocal;
uniform vec4 u_air;
uniform vec4 u_season;
uniform vec4 u_strung;
${HAZE_GLSL}
const vec3 JACKETS[${JACKETS.length}] = vec3[${JACKETS.length}](${list(JACKETS)});
const vec3 TROUSERS[${TROUSERS.length}] = vec3[${TROUSERS.length}](${list(TROUSERS)});
const vec3 SKINS[${SKINS.length}] = vec3[${SKINS.length}](${list(SKINS)});
const vec3 HAIRS[${HAIRS.length}] = vec3[${HAIRS.length}](${list(HAIRS)});
const vec3 PAINTS[${PAINTS.length}] = vec3[${PAINTS.length}](${list(PAINTS)});
const vec3 CLOTHS[${CLOTHS.length}] = vec3[${CLOTHS.length}](${list(CLOTHS)});
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
// Leaves of a spray: how deep inside the nearest one, or below 0; and which.
vec2 leaves(vec2 uv, float seed, float grow) {
  vec2 best = vec2(-1.0, 0.0);
  for (int i = 0; i < 8; i++) {
    float k = float(i), a = k * 2.399 + seed * 1.7, r = 0.12 + 0.60 * sqrt((k + 0.4) / 8.0), turn = a + 0.9 * sin(seed * 3.0 + k * 5.0);
    vec2 q = uv - vec2(cos(a), sin(a)) * r; q = vec2(q.x * cos(turn) + q.y * sin(turn), q.y * cos(turn) - q.x * sin(turn));
    // Pointed at both ends.
    float x = q.x / (0.36 * grow), in_leaf = 0.17 * grow * (1.0 - x * x) - abs(q.y);
    if (abs(x) < 1.0 && in_leaf > max(0.0, best.x)) best = vec2(in_leaf + 0.001, k);
  }
  return best;
}
void main() {
  int part = int(v_part + 0.5);
  float far = length(v_positionEC);
  float lot = hash(gl_FragCoord.xy);
  if (lot < smoothstep(u_reach * 0.86, u_reach, far) || (u_from > 0.0 && lot > smoothstep(u_from * 0.86, u_from, far))) discard;
  vec3 ray = normalize(v_place - u_eye), n = normalize(v_normal), base = vec3(0.2), glow = vec3(0.0);
  bool foliage = part == ${M.LEAF} || part == ${M.NEEDLE} || part == ${M.PLANT};
  if (!foliage && dot(n, ray) > 0.0) n = -n;
  cityAt = v_place.z; cityThin = u_thin;
  cityToward = dot(normalize(ray.xy + 1e-5), normalize(u_sunLocal.xy + 1e-5));
  float lamps = max(u_night, min(1.0, 1.7 * u_night * u_air.x)), gloss = 0.0, rough = 1.0, through = 0.0, seed = v_paint;
  if (part == ${M.JACKET}) {
    base = JACKETS[int(fract(seed * 7.7) * ${JACKETS.length}.0)] * (0.82 + 0.36 * noise(v_place.xz * 19.0 + v_place.y * 11.0));
    if (u_season.z > 0.5) base *= 0.8; else if (u_season.x + u_season.y < 0.5) base = mix(base, vec3(dot(base, vec3(0.33))) + 0.22, 0.30 * step(0.4, fract(seed * 5.1)));
    if (abs(v_mark.x) < 0.5 && far < 40.0) {
      // Open jacket over a shirt, or a closed one with its zip; a collar, pockets, a hem.
      float x = v_own.x, z = v_own.z, front = step(0.0, v_own.y), style = fract(seed * 61.0);
      if (style < 0.45) { if (front > 0.5 && abs(x) < 0.018 + 0.075 * smoothstep(0.95, 1.45, z)) base = mix(vec3(0.62, 0.62, 0.60), vec3(0.05, 0.07, 0.12), step(0.5, fract(seed * 83.0))); }
      else if (front > 0.5 && abs(x) < 0.005) base *= 0.35;
      if (front > 0.5 && abs(abs(x) - 0.10) < 0.045 && abs(z - 0.97) < 0.006) base *= 0.45;
      base *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.012, abs(z - 0.86))) - 0.35 * smoothstep(1.435, 1.45, z);
      base *= 0.86 + 0.20 * noise(vec2(x * 9.0, z * 5.0) + seed * 40.0);
    } else if (far < 40.0 && v_mark.y > 0.5) base *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.012, abs(v_own.z - 0.895)));
  } else if (part == ${M.TROUSERS}) base = TROUSERS[int(fract(seed * 13.3) * ${TROUSERS.length}.0)] * (0.85 + 0.3 * noise(v_place.xz * 23.0));
  else if (part == ${M.SKIN}) {
    base = SKINS[int(fract(seed * 23.9) * ${SKINS.length}.0)];
    if (v_own.z > 1.53 && v_own.y > 0.03 && far < 30.0) {
      // A face: sockets, eyes, brows, lips, a little colour in the cheeks.
      vec2 q = vec2(abs(v_own.x), v_own.z); vec2 eye = (q - vec2(0.031, 1.652)) / vec2(0.0140, 0.0058);
      base *= 1.0 - 0.28 * exp(-dot(q - vec2(0.030, 1.655), q - vec2(0.030, 1.655)) / 0.00035);
      base = mix(base, base * vec3(1.18, 0.82, 0.78), 0.6 * exp(-dot(q - vec2(0.040, 1.618), q - vec2(0.040, 1.618)) / 0.0003));
      if (dot(eye, eye) < 1.0) base = length((q - vec2(0.031, 1.652)) / 0.0062) < 1.0 ? vec3(0.018, 0.012, 0.010) : vec3(0.40, 0.38, 0.36);
      if (abs(q.y - 1.6695 + 5.0 * (q.x - 0.03) * (q.x - 0.03)) < 0.0030 && q.x > 0.014 && q.x < 0.050) base *= 0.22;
      if (abs(q.y - 1.5845) < 0.0058 * sqrt(max(0.0, 1.0 - pow(q.x / 0.024, 2.0)))) base = mix(base, base * vec3(0.85, 0.38, 0.36), 0.85);
      base *= 1.0 - 0.30 * exp(-pow((q.y - 1.603) / 0.004, 2.0)) * step(q.x, 0.013);
      // A beard for some of those with short hair.
      if (fract(seed * 47.0) <= 0.52 && fract(seed * 71.0) > 0.62) base = mix(base, HAIRS[int(fract(seed * 31.1) * ${HAIRS.length}.0)], 0.75 * smoothstep(1.612, 1.590, q.y - 0.35 * q.x) * step(0.0065, abs(q.y - 1.5845) + step(0.024, q.x)));
    }
  }
  else if (part == ${M.HAIR}) base = HAIRS[int(fract(seed * 31.1) * ${HAIRS.length}.0)] * (0.75 + 0.5 * noise(v_place.xy * 60.0));
  else if (part == ${M.RUBBER}) base = vec3(0.012);
  else if (part == ${M.PAINT}) {
    base = PAINTS[clamp(int(v_paint + 0.5), 0, 7)] * 0.9; gloss = 1.0; rough = 0.0;
    // Joints of doors, bonnet and boot; handles.
    if (v_mark.y < 1.5 && far < 45.0) {
      float w = fwidth(v_mark.y) + 1e-5, seam = 0.0; bool flank = v_mark.x < 0.31 || v_mark.x > 0.69;
      for (int i = 0; i < 3; i++) seam = max(seam, 1.0 - smoothstep(0.5, 1.5, abs(v_mark.y - (0.44 + 0.115 * float(i))) / w));
      if (flank) base *= 1.0 - 0.75 * seam;
    }
    base = mix(base, vec3(0.09, 0.085, 0.075), 0.35 * (1.0 - smoothstep(0.25, 0.75, v_place.z)) * noise(v_place.xy * 3.0 + v_place.z * 5.0));
  } else if (part == ${M.GLASS}) {
    base = vec3(0.012, 0.015, 0.017); gloss = 1.6; rough = 0.0;
    float band = floor(v_mark.x + 1e-4), u = v_mark.x - band, side = band > 1.5 && band < 3.5 ? 1.0 : 0.0;
    bool pillar = v_mark.y < 0.06 || v_mark.y > 0.94 || (side > 0.5 && abs(u - 0.50) < 0.022) || (side < 0.5 && band < 1.5 && (u < 0.035 || u > 0.965));
    if (band >= 4.0) { u = fract(v_mark.x * 1.0) ; pillar = v_mark.y < 0.03 || v_mark.y > 0.97; glow = vec3(1.0, 0.85, 0.62) * 0.55 * lamps * (0.6 + 0.4 * noise(v_place.xy * 1.3)); }
    if (pillar) { base = vec3(0.012); gloss = 0.3; glow = vec3(0.0); }
  } else if (part == ${M.METAL} || part == ${M.HUB}) {
    base = vec3(0.42, 0.43, 0.45); gloss = 0.5;
    if (part == ${M.HUB}) { float r = length(v_mark), spoke = abs(fract(atan(v_mark.y, v_mark.x) / 6.28318 * 5.0) - 0.5); base *= r > 0.88 ? 1.0 : r < 0.26 ? 0.8 : spoke > 0.27 ? 0.95 : 0.06; }
  } else if (part == ${M.HEAD}) { base = vec3(0.75); gloss = 1.0; glow = vec3(1.0, 0.95, 0.82) * 2.6 * lamps * step(0.001, v_moving); }
  else if (part == ${M.TAIL}) { base = vec3(0.32, 0.012, 0.012); gloss = 1.0; glow = vec3(1.0, 0.035, 0.02) * 1.2 * lamps * step(0.001, v_moving); }
  else if (part == ${M.BARK}) base = vec3(0.125, 0.098, 0.074) * (0.55 + 0.9 * noise(vec2(atan(n.y, n.x) * 9.0, v_place.z * 3.0)) * (0.6 + 0.8 * noise(vec2(atan(n.y, n.x) * 23.0, v_place.z * 9.0))));
  else if (foliage) {
    vec2 uv = vec2(fract(v_mark.x * 0.5) * 2.0 * 2.0 / 1.998 - 1.0, v_mark.y * 2.0 - 1.0);
    float pick = floor(v_mark.x * 0.5), kind = fract(v_paint * 71.7), shine = u_strung.w != 0.0 && fract(v_paint * 37.3) < abs(u_strung.w) && distance(v_place.xy, u_strung.xy) < u_strung.z ? 1.0 : 0.0;
    bool bulb = part == ${M.LEAF} && shine > 0.5 && mod(pick, 2.0) < 0.5 && length(uv - 0.35 * vec2(cos(pick), sin(pick))) < 0.085 + 0.0016 * far;
    if (bulb) { base = vec3(0.8); glow = (u_strung.w < 0.0 ? vec3(1.0, 0.10, 0.03) : vec3(1.0, 0.62, 0.22)) * (0.35 + 2.2 * lamps); }
    else if (part == ${M.NEEDLE}) {
      // Needles along twigs along the bough.
      float along = v_mark.y, side = abs(uv.x), comb = abs(fract(along * 9.0 - side * 1.3 + pick * 0.37) - 0.5) * 2.0, near = 1.0 - smoothstep(20.0, 60.0, far);
      if (side > (1.0 - 0.6 * along * along) * mix(0.8, 0.30 + 0.70 * comb, near)) discard;
      base = mix(vec3(0.012, 0.024, 0.011), vec3(0.035, 0.060, 0.024), 0.35 + 0.65 * along * comb);
      if (kind > 0.58) base = mix(mix(base, vec3(0.055, 0.085, 0.022), 0.6), vec3(0.30, 0.15, 0.02), u_season.y);
      base = mix(base, vec3(0.62, 0.66, 0.72), max(u_season.w, 0.25 * u_season.z) * smoothstep(0.35, 0.8, noise(v_place.xy * 2.2) + 0.25 * along) * 0.9);
      through = 0.25;
    } else {
      bool bare = part == ${M.LEAF} && u_season.z > 0.5 && kind > 0.22;
      // Four sprigs to a spray, its outline uneven.
      vec2 four = uv * (part == ${M.LEAF} ? 1.0 : 0.5) + 0.5 * step(${M.LEAF}.5, v_part), sprig = floor(four), at = fract(four) * 2.0 - 1.0;
      float which = pick * 4.0 + sprig.x + sprig.y * 2.0;
      if (bare || length(uv) > 0.80 + 0.22 * sin(atan(uv.y, uv.x) * 5.0 + pick)) discard;
      vec2 leaf = leaves(at, which, 1.15 + 0.65 * smoothstep(18.0, 70.0, far));
      if (leaf.x < 0.0) discard;
      float own = hash(vec2(which, leaf.y));
      base = mix(mix(vec3(0.022, 0.048, 0.012), vec3(0.046, 0.076, 0.017), v_paint), vec3(0.060, 0.088, 0.024), 0.5 * own);
      base *= 0.75 + 0.5 * fract(own * 7.0);
      if (part == ${M.LEAF}) {
        vec3 turned = mix(mix(vec3(0.42, 0.20, 0.012), vec3(0.36, 0.055, 0.010), smoothstep(0.35, 0.75, kind)), vec3(0.20, 0.022, 0.012), smoothstep(0.85, 0.95, kind));
        base = mix(base, turned * (0.6 + 0.8 * own), u_season.y * step(0.22, kind) * smoothstep(0.0, 0.3, own + 0.1));
        vec3 young = kind > 0.80 ? vec3(0.62, 0.34, 0.40) : mix(base, vec3(0.13, 0.22, 0.025), 0.6);
        base = mix(base, young, u_season.x * step(0.22, kind));
      }
      base = mix(base, vec3(0.62, 0.66, 0.72), u_season.w * smoothstep(0.1, 0.7, n.z) * step(0.35, own));
      // The middle rib.
      base *= 1.0 + 0.25 * smoothstep(0.10, 0.16, leaf.x);
      through = 0.55;
    }
  } else if (part == ${M.WOOD}) base = vec3(0.20, 0.115, 0.058) * (0.7 + 0.6 * noise(vec2(v_place.x + v_place.y, v_place.z) * vec2(3.0, 70.0)));
  else if (part == ${M.IRON}) { base = vec3(0.022, 0.028, 0.026); gloss = 0.25; }
  else if (part == ${M.CLOTH}) {
    float stripe = step(0.5, fract(v_mark.x * 7.0)), plain = step(0.5, fract(seed * 11.0));
    base = mix(mix(CLOTHS[int(fract(seed * 3.7) * ${CLOTHS.length}.0)], vec3(0.62, 0.59, 0.52), stripe), CLOTHS[int(fract(seed * 3.7) * ${CLOTHS.length}.0)], plain);
    // Scallops along the edge; from below the light comes through.
    if (v_mark.y > 1.1 && v_mark.y < 2.5 && v_mark.y > 1.72 + 0.24 * abs(sin(v_mark.x * 21.99))) discard;
    if (v_mark.y > 2.5) base *= 0.45;
    through = 0.2;
  } else if (part == ${M.STONE}) { base = vec3(0.33, 0.325, 0.31) * (0.72 + 0.4 * noise(v_place.xy * 24.0) + 0.16 * noise(v_place.xy * 2.0)); if (v_mark.x > 0.5) base *= 1.0 - 0.5 * step(v_mark.y, 0.004 + 0.0004 * far); }
  else if (part == ${M.BAG}) base = mix(vec3(0.055, 0.028, 0.014), vec3(0.02), step(0.5, fract(seed * 9.0)));
  else if (part == ${M.BROLLY}) { base = mix(vec3(0.015), CLOTHS[int(fract(seed * 5.7) * ${CLOTHS.length}.0)], step(0.55, fract(seed * 3.3))); gloss = 0.15; }
  else if (part == ${M.BLIND}) base = mix(vec3(0.10, 0.045, 0.02), vec3(0.03, 0.035, 0.04), step(0.5, fract(seed * 3.0)));
  // Snow lies on what faces up and does not move.
  if (!foliage && part > ${M.HAIR} && part != ${M.BROLLY} && v_moving < 0.001) base = mix(base, vec3(0.70, 0.74, 0.80), u_season.w * smoothstep(0.55, 0.85, n.z) * 0.92 * step(0.10, v_place.z));
  float wet = u_wet * step(0.3, n.z); base *= 1.0 - 0.35 * wet * rough;

  float facing = dot(n, u_sunLocal), sun = foliage ? 0.30 + 0.70 * max(0.0, 0.25 + 0.75 * facing) : max(0.0, facing);
  float lit = v_lit.x * step(0.02, u_sunLocal.z), low = smoothstep(-0.1, 1.2, v_place.z);
  vec3 day = citySunColor() * lit * (sun + through * pow(max(0.0, dot(ray, u_sunLocal)), 3.0)) + citySkyColor(0.5 + 0.5 * n.z) * mix(0.62, 1.0, v_lit.y) * (foliage ? 0.62 + 0.3 * n.z : mix(0.72, 1.0, low));
  // By night the lamps along the street, from above.
  vec3 dark = vec3(0.026, 0.031, 0.052) + vec3(0.15, 0.090, 0.040) * (0.55 + 0.45 * n.z) * exp(-v_place.z / 16.0);
  dark += vec3(0.05, 0.055, 0.07) * u_season.w;
  vec3 color = base * mix(day, dark, u_night);
  if (gloss > 0.0) {
    // Lacquer and glass mirror the sky, the horizon's houses and the street.
    vec3 r = reflect(ray, n);
    float fresnel = (0.045 + 0.70 * pow(1.0 - max(0.0, -dot(ray, n)), 4.5)) * gloss;
    vec3 above = mix(mix(vec3(0.55, 0.66, 0.80), vec3(0.16, 0.30, 0.62), smoothstep(0.1, 0.9, r.z)) * mix(0.55, 1.0, v_lit.y), vec3(0.012, 0.013, 0.022), u_night); above = mix(above, vec3(0.42), 0.8 * max(u_air.y, u_air.z) * (1.0 - u_night));
    vec3 street = mix(vec3(0.13, 0.125, 0.12), vec3(0.05, 0.032, 0.016), u_night) * (0.6 + 0.8 * noise(vec2(atan(r.y, r.x) * 7.0, 1.0)));
    color += min(fresnel, 1.0) * mix(street, above, smoothstep(0.02, 0.30, r.z + 0.10 * noise(vec2(atan(r.y, r.x) * 9.0, 4.0))));
    color += citySunColor() * lit * (1.0 - u_night) * gloss * (rough < 0.5 ? 2.2 * pow(max(0.0, dot(r, u_sunLocal)), 420.0) + 0.10 * pow(max(0.0, dot(r, u_sunLocal)), 24.0) : 0.12 * pow(max(0.0, dot(r, u_sunLocal)), 16.0));
  }
  color += glow;
  float hidden = cityHazeAmount(far) * (1.0 - 0.5 * min(1.0, glow.r));
  out_FragColor = vec4(pow(mix(max(color, 0.0), pow(cityHaze(u_night), vec3(2.2)), hidden), vec3(1.0 / 2.2)), 1.0);
}`;

/** Shade on the ground: a soft patch, drawn out along the sun. */
const SHADE_VS = `
in vec3 a_corner;
in vec4 a_normalPart;
in vec2 a_mark;
in vec4 a_place;
in vec4 a_body;
in vec4 a_extra;
uniform vec3 u_sunLocal;
uniform sampler2D u_heights;
uniform float u_half;
uniform float u_top;
const bool u_lean = true;
uniform vec4 u_air;
uniform float u_night;
out vec2 v_at;
out float v_far;
flat out vec4 v_shape;
flat out vec2 v_strength;
${HEIGHTS_GLSL}
void main() {
  vec2 ahead = a_place.zw, right = vec2(ahead.y, -ahead.x), thrown = u_sunLocal.z > 0.05 ? -u_sunLocal.xy / u_sunLocal.z : vec2(0.0);
  float reach = min(1.0, 3.5 / max(0.01, length(thrown)));
  thrown *= reach * a_body.z;
  vec2 way = vec2(dot(thrown, right), dot(thrown, ahead));
  vec3 middle = vec3(a_place.xy, a_extra.x + 0.5);
  float lit = citySunlit(middle, vec3(0.0, 0.0, 0.3)) * (1.0 - u_night) * (1.0 - 0.9 * max(u_air.y, u_air.z));
  if (lit < 0.03) way = vec2(0.0);
  vec2 low = -a_body.xy - 0.35 + min(vec2(0.0), way), high = a_body.xy + 0.35 + max(vec2(0.0), way);
  v_at = mix(low, high, a_mark * 0.5 + 0.5);
  v_shape = vec4(a_body.xy, way); v_strength = vec2(lit, a_body.w);
  vec4 eye = czm_modelView * vec4(a_place.xy + right * v_at.x + ahead * v_at.y, a_extra.x + 0.03, 1.0);
  v_far = length(eye.xyz);
  // Before the ground wherever depth gets coarse.
  eye.xyz *= 1.0 - min(0.01, 0.10 / max(1.0, v_far));
  gl_Position = czm_projection * eye;
}`;
const SHADE_FS = `
in vec2 v_at;
in float v_far;
flat in vec4 v_shape;
flat in vec2 v_strength;
uniform float u_reach;
float box(vec2 p, vec2 b, float soft) { vec2 d = abs(p) - b; float r = min(b.x, b.y) * 0.8; d += r; return 1.0 - smoothstep(-soft * 0.4, soft, length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r); }
void main() {
  float under = box(v_at, v_shape.xy, 0.30) * v_strength.y, drawn = 0.0;
  if (v_strength.x > 0.03) for (int i = 0; i < 7; i++) { float t = float(i) / 6.0; drawn = max(drawn, box(v_at - v_shape.zw * t, v_shape.xy * (1.0 - 0.25 * t), 0.06 + 0.20 * t)); }
  float shade = max(under, drawn * 0.52 * v_strength.x) * (1.0 - smoothstep(u_reach * 0.7, u_reach, v_far));
  if (shade < 0.01) discard;
  out_FragColor = vec4(0.03, 0.04, 0.07, shade);
}`;

const LOCATIONS = { a_corner: 0, a_normalPart: 1, a_mark: 2, a_place: 3, a_body: 4, a_extra: 5 };
type Moving = Destroyable & { copyFromArrayView(view: Float32Array, offset?: number): void };
interface FrameState { context: unknown; camera: { positionWC: Cartesian3 }; passes: { render: boolean }; commandList: CesiumCommand[] }
/** Many of one model; `rows` filled anew as often as needed. */
interface Crowd { shape: models.Shape; most: number; reach: number; /** Not drawn closer than this. */ from: number; rows: Float32Array; count: number; fresh: boolean; buffer?: Moving; command?: CesiumCommand & { instanceCount: number } }

export interface StreetLifeOptions {
  set: StreetSet; trees: Float32Array; net: StreetNet | null; streets: CityStreets | null; frame: Matrix4; blocked: Blocked;
  ground: ((x: number, y: number) => number) | null; east: number; north: number; people: number; small: boolean;
}

/** What is close by when somebody walks through a city (a Cesium scene primitive); `shades` belongs to it and is drawn after the ground. */
export class StreetLife {
  night = 0; wet = 0; heights: unknown = null; half = 0; top = 400;
  air = new Cartesian4(); season = new Cartesian4(); strung = new Cartesian4();
  sunLocal = new Cartesian3(0, 0, 1);
  /** The one who walks. */
  walker: { east: number; north: number };
  readonly shades: { update(state: FrameState): void; isDestroyed(): boolean; destroy(): void };
  private readonly options: StreetLifeOptions;
  private readonly people: PassersBy | null;
  private readonly crowds: Record<string, Crowd> = {};
  private readonly shade: Crowd;
  private readonly buckets = new Map<string, Map<number, number[]>>();
  private readonly eye = new Cartesian3();
  private readonly toCity: Matrix4;
  private resources: Destroyable[] = [];
  private gathered = { east: Infinity, north: Infinity };
  private bodies: Array<[number, number, number]> = [];
  private still: number[] = [];
  private last = 0;
  private built = false;
  private destroyed = false;

  constructor(options: StreetLifeOptions) {
    this.options = options;
    this.walker = { east: options.east, north: options.north };
    this.toCity = Matrix4.inverseTransformation(options.frame, new Matrix4());
    this.people = options.net ? new PassersBy(options.net, options.people, options.blocked, options.east, options.north) : null;
    const crowd = (name: string, shape: models.Shape, most: number, reach: number, from = 0) => { this.crowds[name] = { shape, most: options.small ? Math.ceil(most * 0.6) : most, reach, from, rows: new Float32Array(most * FLOATS), count: 0, fresh: true }; };
    crowd("people", models.person(), options.people, PEOPLE_REACH_M);
    crowd("saloon", models.saloon(), 260, NEAR_CARS_M); crowd("van", models.van(), 60, NEAR_CARS_M); crowd("bus", models.bus(), 24, NEAR_CARS_M);
    if (options.ground) { crowd("tree0", models.spruce(3), 130, LEAFY_TREES_M); crowd("far0", models.spruce(3, 9), 330, NEAR_TREES_M, LEAFY_TREES_M); } else for (let i = 0; i < 3; i++) { crowd("tree" + i, models.leafyTree(11 + i * 7, options.small ? 300 : 560), 60, LEAFY_TREES_M); crowd("far" + i, models.leafyTree(11 + i * 7, 84, true), options.small ? 90 : 190, NEAR_TREES_M, LEAFY_TREES_M); }
    for (const thing of THINGS) if (thing !== "parked") crowd(thing, models[thing](), MOST[thing], REACH[thing]);
    this.shade = { shape: models.patch(), most: 600, reach: 75, from: 0, rows: new Float32Array(600 * FLOATS), count: 0, fresh: true };
    const draw = (state: FrameState) => { const { command } = this.shade; if (!this.destroyed && command && this.shade.count && state.passes.render) state.commandList.push(command); };
    this.shades = { update: draw, isDestroyed: () => this.destroyed, destroy: () => undefined };
  }

  /** Whether something slim or low is in the way: a trunk, a lamp post, a parked car. */
  readonly solid: Blocked = (east, north) => this.bodies.some(([x, y, r]) => Math.abs(x - east) < r + 0.35 && Math.hypot(x - east, y - north) < r + 0.35);

  /** Entries of a list of `stride` numbers each, within `reach` of the walker, nearest first. */
  private around(name: string, list: Float32Array, stride: number, reach: number, most: number): number[] {
    const CELL = 32, { east, north } = this.walker;
    let cells = this.buckets.get(name);
    if (!cells) {
      this.buckets.set(name, cells = new Map());
      for (let i = 0; i < list.length; i += stride) { const key = Math.floor(list[i] / CELL) * 4_096 + Math.floor(list[i + 1] / CELL), cell = cells.get(key); if (cell) cell.push(i); else cells.set(key, [i]); }
    }
    const found: Array<[number, number]> = [], wide = Math.ceil(reach / CELL), cx = Math.floor(east / CELL), cy = Math.floor(north / CELL);
    for (let a = -wide; a <= wide; a++) for (let b = -wide; b <= wide; b++) for (const i of cells.get((cx + a) * 4_096 + cy + b) ?? []) { const far = Math.hypot(list[i] - east, list[i + 1] - north); if (far < reach) found.push([far, i]); }
    if (found.length > most) found.sort((a, b) => a[0] - b[0]).length = most;
    return found.map(([, i]) => i);
  }

  private add(crowd: Crowd, x: number, y: number, sin: number, cos: number, wide: number, long: number, high: number, paint: number, z: number, a = 0, b = 0, c = 0): void {
    if (crowd.count >= crowd.most) return;
    crowd.rows.set([x, y, sin, cos, wide, long, high, paint, z, a, b, c], crowd.count++ * FLOATS);
    crowd.fresh = true;
  }

  /** What stands still, looked up anew after a few steps. */
  private gather(): void {
    const { east, north } = this.walker, { set, trees, ground } = this.options, floor = (x: number, y: number) => ground?.(x, y) ?? 0, MORE = 7;
    this.gathered = { east, north };
    this.bodies = []; this.still = [];
    for (const thing of THINGS) {
      const list = set[thing], crowd = this.crowds[thing];
      if (crowd) crowd.count = 0;
      for (const i of this.around(thing, list, THING, REACH[thing] + MORE, crowd?.most ?? MOST.parked)) {
        const [x, y, heading, size, own] = list.subarray(i, i + THING), sin = Math.sin(heading), cos = Math.cos(heading), z = floor(x, y);
        if (thing === "parked") {
          this.still.push(x, y, sin, cos, size, own, z);
          for (const v of [-1.35, 0, 1.35]) this.bodies.push([x + sin * v, y + cos * v, 0.85]);
          continue;
        }
        this.add(crowd, x, y, sin, cos, thing === "awning" ? size : 1, thing === "kerb" ? size : 1, 1, thing === "bicycles" ? Math.floor(own * 8) : own, z, 0, 0, thing === "bicycles" ? -2 : 0);
        if (thing === "bench" || thing === "bicycles") for (const v of [-0.5, 0.5]) this.bodies.push([x + cos * v, y - sin * v, thing === "bench" ? 0.30 : 0.45]);
        else if (thing === "bin" || thing === "bollard") this.bodies.push([x, y, thing === "bin" ? 0.24 : 0.07]);
        else if (thing === "planter" || thing === "cafe") this.bodies.push([x, y, thing === "cafe" ? 0.7 : 0.4]);
      }
    }
    const kinds = ground ? 1 : 3;
    for (let k = 0; k < kinds; k++) this.crowds["tree" + k].count = this.crowds["far" + k].count = 0;
    for (const i of this.around("trees", trees, 4, NEAR_TREES_M + MORE, 620)) {
      const [x, y, height, tone] = trees.subarray(i, i + 4), wide = height * (ground ? 0.34 + 0.12 * tone : 0.62 + 0.2 * tone);
      // Turned, sized and tinted as from afar (cityStreets.ts).
      const away = Math.hypot(x - east, y - north), kind = ground ? 0 : i / 4 % 3;
      for (const [name, near, far] of [["tree", 0, LEAFY_TREES_M + MORE], ["far", LEAFY_TREES_M * 0.86 - MORE, Infinity]] as const) if (away >= near && away <= far) this.add(this.crowds[name + kind], x, y, Math.sin(i * 2.4), Math.cos(i * 2.4), wide, wide * 0.94, height, tone, floor(x, y) - (ground ? 0.25 : 0));
      if (away < 60) this.bodies.push([x, y, 0.25]);
    }
  }

  /** What moves, each frame. */
  private move(seconds: number): void {
    const { people, shade, crowds, options } = this, { east, north } = this.walker, { ground, streets } = options, floor = (x: number, y: number) => ground?.(x, y) ?? 0;
    shade.count = 0;
    crowds.saloon.count = crowds.van.count = crowds.bus.count = crowds.people.count = 0;
    const car = (x: number, y: number, sin: number, cos: number, wide: number, long: number, high: number, paint: number, moving: number) => {
      const kind = high > 2.6 ? "bus" : high > 1.9 ? "van" : "saloon", [w, l, h] = kind === "bus" ? [2.5, 11, 3.1] : kind === "van" ? [2.0, 5.4, 2.3] : [1.85, 4.5, 1.45];
      let z = 0, slope = 0;
      if (ground) { const a = ground(x + sin * 3, y + cos * 3), b = ground(x - sin * 3, y - cos * 3); z = (a + b) / 2 + 0.05; slope = Math.max(-0.9, Math.min(0.9, (a - b) / 6)); }
      this.add(crowds[kind], x, y, sin, cos, wide / w, long / l, high / h, paint, z, 0, moving, slope - 2);
      if (Math.hypot(x - east, y - north) < 75) this.add(shade, x, y, sin, cos, wide * 0.47, long * 0.47, high * 0.85, 0.80, z);
    };
    const { still } = this;
    for (let i = 0; i < still.length; i += 7) { const paint = Math.floor(still[i + 5] * 64) % 8, tall = still[i + 5] * 13 % 1 > 0.9; car(still[i], still[i + 1], still[i + 2], still[i + 3], tall ? 2 : 1.82, tall ? 5.2 : still[i + 4], tall ? 2.3 : 1.42 + 0.16 * (still[i + 5] * 29 % 1), paint === 7 ? 1 : paint, 0); }
    const traffic = streets?.traffic;
    if (traffic) {
      traffic.walker = this.walker;
      const { places, bodies } = traffic;
      for (let i = 0; i < traffic.count; i++) { const x = places[i * 4], y = places[i * 4 + 1]; if (Math.abs(x - east) < NEAR_CARS_M && Math.abs(y - north) < NEAR_CARS_M && Math.hypot(x - east, y - north) < NEAR_CARS_M) car(x, y, places[i * 4 + 2], places[i * 4 + 3], bodies[i * 4], bodies[i * 4 + 1], bodies[i * 4 + 2], bodies[i * 4 + 3], 1); }
    }
    if (people) {
      people.advance(seconds, east, north);
      for (let i = 0; i < people.count; i++) {
        const [x, y, sin, cos] = people.places.subarray(i * 4, i * 4 + 4), who = people.who[i], tall = who * 53 % 1 < 0.07 ? 0.72 : 0.92 + 0.14 * (who * 97 % 1), broad = 0.92 + 0.20 * (who * 41 % 1);
        if (Math.hypot(x - east, y - north) > PEOPLE_REACH_M) continue;
        const z = floor(x, y);
        this.add(crowds.people, x, y, sin, cos, tall * broad, tall * broad, tall, who, z, people.gait[i * 2], people.gait[i * 2 + 1], 0);
        if (Math.hypot(x - east, y - north) < 60) this.add(shade, x, y, sin, cos, 0.17, 0.13, tall * 1.7, 0.5, z);
      }
    }
    for (const [name, a, b, high] of [["bin", 0.22, 0.22, 1], ["bench", 0.8, 0.25, 0.75], ["cafe", 0.9, 0.28, 0.75], ["planter", 0.42, 0.2, 0.85], ["bicycles", 0.42, 0.75, 0.8]] as const) {
      const { rows, count } = crowds[name];
      for (let i = 0; i < count; i++) { const at = i * FLOATS; if (Math.hypot(rows[at] - east, rows[at + 1] - north) < 40) this.add(shade, rows[at], rows[at + 1], rows[at + 2], rows[at + 3], a, b, high, name === "bicycles" ? 0.15 : 0.55, rows[at + 8]); }
    }
  }

  update(frameState: FrameState): void {
    if (this.destroyed || !frameState.passes.render) return;
    const { walker, gathered } = this, now = performance.now(), seconds = this.last ? Math.min(0.12, (now - this.last) / 1000) : 0;
    this.last = now;
    if (Math.hypot(walker.east - gathered.east, walker.north - gathered.north) > 6) this.gather();
    this.move(seconds);
    if (!this.built) { this.built = true; this.build(frameState.context); }
    Matrix4.multiplyByPoint(this.toCity, frameState.camera.positionWC, this.eye);
    for (const crowd of [...Object.values(this.crowds), this.shade]) {
      if (crowd.fresh && crowd.count) crowd.buffer!.copyFromArrayView(crowd.rows.subarray(0, crowd.count * FLOATS));
      crowd.fresh = false;
      crowd.command!.instanceCount = crowd.count;
      if (crowd.count && crowd !== this.shade) frameState.commandList.push(crowd.command!);
    }
  }

  private build(context: unknown): void {
    const things = ShaderProgram.fromCache({ context, vertexShaderSource: VS, fragmentShaderSource: FS, attributeLocations: LOCATIONS }), dim = ShaderProgram.fromCache({ context, vertexShaderSource: SHADE_VS, fragmentShaderSource: SHADE_FS, attributeLocations: LOCATIONS });
    this.resources.push(things, dim);
    const { defaultTexture } = context as { defaultTexture: unknown }, float = { componentDatatype: ComponentDatatype.FLOAT };
    for (const crowd of [...Object.values(this.crowds), this.shade]) {
      const { shape, most, reach, from, rows } = crowd, usage = BufferUsage.STATIC_DRAW;
      const corners = Buffer.createVertexBuffer({ context, typedArray: Float32Array.from(shape.vertices), usage }), indexBuffer = Buffer.createIndexBuffer({ context, typedArray: Uint32Array.from(shape.indices), usage, indexDatatype: IndexDatatype.UNSIGNED_INT });
      const buffer = crowd.buffer = Buffer.createVertexBuffer({ context, typedArray: rows.subarray(0, most * FLOATS), usage: BufferUsage.STREAM_DRAW }) as Moving;
      const vertex = { ...float, vertexBuffer: corners, strideInBytes: 36 }, instance = { ...float, vertexBuffer: buffer, componentsPerAttribute: 4, strideInBytes: FLOATS * 4, instanceDivisor: 1 }, dims = crowd === this.shade;
      const vertexArray = new VertexArray({ context, indexBuffer, attributes: [
        { ...vertex, index: 0, componentsPerAttribute: 3, offsetInBytes: 0 }, { ...vertex, index: 1, componentsPerAttribute: 4, offsetInBytes: 12 }, { ...vertex, index: 2, componentsPerAttribute: 2, offsetInBytes: 28 },
        { ...instance, index: 3, offsetInBytes: 0 }, { ...instance, index: 4, offsetInBytes: 16 }, { ...instance, index: 5, offsetInBytes: 32 },
      ] });
      this.resources.push(vertexArray);
      crowd.command = new DrawCommand({
        vertexArray, shaderProgram: dims ? dim : things, owner: this, primitiveType: PrimitiveType.TRIANGLES, count: shape.indices.length, instanceCount: crowd.count,
        boundingVolume: new BoundingSphere(Matrix4.getTranslation(this.options.frame, new Cartesian3()), 4_500), modelMatrix: this.options.frame, pass: Pass.OPAQUE, castShadows: false,
        renderState: RenderState.fromCache({ depthTest: { enabled: true }, depthMask: !dims, cull: { enabled: false }, ...(dims ? { blending: BlendingState.ALPHA_BLEND } : {}) }),
        uniformMap: { u_night: () => this.night, u_wet: () => this.wet, u_time: () => performance.now() / 1000 % 1000, u_eye: () => this.eye, u_reach: () => reach, u_from: () => from, u_air: () => this.air, u_season: () => this.season, u_strung: () => this.strung, u_sunLocal: () => this.sunLocal,
          u_heights: () => this.heights ?? defaultTexture, u_half: () => this.heights ? this.half : 0, u_top: () => this.top, u_thin: () => this.options.ground ? 0.36 : 1 },
      }) as Crowd["command"];
    }
  }

  isDestroyed(): boolean { return this.destroyed; }

  destroy(): void {
    const traffic = this.options.streets?.traffic;
    if (traffic) traffic.walker = null;
    for (const resource of this.resources) if (!resource.isDestroyed()) resource.destroy();
    this.resources = [];
    this.destroyed = true;
  }
}
