import { BoundingSphere, Cartesian3, Cartesian4, ComponentDatatype, IndexDatatype, Matrix4, PrimitiveType, TextureMagnificationFilter, TextureMinificationFilter } from "cesium";
import { Buffer, BufferUsage, DrawCommand, Pass, RenderState, ShaderProgram, VertexArray, type CesiumCommand, type Destroyable } from "../stars/cesiumRenderer.ts";
import { Sampler, Texture } from "./cityTerrain.ts";
import { HAZE_GLSL } from "./cityFacade.ts";
import type { FestiveTowers } from "./festiveTowers.ts";
import { BAUBLE, BAUBLES, BOUGH, BULB, greatTree, SASH } from "./greatTree.ts";
import { treeSize, type Festival, type FestivePlaces } from "./cityFestival.ts";

/** Surfaces, told apart in the shader. */
const SOLID = 0, STRING = 1, MOTIF = 2, LANTERN = 4, SCREEN = 5, RIBBON = 6, BEAD = 7;
/** Colours of solid things, by index. */
const COLORS = ["#7a5138", "#c9302c", "#f3efe6", "#e2b13c", "#5b3a26", "#2f6b3c", "#ffd489", "#b9241f", "#1d1a18", "#e8751a"] as const;
const WOOD = 0, RED = 1, WHITE = 2, GOLD = 3, HIDE = 4, GREEN = 5, GLOW = 6, SCARLET = 7, DARK = 8, CARROT = 9;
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

/** 1 wide and 1 high, with golden caps and a tassel below; its middle at height 0.5. */
const lantern = (model = new Model(), x = 0, y = 0, z = 0, wide = 1, high = 1) => {
  const at = (r: number, h: number): [number, number] => [r * wide, z + h * high];
  return model.turned([at(0.20, 0.16), at(0.36, 0.22), at(0.49, 0.36), at(0.5, 0.52), at(0.46, 0.68), at(0.34, 0.80), at(0.20, 0.86)], 12, LANTERN, x, y)
    .turned([at(0.001, 0.12), at(0.21, 0.12), at(0.21, 0.17), at(0.18, 0.17)], 8, SOLID, x, y, GOLD).turned([at(0.21, 0.85), at(0.21, 0.92), at(0.001, 0.93)], 8, SOLID, x, y, GOLD)
    .turned([at(0.05, -0.22), at(0.03, 0.12)], 5, SOLID, x, y, SCARLET);
};

/** A wall's picture or a ribbon: 1 wide along y, 1 high, facing right (-x is the wall). */
const sheet = (part: number) => {
  const model = new Model();
  for (const [y, z] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) model.vertices.push(0, y, z, 1, 0, 0, part, y + 0.5, z);
  model.indices.push(0, 1, 2, 0, 2, 3);
  return model;
};

/** Ribbons that tie up a building, 1 wide, 1 long and 1 high, and their bow on top is a model of its own. */
const ribbons = () => {
  const model = new Model(), OUT = 0.508, BAND = 0.075;
  const strip = (corners: readonly Corner[], normal: Corner, across: 0 | 1 | 2) => {
    const first = model.vertices.length / 9;
    for (const corner of corners) model.vertices.push(...corner, ...normal, RIBBON, corner[across] / BAND, 0);
    model.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  for (const side of [-OUT, OUT]) {
    strip([[side, -BAND, 0], [side, BAND, 0], [side, BAND, 1.004], [side, -BAND, 1.004]], [Math.sign(side), 0, 0], 1);
    strip([[-BAND, side, 0], [BAND, side, 0], [BAND, side, 1.004], [-BAND, side, 1.004]], [0, Math.sign(side), 0], 0);
  }
  strip([[-OUT, -BAND, 1.004], [OUT, -BAND, 1.004], [OUT, BAND, 1.004], [-OUT, BAND, 1.004]], [0, 0, 1], 1);
  strip([[-BAND, -OUT, 1.006], [BAND, -OUT, 1.006], [BAND, OUT, 1.006], [-BAND, OUT, 1.006]], [0, 0, 1], 0);
  return model;
};

/** 1 wide: four loops, two tails and a knot. */
const bow = () => {
  const model = new Model(), STEPS = 14;
  const band = (points: readonly (readonly [number, number])[], turn: number, wide: number) => {
    const cos = Math.cos(turn), sin = Math.sin(turn), first = model.vertices.length / 9;
    points.forEach(([out, up], i) => {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]], du = b[0] - a[0], dz = b[1] - a[1], long = Math.hypot(du, dz) || 1, girth = wide * (0.45 + 0.55 * Math.min(1, Math.hypot(out, up) / 0.3));
      for (const side of [-1, 1]) model.vertices.push(cos * out - sin * girth * side, sin * out + cos * girth * side, up, -cos * dz / long, -sin * dz / long, du / long, RIBBON, side, 0);
      if (i + 1 < points.length) { const k = first + i * 2; model.indices.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    });
  };
  for (let k = 0; k < 4; k++) band(Array.from({ length: STEPS + 1 }, (_, i) => { const t = i / STEPS * 2 * Math.PI; return [0.25 * (1 - Math.cos(t)), 0.05 + 0.17 * (1 - Math.cos(t)) / 2 + 0.13 * Math.sin(t)] as const; }), Math.PI / 4 + k * Math.PI / 2, 0.10);
  for (const turn of [0.1, Math.PI * 0.95]) band([[0.04, 0.07], [0.2, 0.05], [0.34, 0.02], [0.5, 0.05]], turn, 0.07);
  return model.turned([[0.001, 0], [0.07, 0.02], [0.095, 0.09], [0.07, 0.17], [0.001, 0.2]], 10, SOLID, 0, 0, RED);
};

