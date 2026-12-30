import type { Point3 } from "../cityMesh.ts";
import { boxOutline, facadeLook, ringOutline, type Landmark, type Shape, type Surface } from "./shape.ts";

type Spot = readonly [number, number];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp = (a: Point3, b: Point3, t: number): Point3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);
const both = [-1, 1] as const;

/** A table of [height, value...] read between its rows. */
function profile(rows: readonly (readonly number[])[], at: number): number[] {
  const i = Math.max(1, Math.min(rows.length - 1, rows.findIndex(([z]) => z >= at))), a = rows[i - 1], b = rows[i], t = Math.max(0, Math.min(1, (at - a[0]) / (b[0] - a[0])));
  return a.slice(1).map((v, k) => mix(v, b[k + 1], t));
}

/** Corners given in a model's own frame, in the city's. */
const inCity = ([x, y]: Spot, heading: number, corners: readonly Spot[]): [number, number][] => {
  const c = Math.cos(heading * Math.PI / 180), s = Math.sin(heading * Math.PI / 180);
  return corners.map(([a, b]) => [x + a * c + b * s, y - a * s + b * c]);
};

/** Drawing on an upright wall that runs from p to q with its outside to the right: `u` metres along it, `z` up. */
function wall(shape: Shape, p: Spot, q: Spot) {
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / length, dy = (q[1] - p[1]) / length;
  const at = (u: number, z: number, out: number): Point3 => [p[0] + u * dx + out * dy, p[1] + u * dy - out * dx, z];
  return {
    length,
    /** A flat figure standing a little off the wall. */
    panel(points: readonly Spot[], surface: Surface, out = 0.2) { shape.face(points.map(([u, z]) => at(u, z, out)), surface); },
    /** A block against the wall; `free` where it stands above the wall and is seen from behind. */
    block(u0: number, u1: number, z0: number, z1: number, deep: number, surface: Surface, free = false) {
      const a = at(u0, z0, deep), b = at(u1, z0, deep), c = at(u1, z1, deep), d = at(u0, z1, deep), e = at(u0, z0, 0), f = at(u1, z0, 0), g = at(u1, z1, 0), h = at(u0, z1, 0);
      shape.face([a, b, c, d], surface).face([b, f, g, c], surface).face([e, a, d, h], surface).face([d, c, g, h], surface);
      if (z0 > 0) shape.face([a, e, f, b], surface);
      if (free) shape.face([f, e, h, g], surface);
    },
  };
}
/** A window with a round or a pointed head. */
const round = (u: number, wide: number, low: number, spring: number, cuts = 6): Spot[] => [[u - wide / 2, low], [u + wide / 2, low], ...steps(cuts + 1).map((i): Spot => { const a = Math.PI * i / cuts; return [u + wide / 2 * Math.cos(a), spring + wide / 2 * Math.sin(a)]; })];
const pointed = (u: number, wide: number, low: number, spring: number, rise = wide * 0.85): Spot[] => [[u - wide / 2, low], [u + wide / 2, low], [u + wide / 2, spring], [u + wide * 0.3, spring + rise * 0.6], [u, spring + rise], [u - wide * 0.3, spring + rise * 0.6], [u - wide / 2, spring]];

/** An eight-sided turret with a spire. */
function turret(shape: Shape, x: number, y: number, radius: number, low: number, high: number, tip: number, surface: Surface, roof: Surface) {
  shape.prism(ringOutline(radius, 8, x, y, 22.5), low, high, surface, { roof: null });
  shape.prism(ringOutline(radius * 1.16, 8, x, y, 22.5), high, high + 0.6, surface, { floor: true });
  shape.lathe([[radius, high + 0.6], [radius * 0.45, mix(high, tip, 0.5)], [0, tip]], 8, roof, x, y, 22.5);
}
function pinnacle(shape: Shape, x: number, y: number, wide: number, low: number, high: number, tip: number, surface: Surface) {
  shape.box(wide, wide, low, high, surface, x, y, { roof: null }).box(wide * 1.25, wide * 1.25, high, tip, surface, x, y, { top: 0.03, roof: null });
}
/** A gatehouse around the y axis: two legs and an arch between them, open from front to back. */
function gateway(shape: Shape, wide: number, deep: number, opening: number, spring: number, crown: number, top: number, surface: Surface, y = 0) {
  const leg = (wide - opening) / 2, cuts = 8;
  for (const side of both) shape.box(leg, deep, 0, top, surface, side * (opening + leg) / 2, y, { roof: null });
  // A flat Tudor arch: steep at the springing, nearly straight to the crown.
  const curve = steps(cuts + 1).map((i): Spot => { const t = 2 * i / cuts - 1; return [t * opening / 2, spring + (crown - spring) * (1 - Math.abs(t) ** 2.4)]; });
  for (let i = 0; i < cuts; i++) {
    const [a, b] = [curve[i], curve[i + 1]], front = y + deep / 2, back = y - deep / 2;
    shape.face([[a[0], back, a[1]], [b[0], back, b[1]], [b[0], back, top], [a[0], back, top]], surface);
    shape.face([[b[0], front, b[1]], [a[0], front, a[1]], [a[0], front, top], [b[0], front, top]], surface);
    shape.face([[a[0], back, a[1]], [a[0], front, a[1]], [b[0], front, b[1]], [b[0], back, b[1]]], surface);
  }
}

/* ---------------------------------------------------------------- Tower Bridge */

/** One of the two great towers around (0, y): stone over a steel frame, open below for the road. */
function bridgeTower(shape: Shape, y: number) {
  const X = 8.4, Y = 4.3, levels = [13, 22, 31, 40, 47];
  gateway(shape, 2 * X, 2 * Y, 9.8, 6, 10.4, 13, "granite", y);
  shape.box(2 * X, 2 * Y, 13, 47, "limestone", 0, y);
  for (const z of levels) shape.box(2 * X + 0.9, 2 * Y + 0.9, z - 0.45, z + 0.45, "marble", 0, y, { floor: true });
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = sx * (X + 0.2), at = y + sy * (Y - 0.1);
    turret(shape, x, at, 1.75, 0, 50.5, 60, "limestone", "slate");
    for (const z of levels) shape.prism(ringOutline(2.05, 8, x, at, 22.5), z - 0.45, z + 0.45, "marble", { floor: true });
    shape.beam([x, at, 59.8], [x, at, 61.6], 0.35, "gold");
  }
  for (const side of both) {
    // The broad faces, towards the river spans.
    const face = side < 0 ? wall(shape, [-X, y - Y], [X, y - Y]) : wall(shape, [X, y + Y], [-X, y + Y]), middle = X;
    for (const [low, high] of [[14.2, 19], [23.2, 28], [32.2, 36.6]]) {
      face.block(middle - 3.4, middle + 3.4, low - 0.5, low - 0.1, 0.5, "marble");
      for (const u of [-2.1, 0, 2.1]) face.panel(pointed(middle + u, 1.6, low, high), "iron");
      for (const u of [-5, 5]) face.panel(pointed(middle + u, 1.2, low + 0.4, high - 0.8), "iron");
    }
    // A gabled bay in the middle, up into the roof.
    shape.box(6.4, 1.4, 40, 51, "limestone", 0, y + side * Y, { roof: null });
    shape.gable(7, 5.4, 51, 57, "slate", "y", 0, y + side * (Y - 1.8), "limestone");
    const bay = side < 0 ? wall(shape, [-3.2, y - Y - 0.7], [3.2, y - Y - 0.7]) : wall(shape, [3.2, y + Y + 0.7], [-3.2, y + Y + 0.7]);
    for (const u of [1.2, 3.2, 5.2]) { bay.panel(pointed(u, 1.3, 48, 50.6), "iron"); bay.panel(pointed(u, 1.3, 41, 44.6), "iron"); }
    shape.beam([0, y + side * (Y + 0.7), 56.8], [0, y + side * (Y + 0.7), 58.6], 0.4, "marble");
    // The narrow faces, up and down the river.
    const flank = side < 0 ? wall(shape, [-X, y + Y], [-X, y - Y]) : wall(shape, [X, y - Y], [X, y + Y]);
    for (const [low, high] of [[2.4, 6], [14.2, 19], [23.2, 28], [32.2, 36.6], [41.4, 44.4]]) for (const u of [-0.85, 0.85]) flank.panel(pointed(Y + u, 1.3, low, high), "iron");
    shape.box(1.2, 4.4, 40, 49.5, "limestone", side * (X + 0.1), y, { roof: null });
    shape.gable(3.4, 5, 49.5, 54, "slate", "x", side * (X - 1), y, "limestone");
    const gable = side < 0 ? wall(shape, [-X - 0.7, y + 2.2], [-X - 0.7, y - 2.2]) : wall(shape, [X + 0.7, y - 2.2], [X + 0.7, y + 2.2]);
    gable.panel(pointed(2.2, 1.6, 41.5, 47), "iron");
  }
  // Battlements between the turrets, and the steep roof.
  for (const side of both) for (const u of [-5.8, -4.6, 4.6, 5.8]) shape.box(0.8, 0.5, 47.4, 48.8, "marble", u, y + side * (Y + 0.1));
  const eaves = boxOutline(15.2, 7, 0, y), ridge = boxOutline(4.6, 0.8, 0, y);
  shape.loft(eaves.map(([a, b]): Point3 => [a, b, 47.4]), ridge.map(([a, b]): Point3 => [a, b, 62.6]), "slate").box(4.6, 0.8, 62.6, 63, "marble", 0, y);
  for (const x of [-2.1, 2.1]) shape.beam([x, y, 63], [x, y, 65], 0.4, "gold", 0.1);
}

/** Two crescent trusses meeting near the road, from the great tower to the shore, with their hangers. */
function bridgeChain(shape: Shape, x: number, side: number) {
  const reach: readonly (readonly [Point3, Point3, number, number, number])[] = [[[x, side * 46, 40], [x, side * 112, 3.4], 3.6, 9.2, 14], [[x, side * 112, 3.4], [x, side * 134.4, 20], 0.6, 3.4, 5]];
  for (const [a, b, upper, lower, count] of reach) {
    const chord = (sag: number) => steps(count + 1).map((i): Point3 => { const t = i / count, p = lerp(a, b, t); return [p[0], p[1], p[2] - sag * 4 * t * (1 - t)]; });
    const above = chord(upper), below = chord(lower).map((p): Point3 => [p[0], p[1], Math.max(p[2], 1.8)]);
    shape.cable(above, 0.8, "steel").cable(below, 0.8, "steel");
    for (let i = 0; i < count; i++) {
      if (i) shape.beam(below[i], above[i], 0.4, "white");
      if (i && i < count - 1) shape.beam(i % 2 ? above[i] : below[i], i % 2 ? below[i + 1] : above[i + 1], 0.32, "white");
      if (i && below[i][2] > 2.4) shape.beam([x, below[i][1], 0.3], below[i], 0.32, "white");
    }
  }
  // The tie down to the anchorage on land.
  shape.beam([x, side * 142.4, 19], [x, side * 166, 0.4], 0.9, "steel");
}

