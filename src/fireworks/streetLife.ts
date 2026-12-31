import { BlendingState, BoundingSphere, Cartesian3, Cartesian4, ComponentDatatype, IndexDatatype, Matrix4, PrimitiveType } from "cesium";
import { Buffer, BufferUsage, DrawCommand, Pass, RenderState, ShaderProgram, VertexArray, type CesiumCommand, type Destroyable } from "../stars/cesiumRenderer.ts";
import { HAZE_GLSL, HEIGHTS_GLSL } from "./cityFacade.ts";
import type { CityStreets } from "./cityStreets.ts";
import type { StreetNet } from "./cityTraffic.ts";
import type { Blocked } from "./cityWalk.ts";
import { Avatars, type AvatarSet } from "./avatars.ts";
import { CLIP } from "./avatarPoses.ts";
import { PassersBy } from "./passersBy.ts";
import { modelOf, settle, SETTLED, type Haunt } from "./settled.ts";
import * as models from "./streetModels.ts";
import { M } from "./streetModels.ts";
import { WALL_TINTS } from "./cityMesh.ts";
import { HUNG, THING, THINGS, unhung, type StreetSet, type Thing } from "./streetPlaces.ts";

/** Within these distances (metres) trees, cars and street lamps are drawn in detail here, and left out of cityStreets.ts. Farther cars are not drawn at all for somebody on foot. */
export const NEAR_TREES_M = 230, LEAFY_TREES_M = 72, NEAR_CARS_M = 60, NEAR_LAMPS_M = 120;
/** How far each thing on the pavement is drawn. */
const REACH: Record<Thing, number> = { kerb: 85, parked: NEAR_CARS_M, bench: 85, bin: 70, bollard: 60, bicycles: 60, planter: 60, awning: 130, cafe: 80, cornice: 170, balcony: 130, unit: 95, cover: 45, drain: 45, pit: 45, folk: 105 };
const MOST: Record<Thing, number> = { kerb: 700, parked: 130, bench: 60, bin: 60, bollard: 180, bicycles: 50, planter: 90, awning: 220, cafe: 120, cornice: 260, balcony: 620, unit: 320, cover: 40, drain: 50, pit: 60, folk: 60 };
/** The walls' tints, a colour in one number. */
const WALL_PAINTS = WALL_TINTS.map((hex) => parseInt(hex.slice(1), 16));
/** Closer than this cars have all their corners. */
const FINE_CARS_M = 26;
/** Closer than this people have all their corners. */
const PEOPLE_CLOSE_M = 20;
const PEOPLE_REACH_M = 50, FLOATS = 12;
/** Those who walk come and go between these distances, out of sight. */
const PEOPLE_FROM_M = 52, PEOPLE_TO_M = 85;
/** Settled people that are allowed for, beside those who walk. */
const SETTLED_MOST = 80;
/** Who sits about changes in steps, not with every minute. */
const tenths = (share: number) => Math.round(share * 10) / 10;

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
uniform float u_night;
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
flat out float v_part;
flat out float v_paint;
flat out float v_moving;
flat out vec2 v_lit;
// Bark: metres round this piece, and 1 on conifers.
flat out vec2 v_stem;
${HEIGHTS_GLSL}
void main() {
  int part = int(a_normalPart.w + 0.5);
  vec3 p = a_corner, n = a_normalPart.xyz;
  bool gone = false;
  if (part == ${M.LEAF} || part == ${M.NEEDLE} || part == ${M.PLANT}) {
    float gust = 0.5 + 0.5 * sin(u_time * 0.43 + a_place.x * 0.05);
    p.xy += (part == ${M.PLANT} ? 0.010 : 0.0045) * (0.5 + gust) * vec2(sin(u_time * 1.9 + a_mark.x * 3.0 + a_place.x), cos(u_time * 1.6 + a_mark.x * 2.0 + a_place.y));
    float kind = fract(a_body.w * 71.7), off = distance(a_place.xy, u_strung.xy);
    bool lamps = part == ${M.LEAF} && u_strung.w != 0.0 && fract(a_body.w * 37.3) < abs(u_strung.w) && off < u_strung.z && mod(floor(a_mark.x / 2.0), 2.0) < 0.5;
    // Bare in winter, all but a few evergreen ones; larches among the spruces too.
    if (part == ${M.LEAF} && u_season.z > 0.5 && kind > 0.22 && !lamps) gone = true;
    if (part == ${M.NEEDLE} && u_season.z > 0.5 && kind > 0.58 && mod(floor(a_mark.x / 2.0), 3.0) > 0.5) gone = true;
  }
  // By night a lamp dazzles: farther off its light outgrows the glass, up to the size it has in cityStreets.ts.
  if (part == ${M.LAMP}) p += normalize(p - vec3(0.0, 2.05, 8.36)) * 0.0026 * clamp(distance(u_eye, vec3(a_place.xy, a_extra.x + 8.36)) - 12.0, 0.0, 110.0) * min(1.0, 1.7 * u_night);
  p *= a_body.xyz;
  vec2 ahead = a_place.zw, right = vec2(ahead.y, -ahead.x);
  float slope = a_extra.w < 0.0 ? a_extra.w + 2.0 : 0.0;
  vec3 at = vec3(a_place.xy + right * p.x + ahead * p.y, p.z + a_extra.x + (a_extra.w < 0.0 ? slope * p.y : 0.0));
  v_place = at;
  v_normal = vec3(right * (n.x / a_body.x) + ahead * (n.y / a_body.y), n.z / a_body.z);
  v_part = a_normalPart.w; v_mark = a_mark; v_paint = a_body.w; v_moving = a_extra.w < 0.0 ? a_extra.z : 0.0;
  v_stem = vec2(0.0);
  if (part == ${M.BARK}) {
    // streetModels.ts: barkMark. On along the piece in metres, whatever the size of the tree.
    float code = floor(a_mark.y);
    v_stem = vec2(mod(code, 200.0) / 2000.0 * 3.14159 * (a_body.x + a_body.y), step(200.0, code));
    v_mark.y = (fract(a_mark.y) * 2.0 - 0.05) * a_body.z;
  }
  vec3 middle = vec3(a_place.xy + ahead * (part == ${M.CLOTH} || a_extra.w > 0.5 ? 1.5 : 0.0), a_extra.x + 0.5);
  v_lit = vec2(citySunlit(middle, vec3(0.0, 0.0, 0.3)), citySky(middle, vec3(0.0, 0.0, 1.0)));
  v_positionEC = (czm_modelView * vec4(at, 1.0)).xyz;
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : czm_projection * vec4(v_positionEC, 1.0);
}`;

const list = (colors: readonly string[]) => colors.map((hex) => `vec3(${[1, 3, 5].map((i) => ((parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2).toFixed(4)).join(", ")})`).join(", ");
// The paints of cityStreets.ts, so that a car keeps its colour on coming near.
const PAINTS = ["#e6e8e8", "#b8bdc2", "#292b30", "#6b7078", "#e0e3e0", "#2b4775", "#9e211f", "#dba829"], CLOTHS = ["#8f1f24", "#1f4a38", "#233a5e", "#7a5a34", "#2b2b2e", "#a8552d"];

const FS = `
in vec3 v_place;
in vec3 v_normal;
in vec3 v_positionEC;
in vec2 v_mark;
flat in float v_part;
flat in float v_paint;
flat in float v_moving;
flat in vec2 v_lit;
flat in vec2 v_stem;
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
// Noise that meets itself after n cells round a stem.
float ring(vec2 p, float n) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = mod(i.x, n), b = mod(i.x + 1.0, n); return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y); }
// Plates of bark, n of them round the stem: how far inside one (0 in the crack between two), and which.
vec2 plates(vec2 p, float n) {
  vec2 cell = floor(p), f = p - cell; float first = 9.0, second = 9.0, which = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j)); float h = hash(vec2(mod(cell.x + o.x, n), cell.y + o.y) + 3.7);
    vec2 d = abs(o + vec2(0.1 + 0.8 * h, 0.1 + 0.8 * fract(h * 57.31)) - f); float r = d.x + 0.75 * d.y;
    if (r < first) { second = first; first = r; which = h; } else if (r < second) second = r;
  }
  return vec2(second - first, which);
}
// Bark at a share u round a stem and v metres up it: colour, and height in metres. trunk is metres round, kind picks the species, keep is 0 where it gets too fine to see.
vec4 bark(float u, float v, float trunk, float conifer, float kind, float tone, float keep) {
  float shift = tone * 40.0, broad = max(3.0, floor(trunk / 0.22 + 0.5)), patches = ring(vec2(u * broad, v * 2.6 + shift), broad), fine = max(6.0, floor(trunk / 0.012 + 0.5));
  if (conifer < 0.5 && kind > 0.34 && kind < 0.60) {
    // Plane: smooth, and scaling off in patches of three ages.
    float n = max(3.0, floor(trunk / 0.15 + 0.5)), wavy = 0.35 * (ring(vec2(u * n * 4.0, v * 22.0), n * 4.0) - 0.5);
    float old = ring(vec2(u * n, v * 5.0 + shift), n) + wavy, young = ring(vec2(u * n * 2.0, v * 8.0 + shift + 9.0), n * 2.0) + wavy;
    float a = smoothstep(0.44, 0.50, old), b = smoothstep(0.60, 0.64, young);
    vec3 color = mix(mix(vec3(0.275, 0.255, 0.180), vec3(0.165, 0.155, 0.108), a), vec3(0.195, 0.165, 0.122), b);
    // Older at the foot: brown and rough.
    float rough = 1.0 - smoothstep(0.2, 1.3, v + 1.6 * patches - 0.6);
    color = mix(color, vec3(0.120, 0.100, 0.074) * (0.7 + 0.6 * young), 0.75 * rough);
    float grain = ring(vec2(u * fine, v * 60.0), fine);
    return vec4(color * (0.88 + 0.24 * mix(0.5, grain, keep)), 0.0022 * (a + b) + 0.0006 * grain + 0.006 * rough * young);
  }
  if (conifer < 0.5 && kind > 0.24 && kind <= 0.34) {
    // Birch: pale, with dark bars across it, black and torn at the foot.
    float n = max(3.0, floor(trunk / 0.17 + 0.5)), row = v / 0.062, line = floor(row), at = u * n + hash(vec2(line, 4.0)) * n, own = hash(vec2(mod(floor(at), n), line));
    float across = abs(fract(at) - 0.5) / (0.12 + 0.38 * fract(own * 13.0)), bar = step(0.52, own) * (1.0 - smoothstep(0.65, 1.0, length(vec2(across, (fract(row) - 0.5) / (0.07 + 0.13 * fract(own * 29.0))))));
    float torn = smoothstep(0.50, 0.62, ring(vec2(u * n * 2.0, v * 7.0 + shift), n * 2.0) + 0.60 * (1.0 - smoothstep(0.0, 0.9, v)) - 0.24 + 0.2 * (ring(vec2(u * fine, v * 30.0), fine) - 0.5));
    vec3 color = vec3(0.450, 0.425, 0.375) * (0.82 + 0.30 * patches);
    color = mix(color, vec3(0.055, 0.046, 0.040), 0.85 * max(bar * mix(0.6, 1.0, keep), torn * (0.55 + 0.45 * ring(vec2(u * fine, v * 9.0), fine))));
    return vec4(color, -0.002 * bar - 0.006 * torn * ring(vec2(u * n * 5.0, v * 14.0), n * 5.0));
  }
  // Oak and lime: long plates between deep furrows; spruce: small scales.
  float n = max(4.0, floor(trunk / (conifer > 0.5 ? 0.036 : 0.050) + 0.5)), high = conifer > 0.5 ? 0.045 : 0.150;
  float some = max(2.0, floor(n * 0.4)), bend = ring(vec2(u * some, v * 7.0 + shift), some) - 0.5, slip = ring(vec2(u * n, shift), n) * 1.6 + ring(vec2(u * some, v * 3.0), some) * 1.5, grain = ring(vec2(u * fine, v * 24.0), fine);
  vec2 plate = plates(vec2(u * n + 1.1 * bend, v / high + shift + slip), n);
  // Finer cracks run up the plates.
  float ridge = smoothstep(-0.04, 0.55, plate.x + 0.34 * (grain - 0.5)) * (1.0 - 0.45 * smoothstep(0.60, 0.80, ring(vec2(u * n * 3.0, v * 11.0 + plate.y * 30.0), n * 3.0))), level = mix(0.66, ridge, keep);
  vec3 color = mix(conifer > 0.5 ? vec3(0.135, 0.092, 0.066) : mix(vec3(0.150, 0.128, 0.100), vec3(0.140, 0.108, 0.076), tone), vec3(0.165, 0.160, 0.140), 0.55 * patches);
  color *= (0.24 + 0.92 * level) * (0.84 + 0.32 * mix(0.5, plate.y, keep)) * (0.82 + 0.36 * mix(0.5, grain, keep));
  return vec4(color, (conifer > 0.5 ? 0.005 : 0.013) * ridge + 0.0025 * grain);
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
  if (part == ${M.RUBBER}) base = vec3(0.012);
  else if (part == ${M.PAINT}) {
    base = PAINTS[clamp(int(v_paint + 0.5), 0, 7)] * 0.9; gloss = 1.0; rough = 0.0;
    // Lacquer over metallic paint: deeper where one looks at it aslant.
    base *= 0.62 + 0.42 * max(0.0, -dot(ray, n));
    // Joints of doors, bonnet and boot.
    if (far < 45.0) {
      vec2 w = fwidth(v_mark) + 1e-5; float joint = 0.0, slim = max(0.004, 0.55 * w.y);
      if (v_mark.y < 2.0 && v_mark.x > -0.3 && v_mark.x < 2.3 && v_mark.y > 0.0) {
        joint = (1.0 - smoothstep(0.5, 1.5, abs(fract(v_mark.x + 0.5) - 0.5) / max(w.x, 0.004))) * step(v_mark.y, 0.62);
        if (v_mark.x > 0.0 && v_mark.x < 2.0) joint = max(joint, 1.0 - smoothstep(0.5, 1.5, abs(v_mark.y - 0.62) / slim));
      } else if (v_mark.y > 9.05 && (v_mark.x < 0.985 && v_mark.x > 0.0 || v_mark.x > 2.12)) joint = 1.0 - smoothstep(0.5, 1.5, abs(v_mark.y - 9.88) / max(w.y, 0.006));
      joint *= min(1.0, 0.010 / max(w.y, 1e-4));
      base *= 1.0 - 0.75 * joint; gloss *= 1.0 - 0.7 * joint;
    }
    base = mix(base, vec3(0.09, 0.085, 0.075), 0.35 * (1.0 - smoothstep(0.25, 0.75, v_place.z)) * noise(v_place.xy * 3.0 + v_place.z * 5.0));
  } else if (part == ${M.GLASS}) {
    base = vec3(0.012, 0.015, 0.017); gloss = 1.6; rough = 0.0;
    float band = floor(v_mark.x + 1e-4), u = v_mark.x - band;
    vec2 edge = min(vec2(u, v_mark.y), 1.0 - vec2(u, v_mark.y));
    bool frame = min(edge.x * (band < 1.5 ? 1.6 : 1.0), edge.y) < 0.035;
    if (band >= 4.0) { frame = v_mark.y < 0.03 || v_mark.y > 0.97 || abs(fract(v_mark.x * 0.5) - 0.5) < 0.012; glow = vec3(1.0, 0.85, 0.62) * 0.55 * lamps * (0.6 + 0.4 * noise(v_place.xy * 1.3)); }
    else {
      // The seats inside, against the light from the other side.
      float seat = band < 1.5 ? min(abs(u - 0.29), abs(u - 0.71)) / 0.11 : abs(u - 0.56) / 0.17;
      base = mix(vec3(0.030, 0.034, 0.038), vec3(0.008), step(length(vec2(seat, (v_mark.y - 0.28) / 0.34)), 1.0)) * (0.7 + 0.5 * v_mark.y);
      // The wipers' sweep, a darker strip along the top.
      if (band < 0.5) base *= 1.0 - 0.6 * smoothstep(0.80, 0.97, v_mark.y);
    }
    if (frame) { base = vec3(0.008); gloss = 0.35; glow = vec3(0.0); }
  } else if (part == ${M.METAL} || part == ${M.HUB}) {
    base = vec3(0.42, 0.43, 0.45); gloss = 0.5;
    if (part == ${M.HUB}) { float r = length(v_mark), spoke = abs(fract(atan(v_mark.y, v_mark.x) / 6.28318 * 5.0) - 0.5); float wide = mix(0.30, 0.17, r); base *= r > 0.93 ? 0.9 : r < 0.20 ? 0.55 : r < 0.24 ? 0.25 : 0.5 - spoke < wide ? 0.62 + 0.5 * smoothstep(wide, 0.0, 0.5 - spoke) : r < 0.70 ? 0.16 : 0.05; }
  } else if (part == ${M.HEAD}) {
    // A dark housing with lenses in it and a bright line below.
    float x = v_mark.x, lens = min(length(vec2((x - 0.67) * 0.95, (v_mark.y - 0.56) * 0.22)), length(vec2((x - 0.83) * 1.05, (v_mark.y - 0.56) * 0.22))), line = 1.0 - smoothstep(0.10, 0.16, abs(v_mark.y - 0.16));
    float bowl = 1.0 - smoothstep(0.050, 0.066, lens);
    bool board = x < 0.4;
    base = board ? vec3(0.01) : mix(mix(vec3(0.035), vec3(0.62), line), vec3(0.75, 0.78, 0.82) * (0.45 + 0.55 * smoothstep(0.0, 0.055, lens)), bowl); gloss = 1.4; rough = 0.0;
    glow = board ? vec3(1.0, 0.55, 0.12) * 1.3 * step(0.42, noise(vec2(v_place.x + v_place.y, v_place.z) * vec2(13.0, 9.0))) * step(0.001, v_moving) : vec3(1.0, 0.95, 0.84) * step(0.001, v_moving) * (lamps * (3.0 * bowl + 0.7 * line) + (1.0 - lamps) * 0.55 * line);
  }
  else if (part == ${M.TAIL}) {
    float rib = 0.75 + 0.25 * step(0.5, fract(v_mark.y * 5.0));
    base = vec3(0.30, 0.010, 0.010) * rib; gloss = 1.4; rough = 0.0;
    glow = vec3(1.0, 0.030, 0.018) * 1.4 * lamps * step(0.001, v_moving) * (0.35 + 0.9 * smoothstep(0.55, 0.7, v_mark.y));
  }
  else if (part == ${M.GRILLE}) { base = vec3(0.010) + vec3(0.05) * step(0.72, fract(v_mark.y * 6.0)) * (1.0 - smoothstep(8.0, 25.0, far)); gloss = 0.4; }
  else if (part == ${M.BARK}) {
    // Twigs are too thin for a pattern; farther off it is left to its mean.
    float kind = fract(v_paint * 71.7), thick = smoothstep(0.12, 0.35, v_stem.x);
    vec2 metres = vec2(v_mark.x * v_stem.x, v_mark.y), dx = dFdx(metres), dy = dFdy(metres);
    float dot_m = max(length(vec2(dx.x, dy.x)), 0.4 * length(vec2(dx.y, dy.y))), keep = thick * (1.0 - smoothstep(0.008, 0.026, dot_m));
    vec4 skin = bark(v_mark.x, v_mark.y, max(v_stem.x, 0.1), v_stem.y, kind, v_paint, keep);
    base = mix(vec3(0.105, 0.085, 0.066), skin.rgb, thick);
    // Moss on the north side and dirt splashed up from the ground.
    float foot = 1.0 - smoothstep(0.0, 0.9, v_mark.y), spots = max(3.0, floor(v_stem.x * 9.0)), speck = ring(vec2(v_mark.x * spots, v_mark.y * 14.0), spots);
    base = mix(base, vec3(0.050, 0.068, 0.022), thick * 0.75 * smoothstep(0.45, 0.85, 0.55 * (1.0 - smoothstep(0.0, 1.8, v_mark.y)) + 0.35 * n.y + 0.45 * speck - 0.12));
    base *= mix(1.0, 0.55, foot * foot * thick);
    // Rain darkens it, but not evenly.
    base *= 1.0 - u_wet * (0.30 + 0.25 * speck);
    gloss = 0.10 * u_wet;
    // The Sun rakes across the furrows: the slope of the pattern, from its change between neighbouring dots.
    float turned = dx.x * dy.y - dy.x * dx.y;
    vec2 rise = vec2(dFdx(skin.a), dFdy(skin.a));
    if (keep > 0.01 && abs(turned) > 1e-12) {
      vec2 slope = vec2(rise.x * dy.y - rise.y * dx.y, rise.y * dx.x - rise.x * dy.x) / turned;
      slope *= keep * min(1.0, 1.1 / max(length(slope), 1e-4));
      vec3 round_way = normalize(vec3(-n.y, n.x, 0.0) + vec3(1e-5, 0.0, 0.0)), up_way = cross(n, round_way);
      n = normalize(n - round_way * slope.x - up_way * slope.y * 0.6);
    }
  }
  else if (part == ${M.PIT}) {
    vec2 at = abs(v_mark); float thin = fwidth(v_mark.x) + fwidth(v_mark.y);
    if (v_mark.y > 2.0) base = vec3(0.30, 0.29, 0.27) * (0.72 + 0.4 * noise(v_mark * 26.0) + 0.16 * noise(v_mark * 5.0));
    else {
      float out_at = max(at.x, at.y), side_at = min(at.x, at.y), clod = noise(v_mark * 34.0 + seed * 50.0);
      base = vec3(0.070, 0.050, 0.034) * (0.5 + 0.7 * clod + 0.5 * noise(v_mark * 9.0 + seed * 90.0));
      // Slots in rings round the trunk, with bridges between them.
      if (fract(seed * 9.1) < 0.6 && out_at > 0.24) {
        float slot = 1.0 - smoothstep(0.24, 0.24 + max(0.08, thin / 0.036), abs(fract((out_at - 0.24) / 0.036) - 0.5));
        slot *= step(0.10, abs(fract(side_at / 0.13 + 0.5) - 0.5) * 2.0) * step(0.015, out_at - side_at) * step(0.275, out_at) * step(out_at, 0.51);
        slot = mix(slot, 0.42, smoothstep(0.012, 0.030, thin));
        base = mix(vec3(0.050, 0.043, 0.038) * (0.75 + 0.5 * clod), vec3(0.006), slot); gloss = 0.22 * (1.0 - slot);
      }
      // In the shade of its frame and of the trunk.
      base *= 0.55 + 0.45 * smoothstep(0.0, 0.05, 0.54 - out_at);
    }
  }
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
  } else if (part == ${M.STONE}) { base = vec3(0.33, 0.325, 0.31) * (0.72 + 0.4 * noise(v_place.xy * 24.0) + 0.16 * noise(v_place.xy * 2.0)); if (v_mark.x > 1.5) {
      // Seven signs of strokes on a plate.
      vec2 at = vec2((v_mark.x - 2.0) * 7.8 - 0.4, (v_mark.y - 0.2) / 0.6), sign_at = vec2(floor(at.x), floor(v_paint * 8.0 + fract(v_place.z) * 0.0)), dot_at = floor(vec2(fract(at.x) * 4.0, at.y * 5.0));
      bool ink = at.x > 0.0 && at.x < 7.0 && at.y > 0.0 && at.y < 1.0 && dot_at.x < 3.0 && (dot_at.x == 0.0 || hash(dot_at + sign_at * 7.0) > 0.48);
      base = mix(vec3(0.55), vec3(0.03, 0.04, 0.08), ink ? 1.0 - smoothstep(12.0, 30.0, far) * 0.6 : 0.0);
    } else if (v_mark.x > 0.5) base *= 1.0 - 0.5 * step(v_mark.y, 0.004 + 0.0004 * far); }
  else if (part == ${M.BROLLY}) { base = mix(vec3(0.015), CLOTHS[int(fract(seed * 5.7) * ${CLOTHS.length}.0)], step(0.55, fract(seed * 3.3))); gloss = 0.15; }
  else if (part == ${M.WALL} || part == ${M.RAIL}) {
    if (part == ${M.RAIL}) {
      // Uprights, a few of them bellied, between two rails; from farther off an even veil.
      float x = v_mark.x * 22.0, thin = fwidth(x), up = v_mark.y, upright = abs(fract(x) - 0.5) + 0.10 * sin(up * 6.28) * step(0.5, fract(x * 0.25));
      bool iron = upright < max(0.12, 0.5 * thin) || up < 0.07 || abs(up - 0.86) < 0.018 || (abs(up - 0.93) < 0.05 && abs(fract(x * 0.5) - 0.5) < 0.2);
      if (thin > 0.5 ? lot > 0.45 : !iron) discard;
      base = vec3(0.014, 0.016, 0.017); gloss = 0.2;
    } else {
      vec3 tint = vec3(floor(v_paint / 65536.0), mod(floor(v_paint / 256.0), 256.0), mod(v_paint, 256.0)) / 255.0;
      base = pow(tint, vec3(2.2)) * 0.62 * (0.84 + 0.2 * noise(vec2(v_place.x + v_place.y, v_place.z) * 2.0) + 0.08 * noise(vec2(v_place.x + v_place.y, v_place.z) * 21.0));
    }
  }
  else if (part == ${M.COVER}) {
    // Cast iron: a raised pattern polished by tyres, dirt between; the grate's slots are black.
    float fade = 1.0 - smoothstep(9.0, 24.0, far), high;
    if (v_mark.x < 1.5) {
      float r = length(v_mark), turn = atan(v_mark.y, v_mark.x) / 6.28318; vec2 stud = fract(v_mark * 6.0) - 0.5;
      high = r > 0.90 ? 1.0 : r > 0.86 ? -0.9 : r > 0.70 ? step(0.35, fract(turn * 24.0)) : step(abs(stud.x) + abs(stud.y), 0.34);
      if (seed > 0.35 && r < 0.70) high = step(0.42, fract((abs(v_mark.x) + abs(v_mark.y)) * 7.0));
    } else { vec2 q = vec2(v_mark.x - 2.0, v_mark.y); high = q.x < 0.10 || q.x > 0.90 || q.y < 0.06 || q.y > 0.94 ? 0.8 : abs(q.x - 0.5) < 0.05 || fract(q.y * 9.0) < 0.45 ? 0.6 : -1.0; }
    base = mix(vec3(0.075, 0.072, 0.068), high < 0.0 ? vec3(0.006) : mix(vec3(0.040, 0.034, 0.028), vec3(0.125, 0.120, 0.112), high), fade) * (0.8 + 0.4 * noise(v_place.xy * 9.0));
    gloss = 0.35 * step(0.5, high) * fade + 0.3 * u_wet;
  }
  else if (part == ${M.LAMP}) {
    // A bowl over small lenses, or a pane with the light behind its middle.
    bool plate = v_mark.x > 2.0; vec2 cell = plate ? (fract(v_mark * vec2(4.0, 8.0)) - 0.5) * 2.4 : v_mark;
    float core = 1.0 - smoothstep(0.1, 1.0, length(cell)); if (plate) core = mix(core, 0.4, smoothstep(12.0, 30.0, far));
    base = vec3(0.62, 0.60, 0.55) * (plate ? 0.45 + 0.75 * core : 0.75 + 0.35 * core); gloss = 0.8 * (1.0 - lamps); rough = 0.0;
    glow = vec3(1.0, 0.612, 0.218) * lamps * (0.80 + 1.1 * core);
  }
  else if (part == ${M.BLIND}) base = mix(vec3(0.10, 0.045, 0.02), vec3(0.03, 0.035, 0.04), step(0.5, fract(seed * 3.0)));
  // Snow lies on what faces up and does not move.
  if (!foliage && part != ${M.BROLLY} && v_moving < 0.001) base = mix(base, vec3(0.70, 0.74, 0.80), u_season.w * smoothstep(0.55, 0.85, n.z) * 0.92 * step(0.10, v_place.z));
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
  ground: ((x: number, y: number) => number) | null; east: number; north: number; people: number; busy: number; small: boolean;
  /** Of the houses (cityStyle.ts): 1 in Paris, 2 in London. */ look: number;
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
  private avatars: Avatars | null = null;
  private cast: AvatarSet | null = null;
  private readonly buckets = new Map<string, Map<number, number[]>>();
  private readonly eye = new Cartesian3();
  private readonly toCity: Matrix4;
  private resources: Destroyable[] = [];
  /** The share of the most people about, 0 to 1: see streetCrowd.ts. */
  busy: number;
  private gathered = { east: Infinity, north: Infinity, rain: false, late: false, busy: 0 };
  private bodies: Array<[number, number, number]> = [];
  private still: number[] = [];
  /** Who sits or stands about (settled.ts). */
  private settled: number[] = [];
  private last = 0;
  private built = false;
  private shared: Record<string, () => unknown> = {};
  private destroyed = false;

  constructor(options: StreetLifeOptions) {
    this.options = options;
    this.walker = { east: options.east, north: options.north };
    this.toCity = Matrix4.inverseTransformation(options.frame, new Matrix4());
    this.people = options.net ? new PassersBy(options.net, options.people, options.blocked, options.east, options.north, Math.round(options.people * options.busy), PEOPLE_FROM_M, PEOPLE_TO_M) : null;
    this.busy = options.busy;
    const crowd = (name: string, shape: models.Shape, most: number, reach: number, from = 0) => { this.crowds[name] = { shape, most: options.small ? Math.ceil(most * 0.6) : most, reach, from, rows: new Float32Array(most * FLOATS), count: 0, fresh: true }; };
    crowd("brolly", models.umbrella(), options.people, PEOPLE_REACH_M);
    for (const [kind, most] of [["saloon", 260], ["suv", 160], ["van", 60]] as const) { crowd(kind, models[kind](), 60, NEAR_CARS_M); crowd(kind + "Far", models[kind](false), most, NEAR_CARS_M); } crowd("bus", models.bus(), 24, NEAR_CARS_M);
    if (options.ground) { crowd("tree0", models.spruce(3), 130, LEAFY_TREES_M); crowd("far0", models.spruce(3, 9), 330, NEAR_TREES_M, LEAFY_TREES_M); } else for (let i = 0; i < 3; i++) { crowd("tree" + i, models.leafyTree(11 + i * 7, options.small ? 300 : 560), 60, LEAFY_TREES_M); crowd("far" + i, models.leafyTree(11 + i * 7, 84, true), options.small ? 90 : 190, NEAR_TREES_M, LEAFY_TREES_M); }
    for (const thing of THINGS) if (thing !== "parked" && thing !== "folk") crowd(thing, models[thing](), MOST[thing], REACH[thing]);
    crowd("lamp", options.look ? models.classicLamp() : models.modernLamp(), 90, NEAR_LAMPS_M);
    this.shade = { shape: models.patch(), most: 600, reach: 75, from: 0, rows: new Float32Array(600 * FLOATS), count: 0, fresh: true };
    const draw = (state: FrameState) => { const { command } = this.shade; if (!this.destroyed && command && this.shade.count && state.passes.render) state.commandList.push(command); };
    this.shades = { update: draw, isDestroyed: () => this.destroyed, destroy: () => undefined };
  }

  /** Trees close by, and people within hearing. */
  get company(): { trees: number; people: number } {
    const { people, avatars, walker, crowds } = this;
    let trees = 0, heard = 0;
    for (let k = 0; k < (this.options.ground ? 1 : 3); k++) trees += crowds["tree" + k].count;
    if (people && avatars) for (let i = 0; i < people.count; i++) if (Math.hypot(people.places[i * 4] - walker.east, people.places[i * 4 + 1] - walker.north) < 22) heard++;
    return { trees, people: heard };
  }

  /** The people have arrived: from now on they are about. */
  setCast(cast: AvatarSet): void { this.cast = cast; this.gathered.east = Infinity; if (this.people) for (let i = 0; i < this.people.count; i++) this.people.stride[i] = cast.people[this.who(i)].stride * Avatars.sizeOf(this.people.who[i]); }
  private who(i: number): number { return modelOf(this.people!.who[i], this.cast!.picks); }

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
    const { cast } = this, rain = this.wet > 0.35, late = this.night > 0.5, busy = tenths(this.busy), settled: number[] = [];
    this.gathered = { east, north, rain, late, busy };
    this.bodies = []; this.still = []; this.settled = settled;
    for (const thing of THINGS) {
      const list = set[thing], crowd = this.crowds[thing];
      if (crowd) crowd.count = 0;
      for (const i of this.around(thing, list, THING, REACH[thing] + MORE, crowd?.most ?? Math.ceil(MOST[thing] * (this.options.small ? 0.6 : 1)))) {
        const [x, y, heading, size, own] = list.subarray(i, i + THING), sin = Math.sin(heading), cos = Math.cos(heading), z = floor(x, y);
        if (thing === "parked") {
          this.still.push(x, y, sin, cos, size, own, z);
          for (const v of [-1.35, 0, 1.35]) this.bodies.push([x + sin * v, y + cos * v, 0.85]);
          continue;
        }
        if (cast && (thing === "bench" || thing === "cafe" || thing === "folk")) settle(thing satisfies Haunt, x, y, heading, size, own, z, PEOPLE_REACH_M, cast.picks, rain, late, settled, busy);
        if (thing === "folk") continue;
        if (HUNG.has(thing)) { const [high, tint] = unhung(own); this.add(crowd, x, y, sin, cos, thing === "unit" ? 1 : size, 1, 1, WALL_PAINTS[tint] ?? 0, z + high, 0, 0, 1); continue; }
        this.add(crowd, x, y, sin, cos, thing === "awning" ? size : 1, thing === "kerb" ? size : 1, 1, thing === "bicycles" ? Math.floor(own * 8) : own, z, 0, 0, thing === "bicycles" ? -2 : 0);
        if (thing === "bench" || thing === "bicycles") for (const v of [-0.5, 0.5]) this.bodies.push([x + cos * v, y - sin * v, thing === "bench" ? 0.30 : 0.45]);
        else if (thing === "bin" || thing === "bollard") this.bodies.push([x, y, thing === "bin" ? 0.24 : 0.07]);
        else if (thing === "planter" || thing === "cafe") this.bodies.push([x, y, thing === "cafe" ? 0.7 : 0.4]);
      }
    }
    const { lamp } = this.crowds, lamps = this.options.streets?.lamps;
    lamp.count = 0;
    if (lamps) for (const i of this.around("lamps", lamps, 3, NEAR_LAMPS_M + MORE, lamp.most)) {
      const [x, y, heading] = lamps.subarray(i, i + 3);
      this.add(lamp, x, y, Math.sin(heading), Math.cos(heading), 1, 1, 1, 0, floor(x, y) - (ground ? 0.04 : 0));
      this.bodies.push([x, y, 0.12]);
    }
    for (let i = 0; i < settled.length; i += SETTLED) {
      const seated = settled[i + 6] <= CLIP.SIT_LOOK ? 0.25 : 0, x = settled[i] + settled[i + 2] * seated, y = settled[i + 1] + settled[i + 3] * seated;
      // Somebody who comes where the walker stands does not hold them fast.
      if (Math.hypot(x - east, y - north) > 0.8) this.bodies.push([x, y, 0.27]);
    }
    if (this.people) this.people.settled = settled;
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
    for (const name of ["saloon", "suv", "van", "saloonFar", "suvFar", "vanFar", "bus", "brolly"]) crowds[name].count = 0;
    this.avatars?.clear();
    const car = (x: number, y: number, sin: number, cos: number, wide: number, long: number, high: number, paint: number, moving: number, lifted = 0, climb = 0) => {
      const kind = high > 2.6 ? "bus" : high > 1.9 ? "van" : long * 97 % 1 > 0.58 ? "suv" : "saloon", [w, l, h] = kind === "bus" ? [2.5, 11, 3.1] : kind === "van" ? [2.0, 5.4, 2.3] : kind === "suv" ? [1.9, 4.6, 1.48] : [1.85, 4.6, 1.45];
      let z = lifted, slope = Math.max(-0.9, Math.min(0.9, climb));
      if (ground) { const a = ground(x + sin * 3, y + cos * 3), b = ground(x - sin * 3, y - cos * 3); z = (a + b) / 2 + 0.05; slope = Math.max(-0.9, Math.min(0.9, (a - b) / 6)); }
      const away = Math.hypot(x - east, y - north);
      this.add(crowds[kind !== "bus" && away > FINE_CARS_M ? kind + "Far" : kind], x, y, sin, cos, wide / w, long / l, high / h, paint, z, 0, moving, slope - 2);
      if (away < 75) this.add(shade, x, y, sin, cos, wide * 0.47, long * 0.47, high * 0.85, 0.80, z);
    };
    const { still } = this;
    for (let i = 0; i < still.length; i += 7) { const paint = Math.floor(still[i + 5] * 64) % 8, tall = still[i + 5] * 13 % 1 > 0.9; car(still[i], still[i + 1], still[i + 2], still[i + 3], tall ? 2 : 1.82, tall ? 5.2 : still[i + 4], tall ? 2.3 : 1.42 + 0.16 * (still[i + 5] * 29 % 1), paint === 7 ? 1 : paint, 0); }
    const traffic = streets?.traffic;
    if (traffic) {
      traffic.walker = this.walker; traffic.crowd = people;
      if (people) people.cars = traffic;
      const { places, bodies } = traffic;
      for (let i = 0; i < traffic.count; i++) { const x = places[i * 4], y = places[i * 4 + 1]; if (Math.abs(x - east) < NEAR_CARS_M && Math.abs(y - north) < NEAR_CARS_M && Math.hypot(x - east, y - north) < NEAR_CARS_M) car(x, y, places[i * 4 + 2], places[i * 4 + 3], bodies[i * 4], bodies[i * 4 + 1], bodies[i * 4 + 2], bodies[i * 4 + 3], 1, traffic.lifts?.[i * 2], traffic.lifts?.[i * 2 + 1]); }
    }
    const { avatars } = this;
    if (people && avatars) {
      people.wanted = Math.round(people.count * this.busy);
      people.advance(seconds, east, north);
      const rain = this.wet > 0.35;
      for (let i = 0; i < people.count; i++) {
        const [x, y, sin, cos] = people.places.subarray(i * 4, i * 4 + 4), who = people.who[i], far = Math.hypot(x - east, y - north);
        if (far > PEOPLE_REACH_M) continue;
        const z = floor(x, y), model = this.who(i);
        avatars.add(model, far < PEOPLE_CLOSE_M, x, y, sin, cos, z, people.gait[i * 2] / (2 * Math.PI), people.gait[i * 2 + 1], who);
        if (far < 60) this.add(shade, x, y, sin, cos, 0.17, 0.13, 1.65, 0.5, z);
        if (rain) { const [a, b, c] = avatars.set.people[model].hand, size = Avatars.sizeOf(who); this.add(crowds.brolly, x + (cos * a + sin * b) * size, y + (cos * b - sin * a) * size, sin, cos, 1, 1, 1, who, z + c * size); }
      }
    }
    const { settled } = this;
    if (avatars) for (let i = 0; i < settled.length; i += SETTLED) {
      const x = settled[i], y = settled[i + 1], far = Math.hypot(x - east, y - north), clip = settled[i + 6], z = settled[i + 4], seated = clip <= CLIP.SIT_LOOK;
      if (far > settled[i + 10]) continue;
      avatars.add(settled[i + 5], far < PEOPLE_CLOSE_M, x, y, settled[i + 2], settled[i + 3], z, settled[i + 9], clip, settled[i + 7], settled[i + 8]);
      if (far < 60) this.add(shade, x, y, settled[i + 2], settled[i + 3], 0.19, seated ? 0.24 : 0.13, seated ? 1.25 : 1.65, seated ? 0.4 : 0.5, z);
    }
    for (const [name, a, b, high] of [["bin", 0.22, 0.22, 1], ["bench", 0.8, 0.25, 0.75], ["cafe", 0.9, 0.28, 0.75], ["planter", 0.42, 0.2, 0.85], ["bicycles", 0.42, 0.75, 0.8], ["lamp", 0.16, 0.16, 0]] as const) {
      const { rows, count } = crowds[name];
      for (let i = 0; i < count; i++) { const at = i * FLOATS; if (Math.hypot(rows[at] - east, rows[at + 1] - north) < 40) this.add(shade, rows[at], rows[at + 1], rows[at + 2], rows[at + 3], a, b, high, name === "bicycles" ? 0.15 : 0.55, rows[at + 8]); }
    }
  }

  update(frameState: FrameState): void {
    if (this.destroyed || !frameState.passes.render) return;
    const { walker, gathered } = this, now = performance.now(), seconds = this.last ? Math.min(0.12, (now - this.last) / 1000) : 0;
    this.last = now;
    if (Math.hypot(walker.east - gathered.east, walker.north - gathered.north) > 6 || gathered.rain !== this.wet > 0.35 || gathered.late !== this.night > 0.5 || gathered.busy !== tenths(this.busy)) this.gather();
    this.move(seconds);
    if (!this.built) { this.built = true; this.build(frameState.context); }
    if (this.cast && !this.avatars) this.avatars = new Avatars(frameState.context, this.cast, Math.ceil((this.options.people + SETTLED_MOST) / this.cast.people.length * 2.5), this.options.frame, { ...this.shared, u_reach: () => PEOPLE_REACH_M });
    this.avatars?.draw(frameState.commandList);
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
    const shared = { u_night: () => this.night, u_wet: () => this.wet, u_time: () => performance.now() / 1000 % 1000, u_eye: () => this.eye, u_air: () => this.air, u_season: () => this.season, u_strung: () => this.strung, u_sunLocal: () => this.sunLocal,
      u_heights: () => this.heights ?? defaultTexture, u_half: () => this.heights ? this.half : 0, u_top: () => this.top, u_thin: () => this.options.ground ? 0.36 : 1 };
    this.shared = shared;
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
        uniformMap: { ...shared, u_reach: () => reach, u_from: () => from },
      }) as Crowd["command"];
    }
  }

  isDestroyed(): boolean { return this.destroyed; }

  destroy(): void {
    const traffic = this.options.streets?.traffic;
    if (traffic) { traffic.walker = null; traffic.crowd = null; }
    this.avatars?.destroy();
    for (const resource of this.resources) if (!resource.isDestroyed()) resource.destroy();
    this.resources = [];
    this.destroyed = true;
  }
}
