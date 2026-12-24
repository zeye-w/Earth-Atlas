import { BoundingSphere, Cartesian3, Cartesian4, ComponentDatatype, IndexDatatype, Matrix4, PrimitiveType } from "cesium";
import { Buffer, BufferUsage, DrawCommand, Pass, RenderState, ShaderProgram, VertexArray, type CesiumCommand, type Destroyable } from "../stars/cesiumRenderer.ts";
import { HAZE_GLSL } from "./cityFacade.ts";
import type { Festival, FestivePlaces } from "./cityFestival.ts";

/** Surfaces, told apart in the shader. */
const SOLID = 0, STRING = 1, MOTIF = 2, FIR = 3, LANTERN = 4;
/** Colours of solid things, by index. */
const COLORS = ["#7a5138", "#c9302c", "#f3efe6", "#e2b13c", "#5b3a26", "#2f6b3c", "#ffd489", "#b9241f", "#1d1a18"] as const;
const WOOD = 0, RED = 1, WHITE = 2, GOLD = 3, HIDE = 4, GREEN = 5, GLOW = 6, SCARLET = 7, DARK = 8;
type Corner = readonly [number, number, number];

/** x to the right, y ahead, z up, in shares of an instance's sizes. Per vertex: place, normal, part, and two numbers that the part explains. */
class Model {
  readonly vertices: number[] = [];
  readonly indices: number[] = [];
  private get next(): number { return this.vertices.length / 9; }

  /** Counter-clockwise from outside. */
  face(corners: readonly Corner[], color: number): this {
    const [a, b, c] = corners, u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]), first = this.next;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n) || 1;
    for (const corner of corners) this.vertices.push(...corner, ...n.map((w) => w / size), SOLID, color, 0);
    for (let i = 1; i + 1 < corners.length; i++) this.indices.push(first, first + i, first + i + 1);
    return this;
  }
  block(w: number, e: number, s: number, n: number, low: number, high: number, color: number): this {
    this.face([[w, s, low], [e, s, low], [e, s, high], [w, s, high]], color).face([[e, s, low], [e, n, low], [e, n, high], [e, s, high]], color);
    this.face([[e, n, low], [w, n, low], [w, n, high], [e, n, high]], color).face([[w, n, low], [w, s, low], [w, s, high], [w, n, high]], color);
    return this.face([[w, s, high], [e, s, high], [e, n, high], [w, n, high]], color).face([[w, n, low], [e, n, low], [e, s, low], [w, s, low]], color);
  }
  /** A turned body: radius and height from below upwards. The two numbers: turn and height, 0 to 1. */
  turned(profile: readonly (readonly [number, number])[], sides: number, part: number, x = 0, y = 0, color = 0): this {
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r, z] = profile[k], [R, Z] = profile[k + 1], long = Math.hypot(Z - z, R - r) || 1, out = (Z - z) / long, up = (r - R) / long, first = this.next;
      for (let i = 0; i <= sides; i++) {
        const turn = i / sides, cos = Math.cos(turn * 2 * Math.PI), sin = Math.sin(turn * 2 * Math.PI);
        this.vertices.push(x + cos * r, y + sin * r, z, cos * out, sin * out, up, part, part === SOLID ? color : turn, z, x + cos * R, y + sin * R, Z, cos * out, sin * out, up, part, part === SOLID ? color : turn, Z);
        if (i < sides) { const a = first + i * 2; this.indices.push(a, a + 2, a + 3, a, a + 3, a + 1); }
      }
    }
    return this;
  }
  /** A flat figure that always faces the eye, `size` half its width in metres (the normal's x). */
  motif(at: Corner, size: number): this {
    const first = this.next;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.vertices.push(...at, size, 0, 0, MOTIF, u, v);
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    return this;
  }
}

/** A wire of lights: x is the share of the sag, y runs along it. */
const wire = () => {
  const STEPS = 10, model = new Model();
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    for (const side of [-1, 1]) model.vertices.push(4 * t * (1 - t), t - 0.5, 1, 0, 0, 1, STRING, t, side);
    if (i < STEPS) { const a = i * 2; model.indices.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  }
  return model;
};