const towerBridge: Landmark = {
  name: "Tower Bridge", at: [579, -922.2], heading: 22.8, height: 65,
  clears: inCity([579, -922.2], 22.8, [[-24, -146], [24, -146], [24, 146], [-24, 146]]),
  build(shape) {
    const inner = 41.7, outer = 138.5;
    // The road lies level with the banks; the leaves of the drawbridge meet in the middle.
    for (const side of both) {
      shape.box(9.6, 144, 0, 0.3, "iron", 0, side * 72.1);
      for (const x of [-6.7, 6.7]) shape.box(3.8, 144, 0, 0.3, "granite", x, side * 72.1);
      for (const x of [-8.7, 8.7]) for (const [from, to] of [[0.3, 36], [47.2, 134], [142.8, 144]]) {
        shape.box(0.35, to - from, 1.25, 1.55, "white", x, side * (from + to) / 2, { floor: true });
        const posts = Math.max(1, Math.round((to - from) / 4));
        for (let i = 0; i <= posts; i++) shape.box(0.35, 0.35, 0, 1.25, "steel", x, side * mix(from + 0.2, to - 0.2, i / posts), { roof: null });
      }
      // Piers in the stream, pointed against it, with the bridge masters' cabins.
      const y = side * inner;
      for (const way of both) {
        const nose: Spot[] = [[9.2, -7.4], [15, -7.4], [21.5, 0], [15, 7.4], [9.2, 7.4]], outline = way > 0 ? nose : nose.map(([a, b]): Spot => [-a, b]).reverse();
        shape.prism(outline.map(([a, b]): Spot => [a, b + y]), 0, 2.2, "granite").prism(outline.map(([a, b]): Spot => [a * 1.012, b * 1.05 + y]), 2.2, 2.7, "marble", { floor: true });
      }
      const cabin = side * (inner - 4.2);
      shape.box(3.6, 3.4, 2.7, 5.6, "limestone", 14.4, cabin, { roof: null }).box(4.2, 4, 5.6, 7.6, "slate", 14.4, cabin, { top: 0.1, floor: true });
      shape.box(3.6, 3.4, 2.7, 5.6, "limestone", -14.4, cabin, { roof: null }).box(4.2, 4, 5.6, 7.6, "slate", -14.4, cabin, { top: 0.1, floor: true });
      bridgeTower(shape, y);
      // The smaller tower on the bank.
      const bank = side * outer;
      gateway(shape, 19, 7.4, 9.8, 6, 10.4, 13, "granite", bank);
      shape.box(19, 7.4, 13, 22, "limestone", 0, bank);
      for (const z of [13, 22]) shape.box(20, 8.4, z - 0.4, z + 0.4, "marble", 0, bank, { floor: true });
      shape.loft(boxOutline(17, 6.4, 0, bank).map(([a, b]): Point3 => [a, b, 22.4]), boxOutline(10, 0.5, 0, bank).map(([a, b]): Point3 => [a, b, 30]), "slate").box(10, 0.5, 30, 30.4, "marble", 0, bank);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) turret(shape, sx * 9.5, bank + sy * 3.6, 1.45, 0, 24, 29.5, "limestone", "slate");
      for (const way of both) {
        const face = way < 0 ? wall(shape, [-9.5, bank - 3.7], [9.5, bank - 3.7]) : wall(shape, [9.5, bank + 3.7], [-9.5, bank + 3.7]);
        for (const u of [-5.4, -1.8, 0, 1.8, 5.4]) face.panel(pointed(9.5 + u, 1.3, 14.6, 18.6), "iron");
        shape.gable(5.4, 3.6, 22.4, 27, "slate", "y", 0, bank + way * 2.2, "limestone");
      }
      for (const x of [-8.6, 8.6]) bridgeChain(shape, x, side);
    }
    // The walkways high up between the towers: glazed galleries in a steel lattice.
    const end = inner - 4.2, low = 41.2, high = 45.4;
    for (const x of [-5.2, 5.2]) {
      shape.box(2.6, 2 * end, low + 0.3, high - 0.3, "glaze", x, 0, { floor: true });
      for (const z of [low, high]) shape.box(3.5, 2 * end, z - 0.35, z + 0.35, z === low ? "steel" : "white", x, 0, { floor: true });
      for (const way of both) for (let i = 0; i < 16; i++) {
        const at = x + way * 1.6, a = mix(-end, end, i / 16), b = mix(-end, end, (i + 1) / 16);
        shape.beam([at, a, low], [at, b, high], 0.3, "white").beam([at, a, high], [at, b, low], 0.3, "white");
        if (i % 2 === 0) shape.beam([at, a, low], [at, a, high], 0.45, "steel");
      }
      // Brackets under both ends.
      for (const way of both) shape.beam([x, way * end, 35.5], [x, way * (end - 7), low - 0.2], 0.7, "steel");
    }
  },
};

/* ------------------------------------------------------------------- The Shard */

/** Eight sloping sheets of glass around a tapering core; no two of them meet, and each ends at its own height. */
const shard: Landmark = {
  name: "The Shard", at: [-196, -1040], heading: 0, height: 310,
  clears: [[-235, -1065], [-180, -1090], [-155, -1080], [-160, -1048], [-172, -1040], [-170, -1005], [-200, -995], [-235, -1020]],
  build(shape) {
    const foot: Spot[] = [[23.5, -22.5], [33, 9.5], [19, 28], [-1, 38.5], [-24.5, 17.5], [-33, -9], [-15.5, -21.4], [5, -34.5]];
    const narrow = (z: number) => 1 - z / 338, middle: Spot = [-1, -1];
    const on = ([x, y]: Spot, z: number, out: Spot = [0, 0], far = 0): Point3 => [mix(middle[0], x, narrow(z)) + out[0] * far, mix(middle[1], y, narrow(z)) + out[1] * far, z];
    shape.look = facadeLook("bands");
    shape.loft(foot.map((p) => on(p, 0)), foot.map((p) => on(p, 246)), "glass").face(foot.map((p) => on(p, 246)), "steel");
    // Height, where its two edges run at the foot and at the top (0 to 1 is the width of its side of the building).
    const sheets = [[304, 0.03, 0.96, -0.15, 1.1], [292, 0.05, 0.96, 0.05, 1.4], [306, 0.05, 0.95, -0.1, 0.9], [298, 0.03, 0.97, 0.02, 1.25], [310, 0.04, 0.96, -0.1, 0.98], [288, 0.05, 0.99, -0.25, 1], [301, 0.02, 0.95, 0.1, 1.3], [285, 0.05, 0.95, -0.05, 1.05]];
    shape.look = facadeLook("grid", 1);
    sheets.forEach(([top, a0, b0, a1, b1], i) => {
      const p = foot[i], q = foot[(i + 1) % foot.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]), out: Spot = [(q[1] - p[1]) / length, (p[0] - q[0]) / length];
      const spot = (t: number): Spot => [mix(p[0], q[0], t), mix(p[1], q[1], t)];
      // The edges run straight; a piece at a time so that the rows of windows stay level.
      const edge = (z: number, far: number): [Point3, Point3] => { const t = z / top; return [on(spot(mix(a0, a1, t ** 3)), z, out, far), on(spot(mix(b0, b1, t ** 3)), z, out, far)]; };
      const levels = [0, 90, 170, 215, 246, 270, top], far = 1.1, thin = 0.5;
      for (let k = 0; k + 1 < levels.length; k++) {
        const [a, b] = edge(levels[k], far), [d, c] = edge(levels[k + 1], far), [e, f] = edge(levels[k], far - thin), [h, g] = edge(levels[k + 1], far - thin);
        shape.face([a, b, c, d], "paleGlass").face([f, e, h, g], "paleGlass").face([b, f, g, c], "steel").face([e, a, d, h], "steel");
        if (k + 2 === levels.length) shape.face([d, c, g, h], "steel");
      }
    });
    // Open decks and the steelwork inside the spire.
    for (let z = 252; z < 286; z += 6.6) shape.loft(foot.map((p) => on(p, z)), foot.map((p) => on(p, z + 0.8)), "steel").face(foot.map((p) => on(p, z + 0.8)), "steel").face(foot.map((p) => on(p, z)).reverse(), "steel");
    foot.forEach((p, i) => { if (i % 2 === 0) shape.beam(on(p, 246), on(p, 290), 0.7, "white"); });
    shape.box(3.4, 3.4, 246, 296, "steel", middle[0], middle[1], { top: 0.6 });
    // The lower block at its back.
    shape.look = facadeLook("bands", 1);
    shape.prism([[5, -34.5], [28.5, -56], [37.5, -37], [22, -23.5]], 0, 70, "paleGlass", { roof: "steel" }).prism([[23.5, -22.5], [28, -26], [40.5, -10.5], [31, -3]], 0, 74, "glass", { roof: "steel" });
    shape.box(9, 7, 70, 73.5, "steel", 24, -39);
  },
};

/* ------------------------------------------------------------ St Paul's Cathedral */

/** Two storeys of Portland stone between p and q: coupled pilasters, round-headed windows below, framed niches above, cornices and a balustrade. */
function wrenWall(shape: Shape, p: Spot, q: Spot, bays: number) {
  const face = wall(shape, p, q), bay = face.length / bays;
  face.block(0, face.length, 0, 2.6, 0.9, "granite");
  for (const [low, high, deep] of [[14.6, 15.4, 0.7], [15.4, 16.2, 1.1], [28.6, 29.5, 0.7], [29.5, 30.3, 1.2]]) face.block(-0.3, face.length + 0.3, low, high, deep, "marble");
  face.block(0, face.length, 30.3, 32, 0.4, "limestone", true);
  for (let i = 0; i <= bays; i++) for (const d of i === 0 ? [0.75] : i === bays ? [-0.75] : [-0.8, 0.8]) for (const [low, high] of [[2.6, 14.6], [16.2, 28.6]]) face.block(i * bay + d - 0.5, i * bay + d + 0.5, low, high, 0.45, "marble");
  for (let i = 0; i < bays; i++) {
    const u = (i + 0.5) * bay, wide = Math.min(3, bay - 3.4);
    if (wide < 1) continue;
    face.panel(round(u, wide + 1, 4.4, 10.2), "marble", 0.15);
    face.panel(round(u, wide, 4.9, 10.1), "iron", 0.35);
    face.block(u - wide / 2 - 0.5, u + wide / 2 + 0.5, 18.2, 24.2, 0.3, "marble");
    face.panel(round(u, wide * 0.7, 19, 22.2), "slate", 0.5);
    face.panel([[u - wide / 2 - 0.9, 24.4], [u + wide / 2 + 0.9, 24.4], [u, 26]], "marble", 0.55);
  }
}

