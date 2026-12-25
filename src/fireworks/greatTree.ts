/**
 * The great Christmas tree, in metres: rows of drooping boughs around a dark
 * heart, strings of lamps, glass balls, a wide ribbon, a star, and presents on
 * a stage below. Without Cesium, so that it runs in tests; the surfaces are
 * worked out in cityFestive.ts.
 */
export const BOUGH = 8, BAUBLE = 9, BULB = 10, SASH = 11;
/** Paints of BAUBLE, by index; the last one shines like the star. */
export const BAUBLES = ["#b3141b", "#e0a634", "#efe0c2", "#7d0f1d", "#f2efe8", "#ffd36b"] as const;
const RED = 0, GOLD = 1, CHAMPAGNE = 2, WINE = 3, PEARL = 4, STAR = 5;
type Corner = readonly [number, number, number];
/** Nine numbers a vertex: place, normal, part, and two that the part explains. */
export interface Shape { readonly vertices: number[]; readonly indices: number[] }

const FOOT = 0.075, TOP = 0.955;
/** Reach of the boughs' tips at a share of the height, for a tree 1 wide from the trunk. */
export const outline = (share: number): number => share <= FOOT ? 1 : Math.max(0, 1 - (share - FOOT) / (TOP - FOOT)) ** 0.88;
const chance = (i: number, j: number): number => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