/** In metres; opens ahead. */
const stall = (roof: number, trim: number) => {
  const model = new Model().block(-1.7, 1.7, -1.1, 1.0, 0, 1.05, WOOD).block(-1.7, 1.7, -1.1, -1.0, 1.05, 2.4, WOOD).block(-1.7, -1.6, -1, 1, 1.05, 2.4, WOOD).block(1.6, 1.7, -1, 1, 1.05, 2.4, WOOD);
  // The lit inside, and goods on the counter.
  model.face([[-1.6, -0.98, 1.05], [1.6, -0.98, 1.05], [1.6, -0.98, 2.35], [-1.6, -0.98, 2.35]].reverse() as unknown as Corner[], GLOW);
  for (let i = 0; i < 6; i++) model.block(-1.45 + i * 0.5, -1.15 + i * 0.5, 0.45, 0.85, 1.05, 1.22 + (i % 3) * 0.07, [RED, GOLD, GREEN][i % 3]);
  // Roof, its overhang striped.
  model.face([[-2.0, 1.75, 2.15], [2.0, 1.75, 2.15], [2.0, 0, 3.15], [-2.0, 0, 3.15]].reverse() as unknown as Corner[], roof).face([[2.0, -1.45, 2.3], [-2.0, -1.45, 2.3], [-2.0, 0, 3.15], [2.0, 0, 3.15]].reverse() as unknown as Corner[], roof);
  for (let i = 0; i < 8; i++) model.block(-2 + i * 0.5, -1.5 + i * 0.5, 1.70, 1.76, 1.90, 2.17, i % 2 ? trim : WHITE);
  return model.block(-1.8, 1.8, -1.2, 1.2, 2.32, 2.4, WOOD);
};

/** 1 high and 1 wide: five skirts of branches, a trunk and a star. */
const greatTree = () => {
  const model = new Model().turned([[0.035, 0], [0.03, 0.1]], 8, SOLID, 0, 0, HIDE);
  const TIERS = [[0.05, 0.34, 0.5], [0.22, 0.52, 0.41], [0.40, 0.69, 0.31], [0.57, 0.84, 0.215], [0.73, 0.97, 0.125]] as const;
  for (const [low, high, wide] of TIERS) model.turned([[0.02, low + 0.03], [wide, low], [wide * 0.52, low + (high - low) * 0.52], [0.006, high]], 22, FIR);
  return model.motif([0, 0, 0.995], 1.9);
};

/** 1 wide and 1 high, with golden caps and a tassel below; its middle at height 0.5. */
const lantern = (model = new Model(), x = 0, y = 0, z = 0, wide = 1, high = 1) => {
  const at = (r: number, h: number): [number, number] => [r * wide, z + h * high];
  return model.turned([at(0.20, 0.16), at(0.36, 0.22), at(0.49, 0.36), at(0.5, 0.52), at(0.46, 0.68), at(0.34, 0.80), at(0.20, 0.86)], 12, LANTERN, x, y)
    .turned([at(0.001, 0.12), at(0.21, 0.12), at(0.21, 0.17), at(0.18, 0.17)], 8, SOLID, x, y, GOLD).turned([at(0.21, 0.85), at(0.21, 0.92), at(0.001, 0.93)], 8, SOLID, x, y, GOLD)
    .turned([at(0.05, -0.22), at(0.03, 0.12)], 5, SOLID, x, y, SCARLET);
};