/** A bell tower of the west front above the roofs, around (x, y). */
function wrenTower(shape: Shape, x: number, y: number) {
  shape.box(13, 13, 31, 40.5, "limestone", x, y, { roof: null });
  shape.box(14, 14, 40, 41, "marble", x, y, { floor: true });
  const corners = boxOutline(13, 13, x, y);
  corners.forEach((p, i) => {
    const face = wall(shape, p, corners[(i + 1) % 4]);
    for (const u of [1, 2.6, 10.4, 12]) face.block(u - 0.5, u + 0.5, 32, 40, 0.4, "marble");
    face.panel(ringOutline(2.3, 16, 6.5, 36), "marble", 0.15);
    face.panel(ringOutline(1.8, 16, 6.5, 36), i % 2 ? "iron" : "slate", 0.35);
  });
  // An open round of columns with its bays standing out at the corners, then the ogee cap.
  shape.lathe([[3.6, 41], [3.6, 52]], 12, "limestone", x, y);
  for (let i = 0; i < 4; i++) {
    const a = (45 + 90 * i) * Math.PI / 180;
    shape.box(2, 2, 41, 52, "limestone", x + 4.4 * Math.cos(a), y + 4.4 * Math.sin(a));
    for (const d of [-0.32, -0.12, 0.12, 0.32]) shape.prism(ringOutline(0.5, 6, x + 5.7 * Math.cos(a + d), y + 5.7 * Math.sin(a + d)), 41, 50.6, "marble", { roof: null });
    const b = a + Math.PI / 4, open = wall(shape, [x + 3.7 * Math.cos(b - 0.3), y + 3.7 * Math.sin(b - 0.3)], [x + 3.7 * Math.cos(b + 0.3), y + 3.7 * Math.sin(b + 0.3)]);
    open.panel(round(open.length / 2, 1.8, 42.4, 48), "iron", 0.1);
    turret(shape, x + 5.3 * Math.cos(a), y + 5.3 * Math.sin(a), 0.6, 52, 54, 57, "marble", "marble");
  }
  shape.prism(ringOutline(6.4, 16, x, y), 50.6, 52, "marble", { floor: true });
  shape.lathe([[4.4, 52], [4.2, 55.5], [4.7, 55.6], [4.7, 56.2], [3.7, 56.3], [3.4, 57.8], [2.4, 59.2], [1.7, 60.4], [1.5, 62], [0.9, 62.6]], 12, "slate", x, y);
  shape.lathe([[0.5, 62.6], [1.1, 63.4], [0.9, 64.4], [0, 65.4]], 8, "gold", x, y);
  for (let i = 0; i < 8; i++) { const a = Math.PI / 4 * i, f = wall(shape, [x + 4.35 * Math.cos(a - 0.18), y + 4.35 * Math.sin(a - 0.18)], [x + 4.35 * Math.cos(a + 0.18), y + 4.35 * Math.sin(a + 0.18)]); f.panel(round(f.length / 2, 0.9, 52.6, 54.2, 4), "iron", 0.1); }
}

const stPauls: Landmark = {
  // +y is the west front, x the north side; the origin lies under the dome.
  name: "St Paul's Cathedral", at: [-1014.2, -1.2], heading: 263.5, height: 111,
  clears: inCity([-1014.2, -1.2], 263.5, [[-46, -72], [46, -72], [46, 20], [30, 30], [30, 90], [-30, 90], [-30, 30], [-46, 20]]),
  build(shape) {
    // Nave (west) and choir (east): a tall middle, lower aisles behind the screen walls.
    for (const [from, to] of [[24.5, 54.6], [-62.5, -24.5]]) {
      const y = (from + to) / 2, deep = to - from;
      shape.box(17, deep, 0, 31, "limestone", 0, y, { roof: null });
      for (const side of both) {
        shape.box(9.4, deep, 0, 22, "limestone", side * 13.2, y, { roof: "slate" }).box(1.2, deep, 0, 31, "limestone", side * 18.4, y);
        const clear = side > 0 ? wall(shape, [8.5, from], [8.5, to]) : wall(shape, [-8.5, to], [-8.5, from]), count = Math.round(deep / 7.5);
        for (let i = 0; i < count; i++) clear.panel(round((i + 0.5) * deep / count, 3, 24, 26.4), "iron");
      }
    }
    shape.box(17, 17, 0, 31, "limestone", 0, 62.8, { roof: null }).box(28.4, 17, 0, 22, "limestone", 0, 62.8, { roof: "slate" });
    shape.gable(18, 84.9 - 24, 31, 35.4, "slate", "y", 0, (84.9 + 24) / 2 - 0.4, "limestone").gable(18, 38.6, 31, 35, "slate", "y", 0, -43.4, "limestone");
    // The apse, between the ends of the screen walls.
    for (const side of both) shape.box(11, 1.2, 0, 31, "limestone", side * 13.5, -61.9);
    shape.prism(ringOutline(7.4, 16, 0, -62.5), 0, 31, "limestone").lathe([[8, 31], [8, 31.6], [6.4, 32.4], [0, 35]], 16, "slate", 0, -62.5);
    for (const z of [14.6, 29.4]) shape.prism(ringOutline(8.3, 16, 0, -62.5), z, z + 1.2, "marble", { floor: true });
    for (const a of [-140, -90, -40]) { const t = a * Math.PI / 180, r = 7.4, f = wall(shape, [r * Math.cos(t - 0.19), -62.5 + r * Math.sin(t - 0.19)], [r * Math.cos(t + 0.19), -62.5 + r * Math.sin(t + 0.19)]); f.panel(round(f.length / 2, 2.4, 4.9, 9.6), "iron", 0.25); f.panel(round(f.length / 2, 2.4, 18.6, 24), "iron", 0.25); }
    // The crossing, the transepts with their round porches, and the chapels behind the west towers.
    shape.box(50, 50, 0, 31, "limestone", 0, 0, { roof: "slate" });
    for (const side of both) {
      const x = side * 31.2;
      shape.box(12.6, 36.4, 0, 22, "limestone", x, 0, { roof: "slate" }).box(12.6, 16.6, 22, 31, "limestone", x, 0, { roof: null }).gable(26, 16.8, 31, 35.6, "slate", "x", side * 24.6, 0, "limestone");
      shape.box(1.4, 36.4, 22, 31, "limestone", side * 36.8, 0);
      for (const y of [-17.6, 17.6]) shape.box(12.4, 1.2, 22, 31, "limestone", x, y);
      wrenWall(shape, side > 0 ? [37.5, -18.2] : [-37.5, 18.2], side > 0 ? [37.5, -8.2] : [-37.5, 8.2], 1);
      wrenWall(shape, side > 0 ? [37.5, 8.2] : [-37.5, -8.2], side > 0 ? [37.5, 18.2] : [-37.5, -18.2], 1);
      const end = side > 0 ? wall(shape, [37.5, -8.2], [37.5, 8.2]) : wall(shape, [-37.5, 8.2], [-37.5, -8.2]);
      for (const z of [28.6, 29.8]) end.block(0, end.length, z, z + 1.2, z < 29 ? 0.7 : 1.2, "marble");
      end.panel(round(8.2, 4, 19, 24.6), "iron", 0.25);
      for (const u of [1, 2.8, 13.6, 15.4]) end.block(u - 0.5, u + 0.5, 16.2, 28.6, 0.45, "marble");
      end.panel([[-0.8, 31], [17.2, 31], [8.2, 35.6]], "limestone", 1.2);
      end.panel([[1.6, 31.7], [14.8, 31.7], [8.2, 34.9]], "granite", 1.4);
      shape.face(side > 0 ? [[38.7, -9, 31], [38.7, 0, 35.6], [37.4, 0, 35.6], [37.4, -9, 31]] : [[-38.7, 9, 31], [-38.7, 0, 35.6], [-37.4, 0, 35.6], [-37.4, 9, 31]], "slate");
      shape.face(side > 0 ? [[38.7, 0, 35.6], [38.7, 9, 31], [37.4, 9, 31], [37.4, 0, 35.6]] : [[-38.7, 0, 35.6], [-38.7, -9, 31], [-37.4, -9, 31], [-37.4, 0, 35.6]], "slate");
      const px = side * 36.8;
      shape.lathe([[9, 0], [9, 0.9], [8.3, 0.9], [8.3, 1.7], [7.6, 1.7], [7.6, 2.5]], 20, "granite", px);
      shape.lathe([[4.4, 2.5], [4.4, 15]], 16, "limestone", px).lathe([[7, 14.6], [7, 15.8], [7.6, 15.9], [7.6, 16.8], [6.4, 17.2], [5.4, 19.4], [3.4, 21.4], [0, 22.6]], 20, "limestone", px).face(ringOutline(7, 20, px).map(([a, b]): Point3 => [a, b, 14.6]).reverse(), "limestone");
      for (let i = 0; i < 6; i++) { const a = (side > 0 ? 0 : Math.PI) + (i - 2.5) * 0.52; shape.prism(ringOutline(0.62, 8, px + 6.3 * Math.cos(a), 6.3 * Math.sin(a)), 2.5, 14.6, "marble", { roof: null, top: 0.86 }); }
      // Chapel block.
      shape.box(12.8, 17, 0, 31, "limestone", side * 20.4, 62.6, { roof: null }).gable(12.8, 17, 31, 32.6, "slate", "y", side * 20.4, 62.6);
      shape.box(13.6, 13.6, 0, 31, "limestone", side * 20.6, 77.8);
      wrenTower(shape, side * 20.6, 77.8);
      const x0 = side * 27.4;
      const run = (from: number, to: number, at: number, bays: number) => wrenWall(shape, side > 0 ? [at, from] : [-at, to], side > 0 ? [at, to] : [-at, from], bays);
      run(71, 84.6, Math.abs(x0), 1); run(54.1, 71, 26.8, 2); run(25, 54.1, 19, 4); run(-62.5, -25, 19, 5); run(18.2, 25, 25, 1); run(-25, -18.2, 25, 1);
      // Short returns, west and east.
      const back = (y: number, from: number, to: number, west: boolean, bays: number) => { const [a, b] = side > 0 ? [from, to] : [-to, -from]; wrenWall(shape, west ? [b, y] : [a, y], west ? [a, y] : [b, y], bays); };
      back(84.6, 17.6, 27.4, true, 1); back(18.2, 25, 37.5, true, 2); back(-18.2, 25, 37.5, false, 2); back(54.1, 19, 26.8, false, 1); back(-62.5, 8, 19, false, 1); back(25, 19, 25, true, 1); back(-25, 19, 25, false, 1);
    }
    // The west front: steps, six pairs of columns, four pairs above them, and the pediment.
    for (let i = 0; i < 5; i++) shape.box(38 - i, 12 - 1.3 * i, i * 0.5, (i + 1) * 0.5, "granite", 0, 77.7 + (12 - 1.3 * i) / 2);
    shape.box(28, 7.6, 0, 31, "limestone", 0, 74.2);
    const porch = wall(shape, [14, 78], [-14, 78]);
    for (const u of [4.6, 14, 23.4]) porch.panel(round(u, u === 14 ? 4 : 2.6, 2.6, u === 14 ? 9.4 : 7), "iron", 0.25);
    for (const u of [5, 14, 23]) porch.panel(round(u, 3, 20.4, 26), "iron", 0.25);
    for (let i = 0; i < 6; i++) for (const d of [-0.85, 0.85]) shape.prism(ringOutline(0.68, 10, (i - 2.5) * 5.9 + d, 85.4), 2.5, 14.8, "marble", { roof: null, top: 0.86 });
    shape.box(34.6, 8.6, 14.8, 17, "limestone", 0, 82.2, { floor: true }).box(35.4, 9.4, 17, 18.2, "marble", 0, 82.2, { floor: true });
    for (let i = 0; i < 4; i++) for (const d of [-0.8, 0.8]) shape.prism(ringOutline(0.6, 10, (i - 1.5) * 6 + d, 85.2), 18.2, 28.6, "marble", { roof: null, top: 0.86 });
    shape.box(21.4, 8.4, 28.6, 30.2, "limestone", 0, 82, { floor: true }).box(22.4, 9.2, 30.2, 31, "marble", 0, 82, { floor: true });
    shape.gable(22.4, 6, 31, 36.4, "slate", "y", 0, 83.7, "limestone");
    wall(shape, [11.2, 86.7], [-11.2, 86.7]).panel([[2.6, 31.7], [19.8, 31.7], [11.2, 35.6]], "granite");
    for (const [x, z] of [[-10.6, 31], [0, 36.2], [10.6, 31]]) pinnacle(shape, x, 86, 0.9, z, z + 1.6, z + 3.6, "marble");
    // The dome: base, a round of 32 columns, the attic, lead over timber, and the stone lantern.
    shape.lathe([[20.6, 31], [20.6, 39.8], [21.3, 40], [21.3, 41]], 32, "limestone").lathe([[16.8, 41], [16.8, 65], [17.6, 65.2], [17.6, 66.2], [16.4, 66.3]], 32, "limestone");
    for (let i = 0; i < 32; i++) {
      const a = 2 * Math.PI * (i + 0.5) / 32;
      shape.prism(ringOutline(0.66, 8, 20 * Math.cos(a), 20 * Math.sin(a)), 41, 51.4, "marble", { roof: null, top: 0.88 });
      const b = 2 * Math.PI * i / 32, half = 0.075, spot = (r: number, t: number): Spot => [r * Math.cos(t), r * Math.sin(t)], bay = wall(shape, spot(16.8, b + Math.PI / 32 - half), spot(16.8, b + Math.PI / 32 + half));
      if (i % 4 === 0) shape.prism([spot(16.6, a - 0.08), spot(20, a - 0.08), spot(20, a + 0.08), spot(16.6, a + 0.08)], 41, 51.4, "limestone", { roof: null });
      else bay.panel(round(bay.length / 2, 1.7, 43, 48), "iron", 0.2);
      bay.panel([[0.35, 58.6], [bay.length - 0.35, 58.6], [bay.length - 0.35, 62], [0.35, 62]], "iron", 0.2);
    }
    const ledge = ringOutline(21.2, 32).map(([a, b]): Point3 => [a, b, 51.4]);
    shape.lathe([[21.2, 51.4], [21.2, 53], [21.8, 53.2], [21.8, 54], [21, 54.1], [21, 55.8], [20.5, 55.8], [20.5, 54.2], [16.8, 54.2]], 32, "limestone").face([...ledge].reverse(), "limestone");
    const curve = steps(10).map((i): readonly [number, number] => { const a = i / 9 * 1.31; return [16.3 * Math.cos(a), 66.3 + 19.2 * Math.sin(a) / Math.sin(1.31)]; });
    shape.lathe(curve, 32, "slate");
    for (let i = 0; i < 32; i++) {
      const a = 2 * Math.PI * i / 32, wide = 0.035, at = ([r, z]: readonly [number, number], t: number, out: number): Point3 => [(r + out) * Math.cos(t), (r + out) * Math.sin(t), z + out * 0.3];
      for (let k = 0; k + 1 < curve.length; k++) {
        const [p, q] = [curve[k], curve[k + 1]];
        shape.face([at(p, a + wide, 0), at(q, a + wide, 0), at(q, a + wide, 0.35), at(p, a + wide, 0.35)], "steel").face([at(p, a - wide, 0.35), at(q, a - wide, 0.35), at(q, a - wide, 0), at(p, a - wide, 0)], "steel");
        shape.face([at(p, a - wide, 0.35), at(p, a + wide, 0.35), at(q, a + wide, 0.35), at(q, a - wide, 0.35)], "steel");
      }
    }
    shape.lathe([[4.2, 85.3], [5, 85.6], [5, 86.8], [4.6, 86.8], [4.6, 86]], 16, "gold").lathe([[2.5, 85.4], [2.5, 97]], 8, "limestone", 0, 0, 22.5);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 2 * i, x = Math.cos(a), y = Math.sin(a);
      for (const d of [-0.9, 0.9]) shape.prism(ringOutline(0.42, 8, 3.2 * x - d * y, 3.2 * y + d * x), 86.4, 94.6, "marble", { roof: null });
      const f = wall(shape, [2.35 * x + 0.7 * y, 2.35 * y - 0.7 * x], [2.35 * x - 0.7 * y, 2.35 * y + 0.7 * x]);
      f.panel(round(0.7, 1.1, 87.4, 92.6), "iron", 0.2);
    }
    shape.box(7.6, 4.2, 94.6, 96, "marble", 0, 0, { floor: true }).box(4.2, 7.6, 94.6, 96, "marble", 0, 0, { floor: true });
    shape.lathe([[2.4, 97], [2.7, 97.1], [2.7, 97.8], [1.9, 98], [1.9, 101], [2.3, 101.1], [2.1, 102.2], [1.3, 103.6], [0.5, 104.4], [0.5, 105]], 12, "slate").lathe([[0.3, 104.9], [1, 105.5], [1, 106.3], [0.3, 107]], 10, "gold");
    shape.beam([0, 0, 106.9], [0, 0, 111], 0.5, "gold").box(2.6, 0.5, 109.1, 109.6, "gold", 0, 0, { floor: true });
  },
};