/** 1 wide and about 1 high: fur below, felt that leans over, a ball at its tip. */
const hat = () => {
  const model = new Model(), RINGS = 11, SIDES = 18;
  const lean = (t: number): [number, number, number] => [0.62 * t * t * t, 0, 0.10 + 0.92 * t - 0.34 * t * t * t];
  for (let k = 0; k < RINGS; k++) {
    const first = model.vertices.length / 9;
    for (const t of [k / RINGS, (k + 1) / RINGS]) for (let i = 0; i <= SIDES; i++) {
      const [x, y, z] = lean(t), r = 0.46 * (1 - t) ** 0.85 + 0.035, turn = i / SIDES * 2 * Math.PI, tilt = 1.1 * t * t;
      const cx = Math.cos(turn) * Math.cos(tilt), cz = -Math.cos(turn) * Math.sin(tilt);
      model.vertices.push(x + cx * r, y + Math.sin(turn) * r, z + cz * r, Math.cos(turn) * 0.9, Math.sin(turn) * 0.9, 0.42, SOLID, SCARLET, 0);
    }
    for (let i = 0; i < SIDES; i++) { const a = first + i, b = a + SIDES + 1; model.indices.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  const [x, , z] = lean(1);
  model.turned([[0.44, 0], [0.53, 0.03], [0.555, 0.10], [0.53, 0.17], [0.42, 0.20]], 22, SOLID, 0, 0, WHITE);
  return ball(model, x + 0.02, 0, z - 0.02, 0.115, WHITE);
};
const ball = (model: Model, x: number, y: number, z: number, r: number, color: number, flat = 1) => model.turned(Array.from({ length: 8 }, (_, i) => { const t = i / 7 * Math.PI; return [Math.max(0.0001, Math.sin(t) * r), z - Math.cos(t) * r * flat] as const; }), 14, SOLID, x, y, color);

/** 1 high: a snowman with hat, scarf, carrot and a wave. */
const snowman = () => {
  const model = ball(ball(ball(new Model(), 0, 0, 0.22, 0.25, WHITE), 0, 0, 0.53, 0.175, WHITE), 0, 0, 0.765, 0.122, WHITE);
  model.turned([[0.185, 0.862], [0.185, 0.878], [0.115, 0.88], [0.108, 1.0], [0.001, 1.0]], 14, SOLID, 0, 0, DARK).turned([[0.118, 0.882], [0.117, 0.91]], 14, SOLID, 0, 0, RED);
  model.turned([[0.12, 0.645], [0.155, 0.665], [0.12, 0.69]], 14, SOLID, 0, 0, RED).block(0.05, 0.11, 0.12, 0.185, 0.46, 0.66, RED);
  for (const x of [-0.045, 0.045]) ball(model, x, 0.108, 0.80, 0.017, DARK);
  for (let i = 0; i < 3; i++) ball(model, 0, 0.170 - 0.004 * (i - 1) ** 2 + (i === 2 ? 0.012 : 0), 0.60 - i * 0.075, 0.02, DARK);
  // The carrot: a small pyramid.
  for (let i = 0; i < 4; i++) { const p = (k: number): Corner => [0.024 * Math.cos(k * Math.PI / 2), 0.115, 0.765 + 0.024 * Math.sin(k * Math.PI / 2)]; model.face([p(i + 1), p(i), [0, 0.235, 0.76]], CARROT); }
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) { const x = side * (0.15 + i * 0.028), z = 0.57 + i * (side > 0 ? 0.030 : -0.012); model.block(x - 0.018, x + 0.018, -0.011, 0.011, z - 0.012, z + 0.014, HIDE); }
  return model;
};

const DRAGON_LONG_M = 175;
/** In metres, its head at y = 0 and its body behind; the shader bends it along its way. */
const dragon = () => {
  const model = new Model(), RINGS = 90, SIDES = 12;
  const girth = (s: number) => 4.3 * Math.min(1, 0.62 + s * 5) * (1 - 0.86 * Math.max(0, (s - 0.45) / 0.55) ** 1.4);
  const first = 0;
  for (let k = 0; k <= RINGS; k++) for (let i = 0; i <= SIDES; i++) {
    const s = k / RINGS, turn = i / SIDES * 2 * Math.PI, r = girth(s);
    model.vertices.push(Math.cos(turn) * r, -s * DRAGON_LONG_M, Math.sin(turn) * r, Math.cos(turn), 0, Math.sin(turn), BEAD, i / SIDES, s);
    if (k < RINGS && i < SIDES) { const a = first + k * (SIDES + 1) + i, b = a + SIDES + 1; model.indices.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  // A comb of fins, legs, and a flaming tail.
  for (let k = 1; k < 58; k++) { const s = k / 60, y = -s * DRAGON_LONG_M, r = girth(s); model.face([[0, y + 1.5, r * 0.9], [0, y - 1.6, r * 0.9], [0, y - 2.2, r + 2.6 * (1 - 0.6 * s)]], CARROT); }
  for (const s of [0.16, 0.52]) for (const side of [-1, 1]) { const y = -s * DRAGON_LONG_M, x = side * girth(s) * 0.8; model.block(x - 0.9, x + 0.9, y - 1.2, y + 1.2, -7.5, -2, GOLD).block(x - 1.5, x + 1.5, y - 0.6, y + 3.0, -8.4, -7.3, GOLD); }
  for (const x of [-1.8, 0, 1.8]) model.face([[x * 0.3, -DRAGON_LONG_M + 2, 0.4], [x * 0.3, -DRAGON_LONG_M + 2, -0.4], [x * 2, -DRAGON_LONG_M - 11, x === 0 ? 3 : 0]], CARROT);
  // Head: skull, open jaws, brows, horns, mane, eyes, whiskers.
  model.block(-3.6, 3.6, -1.5, 5.2, -1.2, 3.8, GOLD).block(-2.6, 2.6, 5.2, 11.5, -0.4, 2.2, GOLD).block(-1.9, 1.9, 10.6, 12.2, 1.4, 3.0, SCARLET).block(-2.3, 2.3, 2.5, 10.2, -3.6, -2.2, GOLD).block(-1.6, 1.6, 3.5, 11.8, -2.2, -1.8, RED);
  for (const side of [-1, 1]) {
    model.block(side * 2.6 - 0.9, side * 2.6 + 0.9, 3.4, 5.5, 3.2, 4.9, SCARLET);
    for (let i = 0; i < 5; i++) model.block(side * (1.9 + i * 0.5) - 0.45 + i * 0.04, side * (1.9 + i * 0.5) + 0.45 - i * 0.04, 0.8 - i * 1.9, 2.8 - i * 1.9, 3.6 + i * 1.1, 4.8 + i * 1.1, WHITE);
    for (let i = 0; i < 4; i++) model.face([[side * 3.3, -1 - i, 2.8 - i * 1.5], [side * 3.3, -1 - i, 1.0 - i * 1.5], [side * (7.6 - i * 0.6), -7.5 - i, 3.2 - i * 2.2]], CARROT);
    for (let i = 0; i < 4; i++) model.block(side * 2.3 - 0.25, side * 2.3 + 0.25, 6 + i * 1.5, 6.6 + i * 1.5, -1.3, -0.3, WHITE);
    for (let i = 0; i < 9; i++) { const x = side * (2.4 + i * 1.0), y = 11 - i * 0.9, z = 1.2 + 1.5 * Math.sin(i * 0.7); model.block(x - 0.6, x + 0.6, y - 0.28, y + 0.28, z - 0.28, z + 0.28, GLOW); }
    model.motif([side * 3.2, 5.7, 3.4], 1.0);
  }
  // The pearl it chases.
  return model.motif([0, 24, 0], 3.4);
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
uniform float u_time;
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
  if (u_flight.w > 1.5) {
    // The dragon follows its head round the city, winding as it goes.
    float turn = u_flight.x + a_corner.y / u_flight.y, round = u_flight.y + 20.0 * sin(turn * 5.0);
    place = vec4(a_place.xy + round * vec2(cos(turn), sin(turn)), normalize(vec2(-sin(turn), cos(turn)) + 0.16 * cos(turn * 5.0) * vec2(cos(turn), sin(turn))));
    up += u_flight.z + 26.0 * sin(turn * 7.0) + 3.0 * sin(u_time * 1.5 + a_corner.y * 0.06);
  } else if (u_flight.w > 0.0) {
    // Round and round, rising and dipping.
    float turn = u_flight.x;
    place = vec4(a_place.xy + u_flight.y * vec2(cos(turn), sin(turn)), -sin(turn), cos(turn));
    up += u_flight.z + 24.0 * sin(turn * 3.0) + 0.5 * sin(turn * 260.0 + a_corner.y);
  }
  vec2 ahead = place.zw, right = vec2(ahead.y, -ahead.x);
  vec3 p = a_corner * a_body.xyz;
  if (part == ${STRING}) p = vec3(0.0, a_corner.y * a_body.y, a_body.z - a_corner.x * a_body.x);
  if (u_flight.w > 1.5) p.y = 0.0;
  vec3 at = vec3(place.xy + right * p.x + ahead * p.y, p.z + up);
  v_place = at;
  v_normal = vec3(right * a_normalPart.x + ahead * a_normalPart.y, a_normalPart.z);
  v_part = a_normalPart.w; v_detail = a_detail; v_scheme = a_body.w; v_seed = fract(a_place.x * 0.137 + a_place.y * 0.291);
  v_positionEC = (czm_modelView * vec4(at, 1.0)).xyz;
  v_sizes = part == ${STRING} ? vec2(a_body.y, 0.0) : part == ${SCREEN} ? a_body.yz : a_body.xz;
  if (part == ${SCREEN}) v_seed = a_lift.z;
  // In front of the wall also from far off, where depth gets coarse.
  if (part == ${SCREEN} || part == ${RIBBON}) v_positionEC *= 1.0 - min(0.004, 1.2 / max(1.0, length(v_positionEC)));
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
  if (part == ${BULB}) {
    // Never smaller than about a pixel; just before the bough it hangs on.
    float size = max(a_normalPart.x, far * 0.00105);
    v_positionEC += vec3(a_detail * size, 0.0) - normalize(v_positionEC) * 0.35;
    v_normal = vec3(0.0, 0.0, a_normalPart.y);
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
uniform sampler2D u_words;
uniform vec4 u_air;
uniform vec4 u_season;
${HAZE_GLSL}
const vec3 COLORS[${COLORS.length}] = vec3[${COLORS.length}](${COLORS.map(rgb).join(", ")});
const vec3 BAUBLES[${BAUBLES.length}] = vec3[${BAUBLES.length}](${BAUBLES.map(rgb).join(", ")});
const vec3 BULBS[5] = vec3[5](vec3(1.0, 0.78, 0.42), vec3(1.0, 0.22, 0.16), vec3(0.28, 0.95, 0.36), vec3(0.30, 0.55, 1.0), vec3(1.0, 0.70, 0.20));
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 behindAir(vec3 color, float hidden) { return pow(mix(pow(max(color, 0.0), vec3(2.2)), pow(cityHaze(u_night), vec3(2.2)), hidden), vec3(1.0 / 2.2)); }
// Pictures of light, in metres on a wall this wide and high: colour, and how bright.
vec3 redGold(float t) { return mix(vec3(1.0, 0.10, 0.05), vec3(1.0, 0.72, 0.18), t); }
float star5(vec2 p, float size) { float a = atan(p.x, p.y), k = abs(fract(a / 1.25664 + 0.5) - 0.5) * 2.0; return step(length(p), size * mix(1.0, 0.42, pow(k, 0.8))); }
float crystal(vec2 p, float size) {
  float r = length(p) / size, a = abs(mod(atan(p.y, p.x) + 0.5236, 1.0472) - 0.5236);
  vec2 q = r * vec2(cos(a), sin(a));
  float hit = step(q.y, 0.07) * step(q.x, 1.0);
  for (int i = 0; i < 3; i++) { float s = 0.35 + 0.22 * float(i); hit = max(hit, step(abs((q.x - s) * 0.866 - q.y * 0.5), 0.06) * step(s, q.x) * step(q.y, 0.30 - 0.06 * float(i))); }
  return hit;
}
vec3 word(vec2 m, vec2 size, float strip, vec3 ink) {
  // One of eight strips of four signs, as large as the wall allows, going round slowly where it is high.
  float wide = min(size.x * 0.86, size.y / 4.6), high = wide * 4.0, u = (m.x - size.x * 0.5) / wide + 0.5;
  float period = max(size.y, high * 1.25), y = size.y > high * 1.6 ? mod(m.y + u_time * 5.0, high * 1.25) : m.y - (size.y - high) * 0.5;
  if (u < 0.0 || u > 1.0 || y < 0.0 || y > high) return vec3(0.0);
  return ink * smoothstep(0.35, 0.6, textureLod(u_words, vec2((strip + u) / 8.0, y / high), 0.0).r);
}
vec3 picture(int kind, vec2 m, vec2 size, float seed) {
  vec2 c = m - size * 0.5;
  if (kind == 0) {
    // Falling snow with great crystals in it.
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 2; i++) {
      float cell = i == 0 ? 23.0 : 7.5, fall = u_time * (i == 0 ? 4.0 : 7.0);
      vec2 q = vec2(m.x + size.x * 0.5, m.y + fall) / cell; q.x += 0.5 * mod(floor(q.y), 2.0);
      vec2 id = floor(q); float h = hash(id + 31.0 * float(i) + floor(seed * 90.0));
      vec2 off = (fract(q) - 0.5) * cell;
      if (h > 0.35) sum += i == 0 ? vec3(0.75, 0.92, 1.0) * crystal(off, 10.5) : vec3(0.55, 0.75, 1.0) * step(length(off), 1.1);
    }
    return sum + vec3(0.02, 0.05, 0.16) * step(0.5, fract(m.x / 2.6 * 0.5));
  }
  if (kind == 1) {
    // A tree as high as the wall allows, its lights running, a star on top.
    float high = min(size.y * 0.92, size.x * 2.6), t = (m.y - (size.y - high) * 0.4) / high;
    float tier = fract(t * 4.0), wide = min(size.x * 0.48, high * 0.24) * (1.0 - floor(t * 4.0) / 4.6 - 0.16 * tier) * (1.0 - 0.55 * tier);
    if (star5(c - vec2(0.0, size.y * -0.5 + (size.y - high) * 0.4 + high * 0.97), min(size.x, high) * 0.13) > 0.0) return vec3(1.0, 0.82, 0.25);
    if (t < 0.0 || t > 0.93 || abs(c.x) > wide) return vec3(0.0);
    vec2 id = floor(m / 4.2); float h = hash(id + seed * 50.0);
    if (length(fract(m / 4.2) - 0.5) < 0.30 && h > 0.45) return BULBS[int(h * 97.0) % 5] * (0.6 + 0.6 * step(0.0, sin(u_time * 2.5 + h * 30.0)));
    float chain = abs(fract((m.y + 5.0 * cos(c.x * 0.16)) / 11.0 - u_time * 0.12) - 0.5);
    return chain > 0.45 ? vec3(1.0, 0.75, 0.25) : vec3(0.03, 0.42, 0.10);
  }
  if (kind == 2) { float s = fract((m.x + m.y) / 22.0 - u_time * 0.16); return s < 0.42 ? vec3(0.95, 0.06, 0.06) : s < 0.5 || s > 0.92 ? vec3(0.0) : vec3(0.80); }
  if (kind == 3) return word(m, size, seed < 0.5 ? 1.0 : 2.0, mix(vec3(1.0, 0.16, 0.10), vec3(0.20, 0.95, 0.30), step(0.5, fract(u_time * 0.10 + seed * 3.0)))) + vec3(1.0, 0.85, 0.5) * step(0.93, hash(floor(m / 2.6) + floor(u_time * 1.5))) * 0.6;
  if (kind == 4) {
    // Presents stacked up the wall.
    float cell = min(size.x * 0.8, 24.0); vec2 q = vec2(c.x / cell + 0.5, m.y / cell), f = fract(q) - 0.5; float h = hash(vec2(floor(q.y), floor(seed * 70.0)));
    if (q.x < 0.0 || q.x > 1.0 || max(abs(f.x), abs(f.y)) > 0.44) return vec3(0.0);
    vec3 paper = h < 0.33 ? vec3(0.75, 0.04, 0.05) : h < 0.66 ? vec3(0.03, 0.40, 0.12) : vec3(0.05, 0.16, 0.62);
    return min(abs(f.x), abs(f.y)) < 0.055 || length(abs(f - vec2(0.0, 0.33)) - vec2(0.10, 0.0)) < 0.075 ? vec3(1.0, 0.80, 0.30) : paper;
  }
  if (kind == 10) return word(m, size, seed < 0.34 ? 4.0 : seed < 0.67 ? 5.0 : 6.0, vec3(1.0, 0.74, 0.20)) + vec3(0.42, 0.015, 0.01) * step(0.25, fract(m.y / 5.2));
  if (kind == 11) {
    // A square on its corner with the sign for luck, again and again.
    float cell = min(size.x * 0.96, 40.0); vec2 q = vec2(c.x, mod(m.y + u_time * 3.0, cell) - cell * 0.5) / cell; float d = abs(q.x) + abs(q.y);
    if (d > 0.49) return vec3(0.50, 0.02, 0.01) * step(0.6, fract((m.x + m.y) / 5.2));
    if (d > 0.44) return vec3(1.0, 0.74, 0.20);
    vec2 w = q / 0.52 + 0.5;
    float ink = w.x > 0.0 && w.x < 1.0 && w.y > 0.0 && w.y < 1.0 ? smoothstep(0.35, 0.6, textureLod(u_words, vec2((7.0 + w.x) / 8.0, (3.0 + w.y) / 4.0), 0.0).r) : 0.0;
    return mix(vec3(0.85, 0.05, 0.03), vec3(1.0, 0.78, 0.24), ink);
  }
  if (kind == 12) {
    // Lanterns rising.
    float cell = 15.0; vec2 q = vec2(m.x / cell, (m.y - u_time * 4.0) / (cell * 1.35)); q.y += 0.5 * mod(floor(q.x), 2.0);
    vec2 f = (fract(q) - 0.5) * vec2(1.0, 1.35); float body = length(f * vec2(1.0, 1.15));
    if (hash(floor(q) + seed * 40.0) < 0.2) return vec3(0.0);
    if (body < 0.36) return mix(vec3(0.95, 0.07, 0.03), vec3(1.0, 0.45, 0.10), step(0.8, cos(f.x * 40.0)));
    return abs(f.x) < 0.16 && abs(abs(f.y) - 0.35) < 0.05 || (abs(f.x) < 0.04 && f.y < -0.35) ? vec3(1.0, 0.75, 0.2) : vec3(0.0);
  }
  // Rockets that burst.
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float age = fract(u_time * 0.35 + float(i) * 0.27 + seed), id = floor(u_time * 0.35 + float(i) * 0.27 + seed) + float(i) * 17.0;
    vec2 at = vec2(0.2 + 0.6 * hash(vec2(id, seed * 30.0)), 0.25 + 0.65 * hash(vec2(seed * 50.0, id))) * size, off = m - at; float r = length(off), full = min(size.x * 0.6, 26.0) * sqrt(age), ray = abs(fract(atan(off.y, off.x) / 6.28318 * 14.0) - 0.5);
    if (r < full && r > full * 0.45 && ray < 0.17) sum += redGold(hash(vec2(id, 3.0))) * (1.0 - age) * 1.6;
  }
  return sum;
}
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
  } else if (part == ${SCREEN}) {
    // Points of light on the wall; from afar they run together.
    float pitch = 1.3, wide = far * 0.0011 / max(0.25, abs(dot(n, normalize(ray)))); vec2 m = v_detail * v_sizes, q = fract(m / pitch) - 0.5;
    float apart = 1.0 - smoothstep(0.25, 0.8, wide / pitch);
    vec3 shown = picture(scheme, (floor(m / pitch) + 0.5) * pitch, v_sizes, v_seed) * smoothstep(0.05, 0.6, u_night + 0.12);
    float bright = max(shown.r, max(shown.g, shown.b));
    // Switched off by day: what is left of the picture would show as black specks.
    if (u_night < 0.1 || bright < 0.05 || (apart > 0.02 && length(q) > mix(0.75, 0.40, apart))) discard;
    color = shown * (0.92 + 0.35 * apart);
    glow = lamps;
  } else if (part == ${RIBBON}) {
    // Tied round a box about the house, it would hang in mid-air for somebody in the street below.
    if (u_air.w < 30.0 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.0058)))) > smoothstep(90.0, 130.0, length(v_positionEC))) discard;
    // Satin with a line of lights along both edges.
    float edge = abs(v_detail.x), fold = 0.5 + 0.5 * abs(dot(n, normalize(ray)));
    vec3 satin = scheme == 6 ? vec3(0.92, 0.66, 0.16) : v_seed < 0.55 ? vec3(0.84, 0.07, 0.08) : v_seed < 0.8 ? vec3(0.90, 0.68, 0.20) : vec3(0.06, 0.48, 0.18);
    color = satin * mix(shade * 1.15, vec3(0.80), lamps) * fold * (0.92 + 0.10 * cos(edge * 9.0));
    if (edge > 0.80 && edge < 0.96) color = mix(color * 1.1, vec3(1.0, 0.90, 0.62), max(0.35, lamps));
    glow = 0.6 * lamps;
  } else if (part == ${BEAD}) {
    // Scales, row over row, gold on the belly; lit from inside like a paper dragon.
    vec2 q = vec2(v_detail.x * 14.0, v_detail.y * 120.0); q.x += 0.5 * mod(floor(q.y), 2.0);
    float scale = length(vec2(fract(q.x) - 0.5, (fract(q.y) - 0.1) * 0.8)), belly = smoothstep(0.55, 0.62, v_detail.x) * (1.0 - smoothstep(0.88, 0.95, v_detail.x));
    vec3 skin = mix(vec3(0.86, 0.08, 0.05), vec3(1.0, 0.72, 0.18), max(belly, smoothstep(0.42, 0.50, scale)));
    color = skin * mix(shade * 1.2, vec3(0.90 + 0.25 * sin(u_time * 3.0 + v_detail.y * 40.0) * belly), lamps);
    glow = lamps;
  } else if (part == ${BOUGH}) {
    // Twigs to both sides of a rib, pointing outwards; their ends make the edge.
    float along = fract(v_detail.y), seed = floor(v_detail.y), side = abs(v_detail.x), near = 1.0 - smoothstep(150.0, 420.0, far);
    float comb = seed < 0.5 ? 0.5 : abs(fract(along * 13.0 - side * 1.5 + seed * 0.37) - 0.5) * 2.0;
    if (seed > 0.5 && side > (0.98 - 0.50 * pow(along, 5.0)) * mix(0.82, 0.42 + 0.58 * comb, near)) discard;
    float needles = mix(0.5, hash(floor(vec2(v_detail.x * 9.0 + along * 14.0, along * 46.0 + seed * 7.0))), near), tip = seed < 0.5 ? 0.0 : smoothstep(0.30, 1.0, along);
    // Dark within, fresh at the tips; every bough a little different.
    vec3 green = mix(vec3(0.050, 0.105, 0.070), mix(vec3(0.085, 0.255, 0.105), vec3(0.120, 0.265, 0.120), fract(seed * 0.31)), tip * (0.55 + 0.45 * comb) * (0.70 + 0.45 * needles));
    float white = 0.62 * u_season.w * smoothstep(0.55, 1.05, tip * (1.05 - 0.55 * side) + 0.5 * (needles - 0.5)) * step(0.5, seed);
    color = mix(green * 1.75, vec3(0.80, 0.84, 0.90), white) * shade;
    // Lit by its own lamps.
    color += mix(green * vec3(1.55, 1.45, 0.65), vec3(0.30, 0.27, 0.18), white) * lamps * (0.35 + 0.85 * tip) * (0.7 + 0.5 * needles);
    glow = 0.7 * lamps;
  } else if (part == ${BAUBLE}) {
    vec3 paint = BAUBLES[clamp(int(v_detail.x + 0.5), 0, ${BAUBLES.length - 1})], look = normalize(ray);
    int finish = int(v_detail.y + 0.5);
    if (int(v_detail.x + 0.5) == ${BAUBLES.length - 1}) {
      // The star: cut faces, lit from inside.
      color = paint * mix(0.70 + 0.55 * max(0.0, dot(n, u_sunLocal)) + 0.15 * n.z, 1.0 + 0.22 * abs(dot(n, look)) + 0.05 * twinkle(0.3), lamps);
    } else if (finish == 2) {
      color = paint * (shade * 1.1 + vec3(0.62, 0.47, 0.30) * lamps * (0.75 + 0.35 * abs(n.z)));
      if (n.z > 0.9) color = mix(color, vec3(0.80, 0.84, 0.90) * (shade + 0.45 * lamps), 0.35 * u_season.w);
    } else {
      // Glass mirrors the sky above, the dark boughs below and the lamps around; frosted glass glitters instead.
      vec3 r = reflect(look, n);
      vec3 above = mix(mix(vec3(0.72, 0.80, 0.92), vec3(0.42, 0.58, 0.85), max(0.0, r.z)), vec3(0.10, 0.11, 0.20), u_night), mirror = mix(vec3(0.05, 0.07, 0.05), above, smoothstep(-0.25, 0.25, r.z));
      vec2 turn = vec2(atan(r.y, r.x) * 4.0, r.z * 6.0);
      float sparks = smoothstep(0.30, 0.10, length(fract(turn) - 0.5)) * step(0.45, hash(floor(turn) + 3.0)), rim = pow(1.0 - abs(dot(n, look)), 3.0);
      color = paint * (shade * 0.85 + mirror * 0.75 + vec3(0.40, 0.29, 0.17) * lamps) + mirror * rim * 0.6 + vec3(1.0, 0.95, 0.85) * pow(max(0.0, dot(r, u_sunLocal)), 60.0) * (1.0 - u_night) * (1.0 - overcast);
      color += vec3(1.0, 0.80, 0.48) * sparks * lamps * 0.55;
      if (finish == 1) color = paint * (shade + vec3(0.50, 0.38, 0.24) * lamps) * (0.75 + 0.75 * hash(floor(n.xy * 24.0) + floor(n.z * 24.0) + floor(u_time * 1.5)));
    }
    glow = 0.7 * lamps;
  } else if (part == ${BULB}) {
    float r = length(v_detail), blink = twinkle(v_normal.z);
    if (r > 1.0) discard;
    // A white-hot middle in warm glass; unlit, only the glass.
    color = mix(vec3(0.86, 0.78, 0.60) * shade * 1.2, mix(vec3(1.0, 0.70, 0.32), vec3(1.0, 0.95, 0.80), 1.0 - r * r) * (1.0 + 0.45 * blink), max(0.30, lamps));
    glow = lamps;
  } else if (part == ${SASH}) {
    // Gold satin between two woven edges.
    float edge = abs(v_detail.x), fold = 0.55 + 0.45 * abs(dot(n, normalize(ray))), wave = 0.86 + 0.22 * sin(v_detail.y * 2.6 + v_detail.x * 0.8);
    color = mix(vec3(0.74, 0.07, 0.09), vec3(0.95, 0.74, 0.32), step(0.76, edge)) * (shade * 1.15 + vec3(0.72, 0.58, 0.42) * lamps) * fold * wave;
    glow = 0.6 * lamps;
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
    color += paint * (scheme == 7 ? vec3(0.80, 0.82, 0.88) : vec3(0.86, 0.62, 0.38)) * lamps * (0.62 + 0.30 * max(0.0, n.z));
    if (inside) { color = mix(paint * 0.8, vec3(1.0, 0.80, 0.46), lamps); glow = lamps; }
  }
  out_FragColor = vec4(behindAir(color, cityHazeAmount(far) * (1.0 - 0.45 * glow)), 1.0);
}`;

const LOCATIONS = { a_corner: 0, a_normalPart: 1, a_detail: 2, a_place: 3, a_body: 4, a_lift: 5 };
interface FrameState { context: unknown; camera: { positionWC: Cartesian3 }; passes: { render: boolean }; commandList: CesiumCommand[] }
interface Things { model: Model; /** x, y, heading, width, length, height, scheme, metres above the ground there, size of flat figures. */ rows: number[][]; flies?: boolean }

const SLEIGH_ROUND_S = 75, DRAGON_ROUND_S = 110;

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
  private words: Destroyable | null = null;
  private things: Things[];
  private readonly frame: Matrix4;
  private readonly toCity: Matrix4;
  private readonly eye = new Cartesian3();
  private readonly flight = new Cartesian4(0, 620, 175, 1);
  private readonly chinese: boolean;
  private readonly rest = new Cartesian4();
  private commands: Array<{ command: CesiumCommand; flies: boolean }> | null = null;
  private resources: Destroyable[] = [];
  private destroyed = false;

  /** `lamps`: x, y, heading (cityFurniture.ts); `ground`: heights where it is not level. */
  constructor(feast: Festival, places: FestivePlaces, lamps: Float32Array, frame: Matrix4, ground: ((x: number, y: number) => number) | null = null, place = "", towers: FestiveTowers | null = null) {
    this.chinese = ["beijing", "shanghai", "hong-kong"].includes(place);
    this.feast = feast;
    this.frame = frame;
    this.toCity = Matrix4.inverseTransformation(frame, new Matrix4());
    this.things = [...arrange(feast, places, lamps), ...(towers ? dress(feast, towers) : []), ...peakHat(feast, place)];
    if (feast === "lunar") Cartesian4.fromElements(0, 640, 330, 2, this.flight);
    for (const { rows } of this.things) for (const row of rows) row[7] += ground?.(row[0], row[1]) ?? 0;
    if (ground) this.flight.z += 125;
  }

  update(frameState: FrameState): void {
    if (this.destroyed || !this.show || !frameState.passes.render) return;
    this.commands ??= this.build(frameState.context);
    this.flight.x = performance.now() / 1000 / (this.feast === "lunar" ? DRAGON_ROUND_S : SLEIGH_ROUND_S) * 2 * Math.PI % (2 * Math.PI);
    Matrix4.multiplyByPoint(this.toCity, frameState.camera.positionWC, this.eye);
    for (const { command, flies } of this.commands) if (!flies || this.flying) frameState.commandList.push(command);
  }

  /** Signs for the walls, drawn by the browser's own fonts: eight strips of four. */
  private sign(context: unknown): Destroyable {
    const cell = 128, canvas = document.createElement("canvas");
    canvas.width = cell * 8; canvas.height = cell * 4;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#000"; pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.fillStyle = "#fff"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.font = `900 ${cell * 0.86}px "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif`;
    const latin = this.chinese ? "圣诞快乐" : "NOEL";
    ["", latin, this.chinese ? "平安喜乐" : "XMAS", "", "恭贺新禧", "新年快乐", "万事如意", "福福福福"].forEach((strip, x) => [...strip].forEach((sign, y) => pen.fillText(sign, (x + 0.5) * cell, (y + 0.54) * cell, cell * 0.96)));
    const texture = new Texture({ context, source: canvas, sampler: new Sampler({ minificationFilter: TextureMinificationFilter.LINEAR, magnificationFilter: TextureMagnificationFilter.LINEAR }) });
    return texture;
  }

  private build(context: unknown): Array<{ command: CesiumCommand; flies: boolean }> {
    const shader = ShaderProgram.fromCache({ context, vertexShaderSource: VS, fragmentShaderSource: FS, attributeLocations: LOCATIONS });
    this.words = this.sign(context);
    this.resources.push(shader, this.words);
    const commands = this.things.filter(({ rows }) => rows.length).map(({ model, rows, flies = false }) => {
      const instances = Float32Array.from(rows.flatMap(([x, y, heading, wide, long, high, scheme, up, size = 1, seed = 0]) => [x, y, Math.sin(heading), Math.cos(heading), wide, long, high, scheme, up, size, seed, 0]));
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
        boundingVolume: new BoundingSphere(Matrix4.getTranslation(this.frame, new Cartesian3()), 14_000), modelMatrix: this.frame, pass: Pass.OPAQUE, castShadows: false,
        renderState: RenderState.fromCache({ depthTest: { enabled: true }, depthMask: true, cull: { enabled: false } }),
        uniformMap: { u_night: () => this.night, u_words: () => this.words, u_time: () => performance.now() / 1000 % 1000, u_thin: () => this.thin, u_eye: () => this.eye, u_sunLocal: () => this.sunLocal, u_air: () => this.air, u_season: () => this.season, u_flight: () => flies ? this.flight : this.rest },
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

/** What the buildings of festiveTowers.ts wear. */
export function dress(feast: Festival, { screens, presents, hats, figures }: FestiveTowers): Things[] {
  const christmas = feast === "christmas", rows = (from: Float32Array, size: number) => Array.from({ length: from.length / size }, (_, i) => [...from.subarray(i * size, i * size + size)]);
  const things: Things[] = [
    { model: sheet(SCREEN), rows: rows(screens, 7).map(([x, y, heading, wide, high, low, seed]) => {
      const kinds = christmas ? [0, 1, 2, 3, 0, 4, 1, 3] : [10, 11, 12, 13, 10, 11, 12, 13];
      return [x, y, heading, 1, wide, high, kinds[Math.floor(seed * 7.999)], low, 1, seed * 7.999 % 1];
    }) },
    { model: ribbons(), rows: rows(presents, 6).map(([x, y, heading, wide, long, high]) => [x, y, heading, wide, long, high, christmas ? 0 : 6, 0]) },
    { model: bow(), rows: rows(presents, 6).map(([x, y, heading, wide, long, high]) => { const size = Math.min(wide, long) * 0.92; return [x, y, heading, size, size, size, christmas ? 0 : 6, high * 1.005]; }) },
  ];
  if (christmas) {
    things.push({ model: hat(), rows: rows(hats, 5).map(([x, y, heading, wide, high]) => [x, y, heading, wide * 0.94, wide * 0.94, wide * 1.05, 7, high]) });
    things.push({ model: snowman(), rows: rows(figures, 5).map(([x, y, , wide, high]) => { const size = Math.min(34, wide * 1.15); return [x, y, 0.6, size, size, size, 7, high]; }) });
  } else {
    things.push({ model: lantern(), rows: [...rows(hats, 5).map(([x, y, , wide, high]) => { const size = Math.min(34, wide * 0.9); return [x, y, 0, size, size, size * 0.95, 9, high + size * 0.2]; }),
      ...rows(figures, 5).map(([x, y, , wide, high]) => { const size = Math.min(26, wide * 0.8); return [x, y, 0, size, size, size * 0.95, 9, high + size * 0.2]; })] });
    things.push({ model: dragon(), rows: [[0, 0, 0, 1.7, 1, 1.7, 4, 0, 1.6]], flies: true });
  }
  return things;
}

/** Hats for landmarks, the Matterhorn among them: place, heading, width, height of the brim above the ground there. */
const FAMOUS_HATS: Readonly<Record<string, readonly (readonly [number, number, number, number, number])[]>> = {
  zermatt: [[-7_008, -4_925, -0.9, 430, -175]], paris: [[0, -15, 0.8, 44, 284]], washington: [[5, -2.8, 0.3, 24, 148]], beijing: [[-22.5, 311, 0.6, 84, 522]],
};
const peakHat = (feast: Festival, place: string): Things[] => feast === "christmas" && FAMOUS_HATS[place] ? [{ model: hat(), rows: FAMOUS_HATS[place].map(([x, y, heading, wide, low]) => [x, y, heading, wide, wide, wide * 1.25, 7, low]) }] : [];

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
    const { high, wide } = treeSize(spot.clear), model = new Model();
    greatTree(model, high, wide);
    things.push({ model, rows: [[spot.x, spot.y, 0.4, 1, 1, 1, 3, 0]] });
    things.push({ model: sleigh(), rows: [[spot.x, spot.y, 0, 3, 3, 3, 4, 0, 3]], flies: true });
  } else {
    // A tower of great lanterns, one over another, and six around it on posts.
    const tower = new Model();
    const big = Math.max(1, treeSize(spot.clear).ring / 17);
    let z = 1.2;
    for (const [wide, high] of [[9, 8], [7, 6.4], [5, 4.8], [3.2, 3.2]]) { lantern(tower, 0, 0, z, wide, high); z += high * 0.8; }
    tower.block(-0.25, 0.25, -0.25, 0.25, 0, z, DARK).block(-3.4, 3.4, -3.4, 3.4, 0, 0.7, SCARLET).block(-3, 3, -3, 3, 0.7, 1.1, GOLD);
    for (let i = 0; i < 6; i++) { const x = Math.cos(i * Math.PI / 3) * 8, y = Math.sin(i * Math.PI / 3) * 8; tower.block(x - 0.08, x + 0.08, y - 0.08, y + 0.08, 0, 6.2, DARK); lantern(tower, x, y, 3.4, 2.4, 2.4); }
    things.push({ model: tower, rows: [[spot.x, spot.y, 0, big, big, big, 5, 0]] });
  }
  return things;
}