/** Sleigh and eight reindeer, in metres, heading along y. */
const sleigh = () => {
  const model = new Model().block(-0.75, 0.75, -1.5, 1.1, 0.45, 1.05, RED).block(-0.75, 0.75, -1.6, -1.1, 1.05, 1.9, RED).block(-0.62, 0.62, 1.1, 1.35, 0.6, 1.5, GOLD);
  for (const x of [-0.66, 0.58]) model.block(x, x + 0.08, -1.7, 1.9, 0.08, 0.18, GOLD).block(x, x + 0.08, -0.9, -0.8, 0.18, 0.45, GOLD).block(x, x + 0.08, 0.7, 0.8, 0.18, 0.45, GOLD);
  // Him, and his sack.
  model.block(-0.34, 0.34, -0.45, 0.2, 1.05, 1.95, SCARLET).block(-0.35, 0.35, -0.46, 0.21, 1.02, 1.14, WHITE).block(-0.2, 0.2, -0.32, 0.1, 1.95, 2.3, WHITE).block(-0.19, 0.19, -0.33, 0.06, 2.3, 2.55, SCARLET);
  model.block(-0.55, 0.55, -1.15, -0.55, 1.0, 2.15, WOOD);
  for (let row = 0; row < 4; row++) for (const x of [-0.55, 0.55]) {
    const y = 3.2 + row * 2.3, lope = (row + (x > 0 ? 1 : 0)) % 2 * 0.3;
    model.block(x - 0.22, x + 0.22, y - 0.7, y + 0.6, 0.95, 1.5, HIDE).block(x - 0.12, x + 0.12, y + 0.5, y + 0.8, 1.35, 2.0, HIDE).block(x - 0.12, x + 0.12, y + 0.7, y + 1.2, 1.85, 2.12, HIDE);
    for (const side of [-0.15, 0.09]) {
      model.block(x + side, x + side + 0.07, y + 0.45 + lope, y + 0.54 + lope, 0.3, 1.0, HIDE).block(x + side, x + side + 0.07, y - 0.68 - lope, y - 0.59 - lope, 0.3, 1.0, HIDE);
      model.block(x + side * 1.6, x + side * 1.6 + 0.05, y + 0.76, y + 0.81, 2.1, 2.65, WOOD).block(x + side * 1.6, x + side * 1.6 + 0.05, y + 0.6, y + 0.95, 2.4, 2.45, WOOD);
    }
    model.block(x - 0.02, x + 0.02, y - 2.1, y - 0.6, 1.2, 1.24, GOLD);
  }
  return model.motif([0.55, 11.4, 1.98], 0.34);
};

const VS = `
in vec3 a_corner;
in vec4 a_normalPart;
in vec2 a_detail;
in vec4 a_place;
in vec4 a_body;
in vec4 a_lift;
uniform vec4 u_flight;
out vec3 v_place;
out vec3 v_normal;
out vec3 v_positionEC;
out vec2 v_detail;
out vec2 v_sizes;
out float v_wide;
flat out float v_part;
flat out float v_scheme;
flat out float v_seed;
void main() {
  int part = int(a_normalPart.w + 0.5);
  vec4 place = a_place;
  float up = a_lift.x;
  if (u_flight.w > 0.0) {
    // Round and round, rising and dipping.
    float turn = u_flight.x;
    place = vec4(a_place.xy + u_flight.y * vec2(cos(turn), sin(turn)), -sin(turn), cos(turn));
    up += u_flight.z + 24.0 * sin(turn * 3.0) + 0.5 * sin(turn * 260.0 + a_corner.y);
  }
  vec2 ahead = place.zw, right = vec2(ahead.y, -ahead.x);
  vec3 p = a_corner * a_body.xyz;
  if (part == ${STRING}) p = vec3(0.0, a_corner.y * a_body.y, a_body.z - a_corner.x * a_body.x);
  vec3 at = vec3(place.xy + right * p.x + ahead * p.y, p.z + up);
  v_place = at;
  v_normal = vec3(right * a_normalPart.x + ahead * a_normalPart.y, a_normalPart.z);
  v_part = a_normalPart.w; v_detail = a_detail; v_scheme = a_body.w; v_seed = fract(a_place.x * 0.137 + a_place.y * 0.291);
  v_positionEC = (czm_modelView * vec4(at, 1.0)).xyz;
  v_sizes = part == ${STRING} ? vec2(a_body.y, 0.0) : a_body.xz;
  v_wide = 0.0;
  float far = length(v_positionEC);
  if (part == ${STRING}) {
    // Never thinner than about a pixel: a line of light from afar.
    v_wide = max(0.13, far * 0.00085);
    vec3 way = (czm_modelView * vec4(ahead, 0.0, 0.0)).xyz;
    v_positionEC += normalize(cross(way, v_positionEC) + 1e-5) * v_wide * a_detail.y;
  } else if (part == ${MOTIF}) {
    float size = max(a_normalPart.x * max(1.0, a_lift.y), far * 0.0016);
    v_positionEC += vec3(a_detail * size, 0.0) - normalize(v_positionEC) * 0.3;
    v_wide = size;
  }
  gl_Position = czm_projection * vec4(v_positionEC, 1.0);
}`;