/* ------------------------------------------------------------- 30 St Mary Axe */

/** Round, widest a third of the way up, wound about by six dark bands of glass that climb 5 degrees a storey. */
const gherkin: Landmark = {
  name: "30 St Mary Axe", at: [233.8, 75.2], heading: 0, clears: 12, height: 180,
  build(shape) {
    const form = [[0, 24.7], [20, 26.6], [40, 27.8], [62, 28.2], [84, 27.7], [104, 26.2], [122, 23.6], [138, 20.4], [150, 17], [160, 13.2], [168, 9.4], [174, 5.9], [178, 2.9], [180, 0.4]];
    // Smoothed, so that no storey shows a kink.
    const radius = (z: number) => z > 172 ? profile(form, z)[0] : [-6, -3, 0, 3, 6].reduce((sum, d) => sum + profile(form, Math.max(0, z + d))[0], 0) / 5;
    const sides = 36, storeys = 40, low = 4.6, levels = steps(storeys + 1).map((k) => mix(low, 166, k / storeys));
    const at = (i: number, k: number, out = 0): Point3 => { const a = (i + k / 2) * 2 * Math.PI / sides, r = radius(levels[k]) + out; return [r * Math.cos(a), r * Math.sin(a), levels[k]]; };
    shape.look = facadeLook("bands");
    for (let k = 0; k < storeys; k++) for (let i = 0; i < sides; i++) {
      const band = i % 6 < 2, surface: Surface = band ? "slate" : k > 33 ? "glaze" : "paleGlass";
      shape.face([at(i, k), at(i + 1, k), at(i, k + 1)], surface).face([at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)], i % 6 === 1 ? "slate" : surface);
    }
    // The steel lattice behind the glass shows as white diamonds.
    for (let i = 0; i < sides; i += 2) for (let k = 0; k < storeys; k += 2) {
      shape.beam(at(i, k, 0.12), at(i, k + 2, 0.12), 0.42, "white").beam(at(i, k, 0.12), at(i - 2, k + 2, 0.12), 0.42, "white");
    }
    for (const k of [0, 34, storeys]) { const z = levels[k], r = radius(z); shape.lathe([[r - 0.3, z - 0.4], [r + 0.35, z - 0.3], [r + 0.35, z + 0.3], [r - 0.3, z + 0.4]], sides, "white"); }
    // The cap, one clear lens at the very top.
    shape.lathe([166, 169, 172, 174.5, 176.5, 178, 179.2, 180].map((z) => [radius(z), z] as const), sides, "glaze");
    for (let i = 0; i < 12; i++) shape.cable([166, 170, 174, 177].map((z): Point3 => { const a = i * Math.PI / 6; return [radius(z) * Math.cos(a), radius(z) * Math.sin(a), z]; }), 0.35, "white");
    // The arcade round the foot: the lattice comes down on slanting legs before a set-back lobby.
    shape.lathe([[21.5, 0], [21.5, low]], sides, "iron").face(ringOutline(radius(low), sides).map(([a, b]): Point3 => [a, b, low]).reverse(), "white");
    for (let i = 0; i < 18; i++) for (const d of [-1, 1]) { const a = i * Math.PI / 9, b = a + d * Math.PI / 18; shape.beam([24.8 * Math.cos(b), 24.8 * Math.sin(b), 0.4], [24.9 * Math.cos(a), 24.9 * Math.sin(a), low], 0.8, "white"); }
  },
};

/* ----------------------------------------------------------------- London Eye */