export function greatTree(shape: Shape, high: number, wide: number): Shape {
  const { vertices, indices } = shape, next = () => vertices.length / 9;
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d);
  const face = (corners: readonly Corner[], part: number, u: number, v: number) => {
    const [a, b, c] = corners, p = b.map((w, i) => w - a[i]), q = c.map((w, i) => w - a[i]), first = next();
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], size = Math.hypot(...n) || 1;
    for (const corner of corners) vertices.push(...corner, ...n.map((w) => w / size), part, u, v);
    for (let i = 1; i + 1 < corners.length; i++) indices.push(first, first + i, first + i + 1);
  };
  const turned = (profile: ReadonlyArray<readonly [number, number]>, sides: number, part: number, u: number, x = 0, y = 0, v = 0) => {
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r, z] = profile[k], [R, Z] = profile[k + 1], long = Math.hypot(Z - z, R - r) || 1, first = next();
      for (let i = 0; i <= sides; i++) {
        const cos = Math.cos(i / sides * 2 * Math.PI), sin = Math.sin(i / sides * 2 * Math.PI), n = [cos * (Z - z) / long, sin * (Z - z) / long, (r - R) / long];
        vertices.push(x + cos * r, y + sin * r, z, ...n, part, u, v, x + cos * R, y + sin * R, Z, ...n, part, u, v);
        if (i < sides) { const a = first + i * 2; quad(a, a + 2, a + 3, a + 1); }
      }
    }
  };
  const ball = (x: number, y: number, z: number, r: number, paint: number, finish: number) => {
    const first = next(), SIDES = 10, ROWS = 6;
    for (let k = 0; k <= ROWS; k++) for (let i = 0; i <= SIDES; i++) {
      const t = k / ROWS * Math.PI, a = i / SIDES * 2 * Math.PI, n = [Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), -Math.cos(t)];
      vertices.push(x + n[0] * r, y + n[1] * r, z + n[2] * r, ...n, BAUBLE, paint, finish);
      if (k < ROWS && i < SIDES) { const p = first + k * (SIDES + 1) + i; quad(p, p + 1, p + SIDES + 2, p + SIDES + 1); }
    }
  };
  /** Always faces the eye: half its width in the normal's x, its own number in y. */
  const bulb = (x: number, y: number, z: number, size: number, seed: number) => {
    const first = next();
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) vertices.push(x, y, z, size, seed, 0, BULB, u, v);
    quad(first, first + 1, first + 2, first + 3);
  };
  const reach = (z: number) => outline(z / high) * wide;

  // The dark heart: nothing behind shows through between the boughs.
  turned([[wide * 0.045, 0], [wide * 0.04, high * 0.08]], 10, BOUGH, 0, 0, 0, 0.0);
  turned([[wide * 0.02, high * 0.07], [wide * 0.70, high * 0.09], [wide * 0.33, high * 0.55], [0.02, high * 0.96]], 24, BOUGH, 0, 0, 0, 0.12);

  // Boughs, row over row: attached above their tips, drooping, the tip turned up again.
  const rows = Math.round(high / 1.75), tips: Array<[number, number, number, number]> = [];
  for (let k = 0; k < rows; k++) {
    const share = FOOT + (TOP - FOOT) * (k / rows), long = Math.max(0.55, outline(share) * wide), count = Math.max(6, Math.round(2 * Math.PI * long / 1.55)), STEPS = 5;
    for (let i = 0; i < count; i++) {
      const luck = chance(i, k), turn = (i + 0.5 * (k % 2) + 0.35 * (luck - 0.5)) / count * 2 * Math.PI, own = long * (0.86 + 0.24 * chance(k, i + 3)), z0 = share * high + 1.7 * (chance(i + 7, k) - 0.5) * Math.min(1, long / 4);
      const cos = Math.cos(turn), sin = Math.sin(turn), half = Math.min(1.45, 0.42 + own * 0.17), first = next(), drop = Math.min(2.6, 0.55 + own * 0.21), seed = 1 + Math.floor(luck * 60);
      for (let s = 0; s <= STEPS; s++) {
        const t = 0.30 + 0.70 * s / STEPS, out = own * t, up = z0 + drop * (1 - t) * 1.5 - drop * 0.30 * Math.sin(t * Math.PI) + 0.30 * drop * t ** 5, girth = half * Math.min(1, 0.55 + t * 0.9);
        // The middle rib is higher than the sides, which hang.
        for (const side of [-1, 0, 1]) vertices.push(cos * out - sin * girth * side, sin * out + cos * girth * side, up - Math.abs(side) * girth * 0.55, -sin * side * 0.55 + cos * 0.42, cos * side * 0.55 + sin * 0.42, 0.72, BOUGH, side, seed + Math.min(0.98, t * 0.98));
        if (s < STEPS) { const a = first + s * 3; quad(a, a + 3, a + 4, a + 1); quad(a + 1, a + 4, a + 5, a + 2); }
      }
      tips.push([turn, own, z0, k]);
    }
  }

  // Glass balls under the tips of some boughs, larger below; a few small ones deeper in.
  tips.forEach(([turn, own, z, k], i) => {
    const luck = chance(i, 11), share = z / high, lower = 1 - share;
    if (k > rows - 3 || luck > 0.34) return;
    const r = (0.30 + 0.42 * lower) * (0.75 + 0.5 * chance(i, 5)) * Math.min(1, high / 45), pick = chance(i, 23);
    ball(Math.cos(turn) * (own + 0.05), Math.sin(turn) * (own + 0.05), z - r * 0.75, r, pick < 0.34 ? RED : pick < 0.64 ? GOLD : pick < 0.80 ? CHAMPAGNE : pick < 0.92 ? WINE : PEARL, chance(i, 31) < 0.3 ? 1 : 0);
  });

  // Lamps on strings that climb round the tree, and single ones on the boughs.
  const TURNS = Math.round(high / 3.1), low = high * 0.085, span = high * 0.855;
  for (let at = 0, i = 0; at < 1; i++) {
    const z = low + span * at, turn = at * TURNS * 2 * Math.PI, r = reach(z) + 0.30, sway = 0.35 * Math.sin(turn * 9);
    bulb(Math.cos(turn) * r, Math.sin(turn) * r, z + sway, 0.15, chance(i, 41));
    at += 0.78 / Math.hypot(2 * Math.PI * r * TURNS, span);
  }
  tips.forEach(([turn, own, z], i) => { if (chance(i, 53) < 0.62) { const inner = 0.72 + 0.3 * chance(i, 59); bulb(Math.cos(turn + 0.05) * own * inner, Math.sin(turn + 0.05) * own * inner, z + 0.35 + (1 - inner) * own * 0.35, 0.10, chance(i, 61)); } });

  // The ribbon, in swags the other way round.
  const ROUNDS = 4.6, STEPS = Math.round(ROUNDS * 84), first = next();
  for (let i = 0; i <= STEPS; i++) {
    const at = i / STEPS, z = high * (0.13 + 0.75 * at), turn = -at * ROUNDS * 2 * Math.PI, swag = Math.abs(Math.sin(turn * (5 - 2 * at))), r = reach(z) + 0.28 + 0.12 * swag, half = 0.52 * (1 - 0.45 * at) * Math.min(1, high / 40);
    for (const side of [-1, 1]) vertices.push(Math.cos(turn) * r, Math.sin(turn) * r, z - 0.9 * (1 - at * 0.6) * swag + side * half, Math.cos(turn), Math.sin(turn), 0.25, SASH, side, at * 90);
    if (i < STEPS) { const a = first + i * 2; quad(a, a + 2, a + 3, a + 1); }
  }

  // The star: two cut stars through each other, so that it is one from every side.
  const size = high * 0.052, middle = high * 0.965 + size;
  turned([[0.10, high * 0.93], [0.05, middle - size * 0.5]], 8, BAUBLE, GOLD);
  for (const turn of [0, Math.PI / 2]) for (const front of [-1, 1]) for (let i = 0; i < 10; i++) {
    const at = (k: number): Corner => { const a = k * Math.PI / 5, r = k % 2 ? size * 0.42 : size, u = Math.sin(a) * r; return [Math.cos(turn) * u, Math.sin(turn) * u, middle + Math.cos(a) * r]; };
    const tip: Corner = [-Math.sin(turn) * front * size * 0.27, Math.cos(turn) * front * size * 0.27, middle];
    face(front > 0 ? [at(i + 1), at(i), tip] : [at(i), at(i + 1), tip], BAUBLE, STAR, 0);
  }

  // A round stage with golden edges, a low fence, and presents under the boughs.
  const stage = wide * 0.80;
  turned([[stage, 0], [stage, 0.75]], 40, BAUBLE, WINE, 0, 0, 2);
  turned([[stage + 0.08, 0.70], [stage + 0.08, 0.92], [stage - 0.25, 0.92]], 40, BAUBLE, GOLD);
  turned([[stage - 0.2, 0.90], [0.1, 0.90]], 40, BAUBLE, PEARL, 0, 0, 2);
  for (let i = 0; i < 60; i++) { const a = i / 60 * 2 * Math.PI; bulb(Math.cos(a) * (stage + 0.16), Math.sin(a) * (stage + 0.16), 0.80, 0.09, chance(i, 71)); }
  const box = (x: number, y: number, turn: number, a: number, b: number, z: number, h: number, paint: number, finish: number) => {
    const cos = Math.cos(turn), sin = Math.sin(turn), p = (u: number, v: number, w: number): Corner => [x + cos * u * a - sin * v * b, y + sin * u * a + cos * v * b, z + w * h];
    for (const [u, v, U, V] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) face([p(u, v, 0), p(U, V, 0), p(U, V, 1), p(u, v, 1)], BAUBLE, paint, finish);
    face([p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)], BAUBLE, paint, finish);
  };
  const COUNT = Math.round(wide * 1.7);
  for (let i = 0; i < COUNT; i++) {
    const turn = (i + 0.3 * chance(i, 81)) / COUNT * 2 * Math.PI, r = stage * (0.80 - 0.16 * (i % 2)), x = Math.cos(turn) * r, y = Math.sin(turn) * r;
    const a = 0.62 + 0.55 * chance(i, 83), b = 0.62 + 0.55 * chance(i, 87), h = 1.0 + 1.3 * chance(i, 89), paint = [RED, PEARL, WINE, CHAMPAGNE][i % 4], tie = paint === RED || paint === WINE ? GOLD : RED, skew = turn + 0.8 * chance(i, 91);
    box(x, y, skew, a, b, 0.9, h, paint, 2); box(x, y, skew, a * 1.015, 0.13, 0.9, h * 1.012, tie, 2); box(x, y, skew, 0.13, b * 1.015, 0.9, h * 1.012, tie, 2);
    for (const side of [-1, 1]) ball(x + Math.cos(skew + 0.6) * 0.20 * side, y + Math.sin(skew + 0.6) * 0.20 * side, 0.9 + h * 1.02 + 0.13, 0.19, tie, 2);
  }
  return shape;
}