const rgb = (hex: string) => `vec3(${[1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(", ")})`;
const FS = `
in vec3 v_place;
in vec3 v_normal;
in vec3 v_positionEC;
in vec2 v_detail;
in vec2 v_sizes;
in float v_wide;
flat in float v_part;
flat in float v_scheme;
flat in float v_seed;
uniform float u_night;
uniform float u_time;
uniform float u_thin;
uniform vec3 u_eye;
uniform vec3 u_sunLocal;
uniform vec4 u_air;
uniform vec4 u_season;
${HAZE_GLSL}
const vec3 COLORS[${COLORS.length}] = vec3[${COLORS.length}](${COLORS.map(rgb).join(", ")});
const vec3 BULBS[5] = vec3[5](vec3(1.0, 0.78, 0.42), vec3(1.0, 0.22, 0.16), vec3(0.28, 0.95, 0.36), vec3(0.30, 0.55, 1.0), vec3(1.0, 0.70, 0.20));
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 behindAir(vec3 color, float hidden) { return pow(mix(pow(max(color, 0.0), vec3(2.2)), pow(cityHaze(u_night), vec3(2.2)), hidden), vec3(1.0 / 2.2)); }
float twinkle(float seed) { return 0.72 + 0.28 * sin(u_time * (1.3 + 2.0 * fract(seed * 7.3)) + seed * 40.0); }
void main() {
  int part = int(v_part + 0.5), scheme = int(v_scheme + 0.5);
  float far = length(v_positionEC), lamps = min(1.0, 1.7 * u_night), overcast = max(u_air.y, u_air.z);
  vec3 ray = v_place - u_eye, n = normalize(v_normal);
  cityAt = v_place.z; cityThin = u_thin;
  cityToward = dot(normalize(ray.xy + 1e-5), normalize(u_sunLocal.xy + 1e-5));
  float sun = max(0.0, dot(n, u_sunLocal)) * (1.0 - 0.9 * overcast);
  vec3 shade = mix(vec3(0.50 + 0.20 * n.z + 0.50 * sun), vec3(0.16, 0.15, 0.17), u_night);
  vec3 color = vec3(0.0);
  float glow = 0.0;
  if (part == ${STRING}) {
    // Bulbs along the wire; too far off to tell apart they become one line.
    float every = 0.85, along = v_detail.x * v_sizes.x / every, cell = floor(along), seed = hash(vec2(cell, v_seed * 91.0));
    vec2 off = vec2((fract(along) - 0.5) * every, v_detail.y * v_wide);
    float apart = 1.0 - smoothstep(0.22, 0.40, v_wide);
    if (length(off) > mix(every, 0.12, apart) && !(abs(off.y) < 0.018 && u_night < 0.6)) discard;
    vec3 bulb = BULBS[scheme == 1 ? int(seed * 4.999) : scheme == 2 ? (seed < 0.6 ? 1 : 4) : 0];
    vec3 line = scheme == 1 ? mix(vec3(0.80, 0.55, 0.36), bulb, 0.55) : scheme == 2 ? vec3(1.0, 0.34, 0.16) : BULBS[0];
    vec3 lit = mix(line * 0.9, bulb * twinkle(seed) * 1.3 + 0.30 * apart, apart);
    color = mix(length(off) > 0.12 && apart > 0.5 ? vec3(0.12) : bulb * 0.55 + 0.25, lit, lamps);
    if (u_night < 0.25 && v_wide > 0.3 && hash(gl_FragCoord.xy) > 0.35) discard;
    glow = lamps;
  } else if (part == ${MOTIF}) {
    float r = length(v_detail), angle = atan(v_detail.y, v_detail.x);
    if (scheme == 3) {
      // A five-pointed star.
      float point = abs(fract((angle + 0.3142) / 1.25664 - 0.0) - 0.5) * 2.0;
      if (r > mix(0.42, 1.0, pow(point, 1.6))) discard;
      color = mix(vec3(0.95, 0.76, 0.26), vec3(1.0, 0.90, 0.58) * (1.0 + 0.1 * twinkle(0.3)), lamps);
    } else if (scheme == 4) {
      if (r > 1.0) discard;
      color = vec3(1.0, 0.16, 0.10);
    } else {
      // A snow crystal: six arms with side branches.
      float a = abs(mod(angle + 0.5236, 1.0472) - 0.5236);
      vec2 q = r * vec2(cos(a), sin(a));
      float wide = max(0.065, 0.55 * fwidth(q.y));
      bool arm = q.y < wide && q.x < 0.98, twig = false;
      for (int i = 0; i < 3; i++) { float s = 0.38 + 0.22 * float(i); twig = twig || (abs((q.x - s) * 0.866 - q.y * 0.5) < wide * 0.8 && q.x >= s && q.y < 0.27 - 0.05 * float(i)); }
      if (!arm && !twig && r > 0.12 && v_wide < 2.2) discard;
      color = mix(vec3(0.90, 0.93, 0.96), mix(vec3(0.80, 0.92, 1.0), vec3(1.0, 0.86, 0.55), step(0.5, v_seed)) * twinkle(v_seed), lamps);
    }
    glow = lamps;
  } else if (part == ${FIR}) {
    vec2 at = vec2(v_detail.x, v_detail.y);
    float high = v_sizes.y, round = 6.28318 * max(0.6, 0.5 * v_sizes.x * (1.0 - at.y));
    float needles = mix(0.5, hash(floor(vec2(at.x * round * 5.0, at.y * high * 5.0))), 1.0 - smoothstep(120.0, 400.0, far));
    color = mix(vec3(0.060, 0.135, 0.075), vec3(0.120, 0.225, 0.115), needles) * 1.7 * shade * (0.75 + 0.5 * smoothstep(-0.2, 0.8, n.z));
    color = mix(color, vec3(0.80, 0.84, 0.90) * shade, 0.75 * u_season.w * smoothstep(0.30, 0.65, n.z + 0.5 * (needles - 0.5)));
    // The lights inside brighten the branches around them.
    color += mix(vec3(0.125, 0.215, 0.065), vec3(0.36, 0.33, 0.26), 0.75 * u_season.w * smoothstep(0.30, 0.65, n.z + 0.5 * (needles - 0.5))) * lamps * (0.6 + 0.6 * needles);
    // Balls, each in a cell of its own; the rows shift.
    for (int layer = 0; layer < 2; layer++) {
      float size = layer == 0 ? 1.9 : 0.80, row = floor(at.y * high / size), ringed = max(3.0, floor(6.28318 * 0.5 * v_sizes.x * max(0.06, 1.02 - (row + 0.5) * size / high) / size));
      vec2 cell = vec2(floor(at.x * ringed + 0.5 * mod(row, 2.0)), row), in_cell = vec2(fract(at.x * ringed + 0.5 * mod(row, 2.0)), fract(at.y * high / size)) - 0.5;
      float seed = hash(cell + 13.0 * float(layer)), d = length(in_cell) * size;
      if (layer == 0) {
        float ball = 0.40;
        if (seed < 0.72 && d < ball) {
          vec3 paint = seed < 0.24 ? vec3(0.80, 0.09, 0.09) : seed < 0.50 ? vec3(0.92, 0.68, 0.20) : seed < 0.62 ? vec3(0.86, 0.88, 0.92) : vec3(0.15, 0.36, 0.72);
          float bulge = sqrt(1.0 - d * d / (ball * ball)), gleam = pow(max(0.0, 1.0 - length(in_cell * size / ball - vec2(-0.3, 0.35))), 3.0);
          color = paint * (mix(0.95, 0.62, u_night)) * (0.45 + 0.55 * bulge) + gleam * 0.8;
        }
      } else if (seed > 0.25) {
        float bulb = max(0.15, 0.0013 * far), blink = twinkle(seed), seen = min(1.0, 0.034 / (bulb * bulb) + 0.35);
        if (d < bulb) color = mix(color, BULBS[seed > 0.93 ? 1 : seed > 0.86 ? 3 : 0] * 1.7 * blink, max(0.25, lamps) * seen);
      }
    }
    glow = 0.8 * lamps;
  } else if (part == ${LANTERN}) {
    // Silk over ribs, lit from inside.
    float rib = smoothstep(0.10, 0.0, abs(fract(v_detail.x * 12.0) - 0.5) - 0.40), facing = abs(dot(n, normalize(ray)));
    vec3 silk = vec3(0.80, 0.08, 0.06) * (0.62 + 0.5 * rib);
    color = mix(silk * shade * 1.2, mix(vec3(0.86, 0.09, 0.04), vec3(1.0, 0.42, 0.14), facing * facing) * (0.72 + 0.28 * rib) * (0.95 + 0.05 * twinkle(v_seed)), lamps);
    glow = lamps;
  } else {
    vec3 paint = COLORS[clamp(int(v_detail.x + 0.5), 0, ${COLORS.length - 1})];
    paint = mix(paint, vec3(0.80, 0.84, 0.90), u_season.w * step(0.5, n.z) * 0.9);
    bool inside = int(v_detail.x + 0.5) == ${GLOW};
    color = paint * shade * 1.05;
    // What stands around the tree is lit by it and by its own lamps.
    color += paint * vec3(0.86, 0.62, 0.38) * lamps * (0.62 + 0.30 * max(0.0, n.z));
    if (inside) { color = mix(paint * 0.8, vec3(1.0, 0.80, 0.46), lamps); glow = lamps; }
  }
  out_FragColor = vec4(behindAir(color, cityHazeAmount(far) * (1.0 - 0.45 * glow)), 1.0);
}`;