const londonEye: Landmark = {
  // x lies in the plane of the wheel, +y points out over the river; the legs stand on the bank.
  name: "London Eye", at: [-2497.4, -1163.7], heading: 277.3, height: 136,
  clears: inCity([-2497.4, -1163.7], 277.3, [[-75, -16], [75, -16], [75, 14], [-75, 14]]),
  build(shape) {
    const hub = 69.4, parts = 64;
    const at = (i: number, r: number, y: number): Point3 => { const a = 2 * Math.PI * i / parts; return [r * Math.cos(a), y, hub + r * Math.sin(a)]; };
    // The rim: two outer chords and an inner one, laced together.
    for (let i = 0; i < parts; i++) {
      for (const y of both) shape.beam(at(i, 61, y * 3.1), at(i + 1, 61, y * 3.1), 0.75, "white").beam(at(i, 56.6, 0), at(i + (i % 2 ? 1 : -1), 61, y * 3.1), 0.36, "white").beam(at(i, 56.6, 0), at(i, 61, y * 3.1), 0.36, "white");
      shape.beam(at(i, 56.6, 0), at(i + 1, 56.6, 0), 0.85, "white").beam(at(i, 61, -3.1), at(i, 61, 3.1), 0.36, "white");
      // Spokes, from either end of the hub by turns.
      shape.beam(at(i, 2.2, i % 2 ? 4.6 : -4.6), at(i, 56.4, 0), 0.3, "white");
    }
    // Capsules: glass eggs in two hoops, outside the rim.
    for (let i = 0; i < 32; i++) {
      const middle = at(i * 2 + 1, 64.6, 0), long = 4, wide = 2, rings = [[-1, 0.12], [-0.82, 0.62], [-0.4, 0.96], [0.4, 0.96], [0.82, 0.62], [1, 0.12]];
      const ring = ([t, r]: number[]) => steps(8).map((k): Point3 => { const a = Math.PI / 4 * (k + 0.5); return [middle[0] + wide * r * Math.cos(a), middle[1] + long * t, middle[2] + wide * r * Math.sin(a)]; });
      for (let k = 0; k + 1 < rings.length; k++) { const [p, q] = [ring(rings[k]), ring(rings[k + 1])]; p.forEach((_, j) => { const n = (j + 1) % 8; shape.face([p[n], p[j], q[j], q[n]], "glaze"); }); }
      shape.face(ring(rings[0]), "white").face(ring(rings[5]).reverse(), "white");
      for (const y of [-1.9, 1.9]) {
        const hoop = steps(9).map((k): Point3 => { const a = Math.PI / 4 * k; return [middle[0] + 2.1 * Math.cos(a), y, middle[2] + 2.1 * Math.sin(a)]; });
        shape.cable(hoop, 0.35, "white").beam(at(i * 2 + 1, 61, y), at(i * 2 + 1, 62.8, y), 0.5, "white");
      }
    }
    // Hub and spindle, held out over the water by two leaning legs and stayed from behind.
    const tube = (rings: readonly (readonly [number, number])[], surface: Surface) => {
      const ring = ([y, r]: readonly [number, number]) => steps(14).map((k): Point3 => { const a = 2 * Math.PI * k / 14; return [r * Math.cos(a), y, hub + r * Math.sin(a)]; });
      for (let k = 0; k + 1 < rings.length; k++) { const [p, q] = [ring(rings[k]), ring(rings[k + 1])]; p.forEach((_, j) => { const n = (j + 1) % 14; shape.face([p[n], p[j], q[j], q[n]], surface); }); }
      shape.face(ring(rings[0]), surface).face(ring(rings.at(-1)!).reverse(), surface);
    };
    tube([[-17, 1.1], [-5.4, 1.5], [-5.2, 2.9], [-4.2, 2.9], [-4, 1.9], [4, 1.9], [4.2, 2.9], [5.2, 2.9], [5.4, 1.4], [6.8, 1.1]], "white");
    for (const side of both) {
      const foot: Point3 = [side * 10.5, -41, 0.8], head: Point3 = [side * 0.9, -11, 68.6], waist = lerp(foot, head, 0.45);
      shape.beam(foot, waist, 1.3, "white", 2.7).beam(waist, head, 2.7, "white", 1.4).box(4, 5, 0, 1.2, "granite", foot[0], foot[1]);
      for (const d of [0.5, 1.6]) shape.beam([side * d * 0.5, -14, hub], [side * d, -74.6, 1.6], 0.4, "steel");
    }
    shape.beam([-5.6, -25.6, 34.5], [5.6, -25.6, 34.5], 0.9, "white");
    // The landing stage, with a guide tower at each end of it.
    shape.box(50, 6, 0, 1.2, "steel", 4, -9.4).box(43, 5, 1.2, 2.2, "granite", 0, -7.8).box(3, 8, 0, 1.4, "steel", 2, -16);
    for (const side of both) shape.box(6.4, 12, 0, 4.4, "steel", side * 25, -0.9).box(5, 2.2, 4.4, 8, "white", side * 25, -5.4);
    for (let i = 0; i <= 10; i++) shape.box(0.3, 0.3, 2.2, 3.4, "white", mix(-21, 21, i / 10), -10);
    shape.box(42.4, 0.3, 3.4, 3.7, "white", 0, -10, { floor: true });
  },
};

/* ------------------------------------------------------- Palace of Westminster */

const elizabethTower: Landmark = {
  name: "Elizabeth Tower (Big Ben)", at: [-2837.5, -1457.4], heading: 5.5, clears: 12, height: 96,
  build(shape) {
    const R = 5.7;
    shape.box(14.4, 14.4, 0, 2.6, "granite").box(2 * R, 2 * R, 2.6, 48, "limestone", 0, 0, { roof: null });
    const sides = (half: number, draw: (face: ReturnType<typeof wall>) => void) => { const c = boxOutline(2 * half, 2 * half); c.forEach((p, i) => draw(wall(shape, p, c[(i + 1) % 4]))); };
    for (const [x, y] of boxOutline(2 * R, 2 * R)) {
      shape.prism(ringOutline(1.25, 8, x, y, 22.5), 0, 49, "limestone", { roof: null });
      pinnacle(shape, x * 1.13, y * 1.13, 1.3, 60.4, 63.4, 67.6, "limestone");
      shape.beam([x * 1.13, y * 1.13, 67.2], [x * 1.13, y * 1.13, 68.8], 0.35, "gold");
    }
    sides(R, (face) => {
      // Panelled from top to bottom, with slits for the stair.
      for (let i = 1; i < 7; i++) face.block(i * 2 * R / 7 - 0.17, i * 2 * R / 7 + 0.17, 2.6, 47, 0.4, "limestone");
      for (let k = 0; k < 9; k++) {
        const z = 5 + k * 4.7;
        for (const i of [1, 3, 5]) face.panel(pointed((i + 0.5) * 2 * R / 7, 0.75, z, z + 2.9), "iron");
        for (const i of [2, 4]) face.panel(pointed((i + 0.5) * 2 * R / 7, 0.6, z + 0.4, z + 2.5), "granite");
        if (k % 2) face.block(0.6, 2 * R - 0.6, z - 1.1, z - 0.6, 0.55, "marble");
      }
    });
    // The clock stage.
    shape.box(12.6, 12.6, 47, 48.6, "limestone", 0, 0, { top: 1.1, roof: null, floor: true }).box(13.9, 13.9, 48.6, 60.2, "limestone").box(14.8, 14.8, 59.6, 60.6, "marble", 0, 0, { floor: true }).box(14.5, 14.5, 48.4, 49.2, "marble", 0, 0, { floor: true });
    sides(6.95, (face) => {
      const u = 6.95, z = 54.6, disc = (r: number) => ringOutline(r, 28, u, z);
      for (const d of [0.7, 2 * u - 0.7]) face.block(d - 0.6, d + 0.6, 49.2, 59.6, 0.5, "limestone");
      face.block(u - 4.7, u + 4.7, 49.7, 59.4, 0.25, "marble");
      face.panel([[u - 4.4, 50.1], [u + 4.4, 50.1], [u + 4.4, 59.1], [u - 4.4, 59.1]], "gold", 0.45);
      face.panel(disc(4.1), "iron", 0.65); face.panel(disc(3.55), "lamp", 0.85);
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, c = Math.cos(a), s = Math.sin(a), w = 0.17; face.panel([[u + 2.6 * c + w * s, z + 2.6 * s - w * c], [u + 3.3 * c + w * s, z + 3.3 * s - w * c], [u + 3.3 * c - w * s, z + 3.3 * s + w * c], [u + 2.6 * c - w * s, z + 2.6 * s + w * c]], "iron", 1.02); }
      // Ten past ten.
      for (const [turn, long, wide] of [[145, 2, 0.26], [30, 3.1, 0.17]]) { const a = turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); face.panel([[u - 0.6 * c + wide * s, z - 0.6 * s - wide * c], [u + long * c + wide * 0.5 * s, z + long * s - wide * 0.5 * c], [u + long * c - wide * 0.5 * s, z + long * s + wide * 0.5 * c], [u - 0.6 * c - wide * s, z - 0.6 * s + wide * c]], "iron", 1.18); }
    });
    // The belfry, open on all sides, under the iron roof with the lantern in its waist.
    shape.box(10.4, 10.4, 60.6, 66.6, "iron");
    sides(5.9, (face) => { for (let i = 0; i <= 7; i++) face.block(i * 11.8 / 7 - 0.28, i * 11.8 / 7 + 0.28, 60.6, 66, 0.4, "limestone", true); });
    shape.box(12.8, 12.8, 65.6, 67, "limestone", 0, 0, { floor: true }).box(13.4, 13.4, 67, 67.5, "gold", 0, 0, { floor: true });
    shape.box(12.6, 12.6, 67.5, 75.4, "slate", 0, 0, { top: 0.52 }).box(7.4, 7.4, 75.4, 76, "gold", 0, 0, { floor: true });
    for (let turn = 0; turn < 4; turn++) for (const [z, half, count] of [[68.6, 5.75, 3], [71.6, 4.65, 2]]) for (let i = 0; i < count; i++) {
      const u = (i - (count - 1) / 2) * 2.9, a = turn * Math.PI / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)), x = u * c - half * s, y = u * s + half * c;
      shape.box(1.1, 1.1, z, z + 1.2, "gold", x, y, { roof: null }).box(1.3, 1.3, z + 1.2, z + 2.4, "slate", x, y, { top: 0.05, floor: true });
    }
    shape.box(4.6, 4.6, 76, 80.4, "lamp");
    sides(2.7, (face) => { for (let i = 0; i <= 4; i++) face.block(i * 1.35 - 0.2, i * 1.35 + 0.2, 76, 80.4, 0.4, "iron", true); });
    shape.box(6.8, 6.8, 80.2, 80.9, "gold", 0, 0, { floor: true }).box(6.2, 6.2, 80.9, 92.4, "slate", 0, 0, { top: 0.07 });
    for (const [x, y] of boxOutline(6.4, 6.4)) shape.beam([x, y, 80.9], [x, y, 83.6], 0.5, "gold", 0.1);
    shape.beam([0, 0, 92.2], [0, 0, 96], 0.45, "gold", 0.15).lathe([[0.1, 92.6], [0.7, 93.2], [0.1, 93.8]], 8, "gold").box(1.7, 0.35, 94.6, 95, "gold", 0, 0, { floor: true });
  },
};

/** A Perpendicular Gothic front between p and q: buttresses with pinnacles, tall windows in rows, a pierced parapet. */
function gothicWall(shape: Shape, p: Spot, q: Spot, top: number, storeys: readonly (readonly [number, number])[], spacing = 5.6, pinnacles = true) {
  // Lower walls have lower storeys: the heads stay under the parapet.
  const squeeze = Math.min(1, (top - 2.6) / storeys.at(-1)![1]), rows = storeys.map(([low, high]) => [low * squeeze, high * squeeze] as const);
  const face = wall(shape, p, q), bays = Math.max(1, Math.round(face.length / spacing)), bay = face.length / bays;
  for (const [low] of rows) face.block(0, face.length, low - 1.1, low - 0.7, 0.35, "marble");
  face.block(0, face.length, top - 0.9, top + 0.7, 0.4, "limestone", true);
  const dx = (q[0] - p[0]) / face.length, dy = (q[1] - p[1]) / face.length;
  for (let i = 0; i <= bays; i++) {
    const u = Math.min(face.length - 0.5, Math.max(0.5, i * bay));
    face.block(u - 0.5, u + 0.5, 0, top + 0.7, 0.9, "limestone");
    if (pinnacles) pinnacle(shape, p[0] + u * dx + 0.45 * dy, p[1] + u * dy - 0.45 * dx, 0.85, top + 0.7, top + 2, top + 4.6, "limestone");
  }
  for (let i = 0; i < bays; i++) for (const [low, high] of rows) for (const d of [-1, 1]) face.panel(pointed((i + 0.5) * bay + d * bay * 0.19, bay * 0.3, low, high), "iron");
}