const LOCATIONS = { a_corner: 0, a_normalPart: 1, a_detail: 2, a_place: 3, a_body: 4, a_lift: 5 };
interface FrameState { context: unknown; camera: { positionWC: Cartesian3 }; passes: { render: boolean }; commandList: CesiumCommand[] }
interface Things { model: Model; /** x, y, heading, width, length, height, scheme, metres above the ground there, size of flat figures. */ rows: number[][]; flies?: boolean }

const TREE_HIGH_M = 32, SLEIGH_ROUND_S = 75;

/** A city's decorations for a feast (a Cesium scene primitive): places from cityFestival.ts and the street lamps. */
export class CityFestive {
  show = true;
  night = 0;
  air = new Cartesian4();
  season = new Cartesian4();
  /** Mountain air. */
  thin = 1;
  /** The sleigh is out. */
  flying = false;
  readonly sunLocal = new Cartesian3(0, 0, 1);
  readonly feast: Festival;
  private things: Things[];
  private readonly frame: Matrix4;
  private readonly toCity: Matrix4;
  private readonly eye = new Cartesian3();
  private readonly flight = new Cartesian4(0, 620, 175, 1);
  private readonly rest = new Cartesian4();
  private commands: Array<{ command: CesiumCommand; flies: boolean }> | null = null;
  private resources: Destroyable[] = [];
  private destroyed = false;