const palace: Landmark = {
  // +y is the river front, x runs south along it. The map's data end here, so the plan is drawn from the building's known measures.
  name: "Palace of Westminster", at: [-2842.2, -1597.7], heading: 96, height: 98.5,
  clears: inCity([-2842.2, -1597.7], 96, [[-131, -60], [131, -60], [131, 54], [-131, 54]]),
  build(shape) {
    const rows = [[2.2, 5], [8, 12.4], [15, 18.6]] as const;
    /** A wing: walls, parapet and a steep roof along its longer side. */
    const wing = (x0: number, x1: number, y0: number, y1: number, top: number, ridge: number) => {
      const wide = x1 - x0, deep = y1 - y0, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
      shape.box(wide, deep, 0, top, "limestone", x, y, { roof: "slate" });
      const a = boxOutline(wide - 1.6, deep - 1.6, x, y), run = wide > deep, b = boxOutline(run ? wide - deep * 0.7 : 0.4, run ? 0.4 : deep - wide * 0.7, x, y);
      shape.loft(a.map(([u, v]): Point3 => [u, v, top]), b.map(([u, v]): Point3 => [u, v, ridge]), "slate").face(b.map(([u, v]): Point3 => [u, v, ridge]), "slate");
    };
    // The terrace and the river front between its two end pavilions.
    shape.box(222, 9.6, 0, 1.4, "granite", 0, 46.6);
    shape.box(222, 0.5, 1.4, 2.4, "limestone", 0, 51.1);
    wing(-111, 111, 19, 41.8, 21, 28);
    gothicWall(shape, [111, 41.8], [36, 41.8], 21, rows); gothicWall(shape, [-36, 41.8], [-111, 41.8], 21, rows);
    // The middle, a storey higher between two pairs of turreted towers.
    wing(-36, 36, 20, 42.6, 24.5, 32);
    gothicWall(shape, [28, 42.6], [-28, 42.6], 24.5, [...rows, [20.4, 22.4]]);
    for (const side of both) {
      shape.box(9, 9, 0, 34, "limestone", side * 32, 39.4, { roof: null });
      const c = boxOutline(9, 9, side * 32, 39.4);
      c.forEach((p, i) => { const f = wall(shape, p, c[(i + 1) % 4]); for (const [low, high] of [...rows, [21.6, 24.6], [27.6, 31]]) for (const u of [3, 6]) f.panel(pointed(u, 1.7, low, high), "iron"); f.block(0, 9, 33, 34.6, 0.4, "limestone", true); });
      for (const [x, y] of c) turret(shape, x, y, 1.15, 0, 36.4, 42, "limestone", "limestone");
      shape.box(8, 8, 34, 42, "slate", side * 32, 39.4, { top: 0.3 });
      // The end pavilions step forward to the water: the Speaker's house, and the Lord Chancellor's.
      const x0 = side > 0 ? 111 : -131, x1 = side > 0 ? 131 : -111;
      wing(x0, x1, 19, 51, 23.5, 32);
      gothicWall(shape, [x1, 51], [x0, 51], 23.5, rows, 5); gothicWall(shape, [x1, 19], [x1, 51], 23.5, rows, 5.4); gothicWall(shape, [x0, 51], [x0, 19], 23.5, rows, 5.4);
      gothicWall(shape, [x0, 19], [x1, 19], 23.5, rows, 5);
      for (const [x, y] of [[x0, 51], [x1, 51], [x0, 42], [x1, 42]]) turret(shape, x, y, 1.6, 0, 29, 36.5, "limestone", "limestone");
    }
    // The spine: Commons, central lobby, Lords and Royal Gallery in one line, with courts to either side.
    wing(-128, 122, -6, 8, 19, 26);
    gothicWall(shape, [122, 8], [-128, 8], 19, rows, 7, false); gothicWall(shape, [-128, -6], [122, -6], 19, rows, 7);
    for (const x of [-52, 56]) { wing(x - 15, x + 15, -7.4, 9.4, 26, 34); gothicWall(shape, [x - 15, -7.4], [x + 15, -7.4], 26, [[15, 22]], 6); gothicWall(shape, [x + 15, 9.4], [x - 15, 9.4], 26, [[15, 22]], 6); }
    for (const x of [-121, -86, -20, 20, 88, 117]) wing(x - 5, x + 5, 7, 20, 18.5, 25);
    // The ends, towards the bridge and towards the gardens.
    gothicWall(shape, [-128, 19], [-128, -6], 19, rows); gothicWall(shape, [122, -6], [122, 19], 19, rows);
    // The range from the clock tower along New Palace Yard.
    wing(-131, -88, -19, -6, 19, 25); gothicWall(shape, [-131, -19], [-88, -19], 19, rows); gothicWall(shape, [-131, -6], [-131, -19], 19, rows);
    // The Lords' side on Old Palace Yard, up to the great tower.
    wing(14, 96, -26, -6, 18, 25); gothicWall(shape, [14, -26], [96, -26], 18, rows); gothicWall(shape, [14, -6], [14, -26], 18, rows);
    // The octagon over the lobby.
    shape.prism(ringOutline(9.6, 8, 0, 1, 22.5), 0, 36, "limestone").lathe([[8, 36], [6.2, 43]], 8, "slate", 0, 1, 22.5).prism(ringOutline(5.4, 8, 0, 1, 22.5), 42, 57, "limestone", { top: 0.92 });
    shape.lathe([[5.4, 57], [5.4, 57.8], [3.6, 62], [1.5, 77], [0.2, 91]], 8, "limestone", 0, 1, 22.5);
    for (let i = 0; i < 8; i++) {
      const spot = (r: number, k: number): Spot => { const a = (22.5 + 45 * k) * Math.PI / 180; return [r * Math.cos(a), 1 + r * Math.sin(a)]; }, low = wall(shape, spot(9.6, i), spot(9.6, i + 1)), high = wall(shape, spot(5.45, i), spot(5.45, i + 1));
      for (const d of [-1.4, 1.4]) low.panel(pointed(low.length / 2 + d, 2, 25, 31.6), "iron");
      for (const d of [-0.85, 0.85]) high.panel(pointed(high.length / 2 + d, 1.1, 44.6, 53.6), "iron");
      const [x, y] = spot(9.6, i), [u, v] = spot(5.5, i); pinnacle(shape, x, y, 1.3, 30, 39, 44.5, "limestone"); pinnacle(shape, u, v, 0.9, 42, 58.6, 63.4, "limestone");
    }
    // Westminster Hall, 900 years old: buttressed walls under one huge roof, and its towered north front.
    shape.box(73, 21, 0, 13, "limestone", -47.5, -46, { roof: null }).gable(73, 23, 13, 28.4, "slate", "x", -47.5, -46, "limestone");
    for (const side of both) {
      const f = side < 0 ? wall(shape, [-84, -56.5], [-11, -56.5]) : wall(shape, [-11, -35.5], [-84, -35.5]);
      for (let i = 0; i <= 12; i++) f.block(Math.min(72, i * 6.05), Math.min(73, i * 6.05 + 1), 0, 10.6, 1.8, "granite");
      for (let i = 0; i < 12; i++) f.panel(pointed(i * 6.05 + 3.5, 2.2, 6.6, 9.6), "iron");
      shape.box(5.4, 5.4, 0, 25, "limestone", -84.6, -46 + side * 8.6);
      const c = boxOutline(5.4, 5.4, -84.6, -46 + side * 8.6);
      c.forEach((p, i) => { const g = wall(shape, p, c[(i + 1) % 4]); g.panel(pointed(2.7, 1.5, 15.4, 20), "iron"); g.panel(pointed(2.7, 1.5, 5, 9), "iron"); g.block(-0.2, 5.6, 24, 26, 0.3, "limestone", true); });
      for (const [x, y] of c) pinnacle(shape, x, y, 0.8, 25, 27, 29.6, "limestone");
    }
    const north = wall(shape, [-84, -35.5], [-84, -56.5]);
    north.panel(pointed(10.5, 4.6, 0.6, 5, 3), "iron", 0.3); north.panel(pointed(10.5, 7, 10.4, 15.6, 6), "iron", 0.3);
    for (const d of [-1.75, 0, 1.75]) north.block(10.5 + d - 0.15, 10.5 + d + 0.15, 10.4, 19, 0.5, "limestone");
    // St Stephen's porch and hall, from the street to the lobby.
    shape.box(12, 14, 0, 21, "limestone", -4, -46, { roof: "slate" }).box(11, 32, 0, 17, "limestone", -1, -23.4, { roof: null }).gable(11.6, 32, 17, 24, "slate", "y", -1, -23.4, "limestone");
    gothicWall(shape, [-6.5, -8], [-6.5, -39], 17, [[7, 13]], 6); gothicWall(shape, [4.5, -39], [4.5, -26], 17, [[7, 13]], 6);
    const porch = wall(shape, [-10, -53], [2, -53]);
    porch.panel(pointed(6, 4, 0.6, 5, 3), "iron", 0.3); porch.panel(pointed(6, 7, 10, 14.4, 4.4), "iron", 0.3);
    for (const d of [-1.75, 0, 1.75]) porch.block(6 + d - 0.15, 6 + d + 0.15, 10, 17.4, 0.5, "limestone");
    for (const [x, y] of boxOutline(12, 14, -4, -46)) turret(shape, x, y, 1.2, 0, 24, 30, "limestone", "limestone");
    // Victoria Tower: 23 m square, the King's door at its foot, three tall lights above it on every side.
    const vx = 107.6, vy = -43, half = 10.2, corners = boxOutline(2 * half, 2 * half, vx, vy);
    shape.box(2 * half, 2 * half, 0, 84, "limestone", vx, vy, { roof: "slate" });
    wing(96, 122, -33, -6, 18, 24); gothicWall(shape, [118, -33], [122, -33], 18, rows); gothicWall(shape, [122, -33], [122, -6], 18, rows);
    for (const [x, y] of corners) {
      shape.prism(ringOutline(2.5, 8, x, y, 22.5), 0, 86, "limestone", { roof: null });
      for (const z of [17, 28, 52, 76, 86]) shape.prism(ringOutline(2.85, 8, x, y, 22.5), z, z + 0.9, "marble", { floor: true });
      shape.prism(ringOutline(1.9, 8, x, y, 22.5), 86.9, 92, "limestone", { roof: null }).lathe([[2.3, 92], [2.3, 92.6], [1.1, 95], [0.6, 97], [0, 98.5]], 8, "limestone", x, y, 22.5);
      for (let i = 0; i < 8; i++) { const a = Math.PI / 4 * i + Math.PI / 8; pinnacle(shape, x + 2.45 * Math.cos(a), y + 2.45 * Math.sin(a), 0.5, 86.9, 88.6, 91, "limestone"); }
    }
    corners.forEach((p, i) => {
      const f = wall(shape, p, corners[(i + 1) % 4]), m = half;
      for (const z of [17, 28, 52, 76]) f.block(2, 2 * half - 2, z, z + 0.9, 0.6, "marble");
      f.panel(pointed(m, 9, 0.6, 9, 5.4), "granite", 0.2); f.panel(pointed(m, 7, 0.6, 8.6, 4.4), "iron", 0.4);
      for (const d of [-4.6, 0, 4.6]) {
        for (const e of [-0.95, 0.95]) { f.panel(pointed(m + d + e, 1.5, 31, 46.4), "iron"); f.panel(pointed(m + d + e, 1.5, 55, 70.6), "iron"); }
        for (const e of [-3, -1, 1, 3]) f.panel(pointed(m + d + e * 0.55, 0.8, 19.4, 25), "iron");
        f.panel(pointed(m + d, 2.4, 78, 81), "granite");
      }
      for (const d of [-2.3, 2.3]) f.block(m + d - 0.35, m + d + 0.35, 28.9, 84, 0.7, "limestone");
      f.block(0, 2 * half, 83.2, 86.4, 0.4, "limestone", true);
      for (let k = 0; k < 6; k++) f.block(3.2 + k * 2.6, 4.2 + k * 2.6, 86.4, 88, 0.4, "limestone", true);
    });
    shape.box(16, 16, 84, 91, "iron", vx, vy, { top: 0.12 });
  },
};

/* ------------------------------------------------------- 20 Fenchurch Street */

/** Broader with every storey, its sides bowed, its top rolled over into a glazed garden. */
const walkieTalkie: Landmark = {
  name: "20 Fenchurch Street", at: [11.3, -281], heading: 9.7, clears: inCity([11.3, -281], 9.7, [[-31, -41], [31, -41], [31, 33], [-31, 33]]), height: 160,
  build(shape) {
    // Height; half the width at the corners and in the middle of the sides; how far the north and south fronts stand out.
    const form = [[0, 19.4, 22.8, 22.1, 22.4], [19, 20.4, 23.4, 22.6, 22.8], [42, 22.1, 25.2, 24, 23.5], [65, 23.8, 27, 25.5, 25.3], [88, 25, 28.2, 27, 28], [112, 25.6, 28.8, 28.2, 31], [130, 25.4, 28.6, 29.2, 34.2], [142, 24.8, 27.6, 29.8, 35.4]];
    const cuts = 10, floors = [0, 7.6, 19, 30.5, 42, 53.5, 65, 76.5, 88, 100, 112, 121, 130, 142];
    /** The place on the east side a share t of the way from south to north. */
    const flank = (z: number, t: number): Spot => { const [a, b, north, south] = profile(form, z); return [mix(a, b, 1 - (2 * t - 1) ** 2), mix(-south, north, t)]; };
    const row = (z: number, side: number) => steps(cuts + 1).map((i): Point3 => { const [x, y] = flank(z, i / cuts); return [side * x, y, z]; });
    // The rim climbs from the south to the north, where the roof is highest.
    const rim = (t: number) => mix(143, 154.5, Math.sin(Math.min(1, t * 1.15) * Math.PI / 2)), crown = (t: number) => profile([[0, 145], [0.12, 149.4], [0.25, 153.2], [0.4, 156.4], [0.55, 158.6], [0.7, 159.8], [0.85, 160], [1, 158]], t)[0];
    const last = (side: number) => row(142, side).map((p, i): Point3 => [p[0] * 0.985, p[1], rim(i / cuts)]);
    const quad = (a: Point3, b: Point3, c: Point3, d: Point3, surface: Surface) => { shape.face([a, b, c], surface).face([a, c, d], surface); };
    floors.forEach((z, k) => {
      const next = floors[k + 1], [e, w] = [row(z, 1), row(z, -1)], [e1, w1] = next ? [row(next, 1), row(next, -1)] : [last(1), last(-1)];
      shape.look = facadeLook("fins");
      for (let i = 0; i < cuts; i++) { quad(e[i], e[i + 1], e1[i + 1], e1[i], "paleGlass"); quad(w[i + 1], w[i], w1[i], w1[i + 1], "paleGlass"); }
      if (!next) return;
      shape.look = facadeLook("grid");
      shape.face([w[0], e[0], e1[0], w1[0]], k ? "glass" : "glaze").face([e[cuts], w[cuts], w1[cuts], e1[cuts]], k ? "glass" : "glaze");
    });
    // Blades from the foot to the rim on the two bowed sides, and on the fronts.
    const heights = [0.2, ...floors.slice(1), 150];
    for (const side of both) for (let i = 0; i <= cuts; i++) {
      const line = heights.map((z): Point3 => { const [x, y] = flank(Math.min(z, 142), i / cuts), up = z > 142 ? rim(i / cuts) : z; return [side * (x * (z > 142 ? 0.985 : 1) + 0.15), y, up]; });
      shape.cable(line, i % cuts ? 0.45 : 1.1, "white");
    }
    for (let i = 1; i < 12; i++) for (const north of [0, 1]) shape.cable([0.2, ...floors.slice(1)].map((z): Point3 => { const [x, y] = flank(z, north); return [mix(-x, x, i / 12), y + (north ? 0.1 : -0.1), z]; }), 0.4, "steel");
    for (const north of [0, 1]) for (const z of [7.6, 142]) { const [x, y] = flank(z, north); shape.beam([-x, y, z], [x, y, z], 1, "white"); }
    // The roof: a glass shell over the garden, its ribs, and its two glazed ends.
    const [east, west] = [last(1), last(-1)], across = 8;
    const shell = (i: number, j: number, up = 0): Point3 => { const u = j / across, bow = 1 - (2 * u - 1) ** 4, a = west[i], b = east[i]; return [mix(a[0], b[0], u), a[1], a[2] + (crown(i / cuts) - a[2]) * bow + up]; };
    for (let i = 0; i < cuts; i++) for (let j = 0; j < across; j++) quad(shell(i, j), shell(i, j + 1), shell(i + 1, j + 1), shell(i + 1, j), "glaze");
    for (let i = 0; i <= cuts; i++) shape.cable(steps(across + 1).map((j) => shell(i, j, 0.05)), i % cuts ? 0.45 : 1, "white");
    for (let j = 1; j < across; j++) shape.cable(steps(cuts + 1).map((i) => shell(i, j, 0.05)), 0.35, "white");
    const south = row(142, 1)[0], north = row(142, 1)[cuts];
    shape.face([[-south[0], south[1], 142], [south[0], south[1], 142], ...steps(across + 1).map((j) => shell(0, across - j))], "glaze");
    shape.face([[north[0], north[1], 142], [-north[0], north[1], 142], ...steps(across + 1).map((j) => shell(cuts, j))], "glaze");
  },
};

/* ------------------------------------------------------------- Tower of London */

const whiteTower: Landmark = {
  // +y is the north side; the chapel's round end is at the south-east.
  name: "White Tower", at: [529.5, -636.5], heading: 6, clears: 27, height: 38.5,
  build(shape) {
    const wide = 30, deep = 35, corners = boxOutline(wide, deep, -1, 0);
    shape.box(wide + 1.6, deep + 1.6, 0, 3, "granite", -1, 0, { top: 0.98 }).box(wide, deep, 3, 25.4, "limestone", -1, 0, { roof: "steel" });
    const battlements = (p: Spot, q: Spot, low: number, count: number) => {
      const f = wall(shape, p, q), step = f.length / count;
      f.block(0, f.length, low - 1.1, low - 0.6, 0.3, "marble");
      const back = wall(shape, q, p);
      for (let i = 0; i < count; i++) { const u = (i + 0.5) * step; back.block(u - step * 0.29, u + step * 0.29, low, low + 1.5, 0.8, "limestone"); f.panel([[f.length - u - step * 0.29, low], [f.length - u + step * 0.29, low], [f.length - u + step * 0.29, low + 1.5], [f.length - u - step * 0.29, low + 1.5]], "limestone", 0); }
    };
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % 4], f = wall(shape, p, q), bays = i % 2 ? 6 : 5, bay = f.length / bays;
      battlements(p, q, 25.4, i % 2 ? 14 : 12);
      // Shallow buttresses, and Wren's windows with their pale frames in two rows over the narrow old ones.
      for (let k = 1; k < bays; k++) f.block(k * bay - 0.8, k * bay + 0.8, 0, 22.6, 0.55, "limestone");
      for (let k = 0; k < bays; k++) for (const [low, high, w] of [[6, 7.6, 0.8], [11, 14, 1.7], [17.6, 20.6, 1.7]]) {
        if (i === 1 && k === 0) continue;
        f.panel(round((k + 0.5) * bay, w + 0.8, low - 0.4, high), "marble", 0.15); f.panel(round((k + 0.5) * bay, w, low, high), "iron", 0.35);
      }
    });
    // Low lead roofs behind the parapet.
    for (const x of [-7.6, 5.6]) shape.gable(11.6, 30, 25.4, 28.2, "steel", "y", x, 0);
    // The apse of St John's Chapel.
    shape.prism(ringOutline(6, 16, 13.4, -11), 0, 25.4, "limestone", { roof: "steel" });
    for (let k = 0; k < 9; k++) { const a = (-90 + k * 22.5) * Math.PI / 180, b = a + 0.2; if (k < 8) { const f = wall(shape, [13.4 + 6 * Math.cos(a), -11 + 6 * Math.sin(a)], [13.4 + 6 * Math.cos(b), -11 + 6 * Math.sin(b)]); f.block(0, f.length, 25.4, 26.9, 0.05, "limestone", true); } }
    for (const a of [-56.25, -11.25, 33.75]) { const t = a * Math.PI / 180, h = 0.19, f = wall(shape, [13.4 + 6 * Math.cos(t - h), -11 + 6 * Math.sin(t - h)], [13.4 + 6 * Math.cos(t + h), -11 + 6 * Math.sin(t + h)]); for (const [low, high] of [[11, 14], [17.6, 20.6]]) { f.panel(round(f.length / 2, 1.9, low - 0.3, high), "marble", 0.1); f.panel(round(f.length / 2, 1.3, low, high), "iron", 0.3); } }
    // Four corner turrets under lead cupolas with gilded vanes; the north-east one is round.
    const cap = (x: number, y: number, r: number) => { shape.lathe([[r, 31], [r, 32], [r * 0.98, 32.8], [r * 0.72, 34], [r * 0.3, 34.9], [r * 0.1, 35.6]], 12, "slate", x, y); shape.beam([x, y, 35.4], [x, y, 38.5], 0.3, "gold").box(1.6, 0.3, 37.1, 37.7, "gold", x + 0.8, y, { floor: true }); };
    for (const [x, y] of [[-14.6, -16.4], [12.8, -16.2], [-14.6, 15.9]]) {
      const c = boxOutline(5.4, 5.4, x, y);
      shape.box(5.4, 5.4, 0, 31, "limestone", x, y);
      c.forEach((p, i) => { const f = wall(shape, p, c[(i + 1) % 4]); battlements(p, c[(i + 1) % 4], 31, 3); f.panel(round(2.7, 1.1, 27.4, 29), "iron", 0.2); for (const u of [0.5, 4.9]) f.block(u - 0.5, u + 0.5, 0, 25, 0.35, "limestone"); });
      cap(x, y, 2.3);
    }
    shape.prism(ringOutline(3.6, 16, 12.6, 16.6), 0, 31, "limestone").prism(ringOutline(3.85, 16, 12.6, 16.6), 29.9, 30.4, "marble", { floor: true });
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, spot = (r: number, t: number): Spot => [12.6 + r * Math.cos(t), 16.6 + r * Math.sin(t)]; shape.prism([spot(2.8, a), spot(3.6, a), spot(3.6, a + 0.39), spot(2.8, a + 0.39)], 31, 32.5, "limestone"); }
    cap(12.6, 16.6, 2.7);
    // The timber stair to the door on the south side.
    shape.box(3, 5, 0, 5.4, "slate", -8, -20.4);
    for (let k = 0; k < 6; k++) shape.box(1.6, 2.4, 0, 5 - k * 0.8, "slate", -5.7 + k * 1.6, -21.4);
  },
};