  /** `lamps`: x, y, heading (cityFurniture.ts); `ground`: heights where it is not level. */
  constructor(feast: Festival, places: FestivePlaces, lamps: Float32Array, frame: Matrix4, ground: ((x: number, y: number) => number) | null = null) {
    this.feast = feast;
    this.frame = frame;
    this.toCity = Matrix4.inverseTransformation(frame, new Matrix4());
    this.things = arrange(feast, places, lamps);
    for (const { rows } of this.things) for (const row of rows) row[7] += ground?.(row[0], row[1]) ?? 0;
    if (ground) this.flight.z = 300;
  }

  update(frameState: FrameState): void {
    if (this.destroyed || !this.show || !frameState.passes.render) return;
    this.commands ??= this.build(frameState.context);
    this.flight.x = performance.now() / 1000 / SLEIGH_ROUND_S * 2 * Math.PI % (2 * Math.PI);
    Matrix4.multiplyByPoint(this.toCity, frameState.camera.positionWC, this.eye);
    for (const { command, flies } of this.commands) if (!flies || this.flying) frameState.commandList.push(command);
  }

  private build(context: unknown): Array<{ command: CesiumCommand; flies: boolean }> {
    const shader = ShaderProgram.fromCache({ context, vertexShaderSource: VS, fragmentShaderSource: FS, attributeLocations: LOCATIONS });
    this.resources.push(shader);
    const commands = this.things.filter(({ rows }) => rows.length).map(({ model, rows, flies = false }) => {
      const instances = Float32Array.from(rows.flatMap(([x, y, heading, wide, long, high, scheme, up, size = 1]) => [x, y, Math.sin(heading), Math.cos(heading), wide, long, high, scheme, up, size, 0, 0]));
      const usage = BufferUsage.STATIC_DRAW, shape = Buffer.createVertexBuffer({ context, typedArray: Float32Array.from(model.vertices), usage }), placed = Buffer.createVertexBuffer({ context, typedArray: instances, usage });
      const indexBuffer = Buffer.createIndexBuffer({ context, typedArray: Uint32Array.from(model.indices), usage, indexDatatype: IndexDatatype.UNSIGNED_INT });
      const float = { componentDatatype: ComponentDatatype.FLOAT }, vertex = { ...float, vertexBuffer: shape, strideInBytes: 36 }, instance = { ...float, vertexBuffer: placed, componentsPerAttribute: 4, strideInBytes: 48, instanceDivisor: 1 };
      const vertexArray = new VertexArray({ context, indexBuffer, attributes: [
        { ...vertex, index: 0, componentsPerAttribute: 3, offsetInBytes: 0 }, { ...vertex, index: 1, componentsPerAttribute: 4, offsetInBytes: 12 }, { ...vertex, index: 2, componentsPerAttribute: 2, offsetInBytes: 28 },
        { ...instance, index: 3, offsetInBytes: 0 }, { ...instance, index: 4, offsetInBytes: 16 }, { ...instance, index: 5, offsetInBytes: 32 },
      ] });
      this.resources.push(vertexArray);
      const command = new DrawCommand({
        vertexArray, shaderProgram: shader, owner: this, primitiveType: PrimitiveType.TRIANGLES, count: model.indices.length, instanceCount: rows.length,
        boundingVolume: new BoundingSphere(Matrix4.getTranslation(this.frame, new Cartesian3()), 4_500), modelMatrix: this.frame, pass: Pass.OPAQUE, castShadows: false,
        renderState: RenderState.fromCache({ depthTest: { enabled: true }, depthMask: true, cull: { enabled: false } }),
        uniformMap: { u_night: () => this.night, u_time: () => performance.now() / 1000 % 1000, u_thin: () => this.thin, u_eye: () => this.eye, u_sunLocal: () => this.sunLocal, u_air: () => this.air, u_season: () => this.season, u_flight: () => flies ? this.flight : this.rest },
      }) as CesiumCommand;
      return { command, flies };
    });
    this.things = [];
    return commands;
  }