/** The Leadenhall Building: a wedge that leans back from the street to keep St Paul's in view, in a steel frame, its lifts in a yellow-ribbed core behind. */
const cheesegrater: Landmark = {
  name: "The Leadenhall Building", at: [97.6, 2.7], heading: 0, clears: [[70, -24], [125, -24], [125, 40], [70, 40]], height: 225,
  build(shape) {
    const W = 22.6, BACK = 14.6, LOW = 28, TOP = 221, MEGA = 27.6;
    const front = (z: number) => -22.4 + 33.6 * z / TOP;
    // The open galleria, seven storeys high, with the lift lobby inside.
    shape.box(2 * W + 4, 40, 0, 0.6, "granite", 0, -3.6).box(20, 12, 0.6, LOW, "glaze", 0, 8.6, { roof: null });
    shape.face([[-W, BACK, LOW], [W, BACK, LOW], [W, front(LOW), LOW], [-W, front(LOW), LOW]], "steel");
    // The wedge, a frame's height at a time, so that its sides keep level rows of windows.
    shape.look = facadeLook("bands", 2);
    for (let z = LOW; z < TOP - 1;) {
      const next = Math.min(TOP, z + MEGA), a = front(z), b = front(next);
      shape.face([[W, a, z], [W, BACK, z], [W, BACK, next], [W, b, next]], "paleGlass").face([[-W, BACK, z], [-W, a, z], [-W, b, next], [-W, BACK, next]], "paleGlass");
      shape.face([[-W, a, z], [W, a, z], [W, b, next], [-W, b, next]], "glaze");
      z = next;
    }
    for (let z = LOW + 3.94; z < TOP - 2; z += 3.94) shape.box(2 * W, 0.5, z - 0.35, z + 0.35, "steel", 0, front(z), { floor: true });
    for (const x of [-15.1, -7.5, 0, 7.5, 15.1]) shape.beam([x, front(LOW) - 0.35, LOW], [x, front(TOP) - 0.35, TOP], 0.5, "steel");
    shape.face([[-W, front(TOP), TOP], [W, front(TOP), TOP], [W, BACK, TOP], [-W, BACK, TOP]], "steel");
    // The frame stands clear of the glass on both sides: columns, a deck every seven storeys, and braces between.
    const levels = [0.6, ...steps(8).map((i) => Math.min(TOP, LOW + i * MEGA))];
    for (const side of both) {
      const x = side * (W + 1.1), column = (z: number): Spot => [front(z) - 0.4, BACK - 0.4];
      shape.beam([x, front(0) - 0.4, 0.6], [x, front(TOP) - 0.4, TOP + 1.2], 1.25, "white").beam([x, BACK - 0.4, 0.6], [x, BACK - 0.4, TOP + 1.2], 1.25, "white");
      for (const y of [-14, -6, 2.4]) { const high = Math.min(TOP, (y + 22.4) * TOP / 33.6); shape.beam([x, y, 0.6], [x, y, high], 1, "white"); }
      levels.forEach((z, i) => {
        if (!i) return;
        const [a, b] = column(z), low = levels[i - 1], [c, d] = column(low);
        shape.beam([x, a, z], [x, b, z], 1.1, "white");
        const bays = Math.max(1, Math.round((b - a) / 12));
        for (let k = 0; k < bays; k++) {
          const p = mix(c, d, k / bays), q = mix(c, d, (k + 1) / bays), r = mix(a, b, k / bays), s = mix(a, b, (k + 1) / bays);
          if ((i + k) % 2) shape.beam([x, p, low], [x, s, z], 0.75, "white"); else shape.beam([x, q, low], [x, r, z], 0.75, "white");
        }
      });
    }
    levels.slice(1).forEach((z) => shape.beam([-W - 1.1, front(z) - 0.5, z], [W + 1.1, front(z) - 0.5, z], 1.1, "white"));
    for (const x of [-W, -7.5, 7.5, W]) shape.beam([x, front(0), 0.6], [x, front(LOW), LOW], 1.2, "white");
    // The north core: a slab of its own with lift shafts in the open.
    shape.look = facadeLook("fins", 1);
    shape.box(2 * W + 2, 7.6, 0, 224, "paleGlass", 0, BACK + 4.2, { roof: "steel" }).box(29.6, 9, 0, 196, "glaze", 0, BACK + 12.6, { roof: "steel" });
    for (const x of [-14.8, -8.9, -3, 3, 8.9, 14.8]) shape.box(0.9, 0.9, 0, 198, "gold", x, BACK + 17.4);
    for (let z = 14; z < 197; z += 14) shape.box(30.4, 0.7, z - 0.4, z + 0.4, "gold", 0, BACK + 17.5, { floor: true });
    for (const side of both) {
      shape.box(1, 1, 0, 197, "steel", side * 19.4, BACK + 16.6);
      for (let z = 28; z < 197; z += 28) shape.box(5, 1, z - 0.5, z + 0.5, "gold", side * 17.1, BACK + 16.6, { floor: true }).box(1, 8.4, z - 0.5, z + 0.5, "gold", side * 19.4, BACK + 12.4, { floor: true });
    }
    shape.box(30, 5, 224, 225, "steel", 0, BACK + 4.2);
  },
};

/** Tate Modern: Bankside power station, a long hall of brick with one chimney, and a beam of glass laid along its roof. The newer tower behind stays as mapped. */
const tateModern: Landmark = {
  name: "Tate Modern", at: [-1087, -684], heading: 4.4, height: 99,
  clears: inCity([-1087, -684], 4.4, [[-60, -22], [60, -22], [60, 36], [-60, 36]]),
  build(shape) {
    const X = 82.4, N = 29.4, S = -25.9, HIGH = 25;
    shape.box(2 * X, N - S, 0, HIGH, "brick", 0, (N + S) / 2, { roof: "granite" });
    // The old switch house, up to the foot of the new tower.
    shape.prism([[-75.6, -27.9], [-31.8, -43.6], [50, -43.8], [50, -25.9], [-75.6, -25.9]], 0, HIGH, "brick", { roof: "granite" });
    // Brick piers with stepped heads; between them windows as tall as the hall.
    const front = wall(shape, [X, N], [-X, N]), back = wall(shape, [-X, S], [X, S]), ends = [wall(shape, [X, S], [X, N]), wall(shape, [-X, N], [-X, S])];
    front.block(0, front.length, 0, 1.6, 0.4, "granite");
    for (const side of both) for (const [middle, count] of [[24.5, 5], [44, 5], [63.5, 5]] as const) {
      const u = X + side * middle;
      front.block(u - 8, u + 8, 2.4, 3.2, 0.5, "granite");
      for (let i = 0; i < count; i++) { const at = u + (i - 2) * 3.1; front.panel([[at - 0.95, 3.2], [at + 0.95, 3.2], [at + 0.95, 21], [at - 0.95, 21]], "iron", 0.12); for (const z of [7.6, 12, 16.4]) front.panel([[at - 0.95, z], [at + 0.95, z], [at + 0.95, z + 0.3], [at - 0.95, z + 0.3]], "steel", 0.2); }
      for (const d of [-9.4, 9.4]) front.block(u + d - 0.8, u + d + 0.8, 0, HIGH + 0.8, 0.7, "brick", true);
    }
    for (const side of both) front.block(X + side * 78 - 3, X + side * 78 + 3, 0, HIGH + 2, 0.8, "brick", true);
    for (const face of [front, back, ...ends]) { face.block(0, face.length, HIGH - 0.2, HIGH + 1, 0.3, "limestone", true); face.block(0, face.length, 22.4, 22.9, 0.25, "limestone"); }
    // The great doors down to the Turbine Hall, in the west end.
    ends[1].panel([[18, 0], [33, 0], [33, 7], [18, 7]], "iron"); ends[1].panel([[21.5, 8.5], [29.5, 8.5], [29.5, 21.4], [21.5, 21.4]], "iron");
    ends[0].panel([[24, 3], [32, 3], [32, 21], [24, 21]], "iron");
    // The beam of glass, two storeys, lit from inside, and the Turbine Hall's long skylight.
    shape.box(156.4, 17.6, HIGH, HIGH + 1, "steel", -4.3, 13.2).box(155.6, 16.8, HIGH + 1, HIGH + 4.4, "glaze", -4.3, 13.2, { roof: null }).box(156.4, 17.6, HIGH + 4.4, HIGH + 5, "white", -4.3, 13.2, { floor: true }).box(155.6, 16.8, HIGH + 5, HIGH + 8.2, "lamp", -4.3, 13.2, { roof: null }).box(156.4, 17.6, HIGH + 8.2, HIGH + 9, "steel", -4.3, 13.2, { floor: true });
    for (let i = 0; i <= 26; i++) for (const y of [4.6, 21.8]) shape.box(0.35, 0.35, HIGH + 1, HIGH + 8.4, "steel", -82 + i * 155.4 / 26, y);
    shape.box(150, 9, HIGH, HIGH + 1.4, "steel", 0, -9, { roof: null }).gable(150, 9, HIGH + 1.4, HIGH + 3.6, "glaze", "x", 0, -9, "steel");
    // The chimney, in front of the wall: tall slots in each side, a paler head with openings.
    const cx = -0.4, cy = 27.8, H = 5.8;
    shape.box(25, 4.4, 0, 12, "brick", cx, 28.2, { roof: "granite" }).box(2 * H, 2 * H, 0, 96, "brick", cx, cy, { top: 0.93, roof: null });
    for (const [z, grow] of [[34, 0.5], [88, 0.1]]) shape.box(2 * H + grow, 2 * H + grow, z, z + 0.9, "limestone", cx, cy, { floor: true });
    const half = (z: number) => H * (1 - 0.07 * z / 96);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)), put = (u: number, out: number, z: number): Point3 => [cx + u * c - out * s, cy + u * s + out * c, z];
      const slot = (u: number, wide: number, low: number, high: number, surface: Surface, out: number) => shape.face([put(u + wide / 2, half(low) + out, low), put(u - wide / 2, half(low) + out, low), put(u - wide / 2, half(high) + out, high), put(u + wide / 2, half(high) + out, high)], surface);
      if (i !== 2) { slot(0, 1.5, i ? 37 : 14, 84, "iron", 0.08); for (const u of [-3.1, 3.1]) slot(u, 0.6, 37, 84, "granite", 0.06); }
      for (const u of [-3, -1, 1, 3]) slot(u, 0.8, 90, 94.6, "iron", 0.12);
    }
    shape.box(2 * half(96) + 0.6, 2 * half(96) + 0.6, 96, 97.6, "limestone", cx, cy, { floor: true }).box(8, 8, 97.6, 99, "brick", cx, cy, { roof: "iron" });
    // The way in from the river, a glass bay on either side of the chimney.
    for (const side of both) shape.box(13, 3.6, 5, 12, "glaze", cx + side * 12.6, 30.6, { roof: "steel", floor: true });
  },
};

export const london: readonly Landmark[] = [towerBridge, shard, stPauls, gherkin, londonEye, elizabethTower, palace, walkieTalkie, whiteTower, cheesegrater, tateModern];