  isDestroyed(): boolean { return this.destroyed; }

  destroy(): void {
    for (const resource of this.resources) if (!resource.isDestroyed()) resource.destroy();
    this.resources = [];
    this.commands = null;
    this.destroyed = true;
  }
}

/** What goes where for a feast. */
export function arrange(feast: Festival, { spot, strings, across, stalls }: FestivePlaces, lamps: Float32Array): Things[] {
  const christmas = feast === "christmas", things: Things[] = [], wires: number[][] = [], hung: number[][] = [];
  for (let i = 0; i < strings.length / 6; i++) {
    const [x, y, heading, long, high, sag] = strings.subarray(i * 6, i * 6 + 6);
    wires.push([x, y, heading, sag, long, high, christmas ? (i < across ? i % 3 === 2 ? 1 : 0 : i % 4 === 0 ? 1 : 0) : 2, 0]);
    // Red lanterns hang from the ones over streets.
    if (!christmas && i < across) for (const share of long > 14 ? [-0.3, -0.1, 0.1, 0.3] : [-0.2, 0.2]) {
      const drop = sag * (1 - 4 * share * share);
      hung.push([x + Math.sin(heading) * long * share, y + Math.cos(heading) * long * share, heading, 1.15, 1.15, 1.05, 9, high - drop - 1.05]);
    }
  }
  things.push({ model: wire(), rows: wires });
  const posts: number[][] = [];
  for (let i = 0; i < lamps.length; i += 3) {
    const [x, y, heading] = lamps.subarray(i, i + 3), at = (out: number): [number, number] => [x + Math.sin(heading) * out, y + Math.cos(heading) * out];
    if (Math.hypot(x - spot.x, y - spot.y) > 1_500) continue;
    if (christmas) posts.push([...at(0.95), heading, 1, 1, 1, 0, 7.3]);
    else for (const out of [0.6, 1.5]) posts.push([...at(out), heading, 0.8, 0.8, 0.9, 9, 7.45]);
  }
  things.push(christmas ? { model: new Model().motif([0, 0, 0], 0.95), rows: posts } : { model: lantern(), rows: [...posts, ...hung] });
  const stallRows: number[][] = [];
  for (let i = 0; i < stalls.length; i += 3) stallRows.push([stalls[i], stalls[i + 1], stalls[i + 2], 1, 1, 1, christmas ? 0 : 5, 0]);
  things.push({ model: christmas ? stall(WHITE, RED) : stall(SCARLET, GOLD), rows: stallRows });
  if (christmas) {
    const room = Math.max(9, Math.min(17, spot.clear - 4)), high = Math.min(TREE_HIGH_M, room * 2.4);
    things.push({ model: greatTree(), rows: [[spot.x, spot.y, 0.4, high * 0.52, high * 0.52, high, 3, 0]] });
    things.push({ model: sleigh(), rows: [[spot.x, spot.y, 0, 3, 3, 3, 4, 0, 3]], flies: true });
  } else {
    // A tower of great lanterns, one over another, and six around it on posts.
    const tower = new Model();
    let z = 1.2;
    for (const [wide, high] of [[9, 8], [7, 6.4], [5, 4.8], [3.2, 3.2]]) { lantern(tower, 0, 0, z, wide, high); z += high * 0.8; }
    tower.block(-0.25, 0.25, -0.25, 0.25, 0, z, DARK).block(-3.4, 3.4, -3.4, 3.4, 0, 0.7, SCARLET).block(-3, 3, -3, 3, 0.7, 1.1, GOLD);
    for (let i = 0; i < 6; i++) { const x = Math.cos(i * Math.PI / 3) * 8, y = Math.sin(i * Math.PI / 3) * 8; tower.block(x - 0.08, x + 0.08, y - 0.08, y + 0.08, 0, 6.2, DARK); lantern(tower, x, y, 3.4, 2.4, 2.4); }
    things.push({ model: tower, rows: [[spot.x, spot.y, 0, 1, 1, 1, 5, 0]] });
  }
  return things;
}
