import type { Point3 } from "../cityMesh.ts";
import { facadeLook, ringOutline, Shape, type Landmark, type Surface } from "./shape.ts";

type Plan = [number, number][];

/** An upright fin standing `proud` of a wall, along a path of points with the wall's outward direction: two sides, a front and closed ends. */
function fin(shape: Shape, path: readonly { p: Point3; out: readonly [number, number] }[], wide: number, proud: number, surface: Surface): void {
  const section = ({ p: [x, y, z], out: [a, b] }: (typeof path)[number]): Point3[] =>
    [[-0.4, -1], [proud, -1], [proud, 1], [-0.4, 1]].map(([d, s]): Point3 => [x + a * d - b * s * wide / 2, y + b * d + a * s * wide / 2, z]);
  for (let i = 0; i + 1 < path.length; i++) {
    const low = section(path[i]), high = section(path[i + 1]);
    for (let k = 0; k < 3; k++) shape.face([low[k], low[k + 1], high[k + 1], high[k]], surface);
  }
  shape.face(section(path.at(-1)!), surface).face(section(path[0]).reverse(), surface);
}

/** A flat figure on a wall facing +y at depth y: points as [to the right seen from the front, height], counter-clockwise seen from the front. */
const onFront = (shape: Shape, points: readonly (readonly [number, number])[], y: number, surface: Surface) => shape.face(points.map(([a, z]): Point3 => [-a, y, z]), surface);
/** An opening with a round head. */
const arch = (middle: number, wide: number, low: number, spring: number, steps = 8): Plan =>
  [[middle - wide / 2, low], [middle + wide / 2, low], ...Array.from({ length: steps + 1 }, (_, i): [number, number] => { const a = Math.PI * i / steps; return [middle + wide / 2 * Math.cos(a), spring + wide / 2 * Math.sin(a)]; })];
const pane = (middle: number, wide: number, low: number, high: number): Plan => [[middle - wide / 2, low], [middle + wide / 2, low], [middle + wide / 2, high], [middle - wide / 2, high]];
const row = (count: number, step: number) => Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * step);

/** A rounded triangle that turns by a third of a circle on its way up and shrinks to just over half, a notch running up one corner; its skin ends in an open spiral. */
const shanghaiTower: Landmark = {
  name: "Shanghai Tower", at: [27, -159], heading: 0, clears: 30, height: 632,
  build(shape) {
    const TOP = 632, DECK = 572, TURN = -114 * Math.PI / 180;
    // The outline for a radius of 1: arcs round the corners and flat arcs between them, the notch at angle 0.
    const C = 0.72, ROUND = 1 - C, outline: Plan = [], around = (k: number) => 2 * Math.PI * k / 3;
    const flat = Math.hypot(2.5 * C, C * Math.sin(Math.PI / 3)) + ROUND, spread = Math.asin(C * Math.sin(Math.PI / 3) / (flat - ROUND));
    for (let k = 0; k < 3; k++) {
      // A corner, then the side that runs on to the next one.
      const corner = around(k), middle = corner + Math.PI / 3, reach = Math.PI / 3 - spread;
      const angles = k ? [-1, -0.5, 0, 0.5, 1] : [-1, -0.6, -0.28, 0, 0.28, 0.6, 1];
      for (const t of angles) {
        const a = corner + t * reach, r = k === 0 && t === 0 ? 0.87 : ROUND, x = C * Math.cos(corner), y = C * Math.sin(corner);
        if (k === 0 && t === 0) outline.push([r, 0]); else outline.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
      }
      for (let i = 1; i < 8; i++) { const a = middle + spread * (i / 4 - 1), x = -2 * C * Math.cos(middle), y = -2 * C * Math.sin(middle); outline.push([x + flat * Math.cos(a), y + flat * Math.sin(a)]); }
    }
    const size = (z: number) => 54 * Math.exp(-0.6 * z / TOP), turn = (z: number) => (222 * Math.PI / 180) + TURN * z / TOP;
    const place = ([x, y]: readonly [number, number], z: number, inset = 0): Point3 => {
      const k = size(z) * (1 - inset / size(z) / Math.hypot(x, y)), c = Math.cos(turn(z)) * k, s = Math.sin(turn(z)) * k;
      return [x * c - y * s, x * s + y * c, z];
    };
    const ring = (z: number, inset = 0) => outline.map((p) => place(p, z, inset));
    // Nine zones, each closed by a dark belt of plant floors; the lobby at the foot is all glass.
    const BELTS = [36, 98, 161, 224, 287, 350, 413, 476, 536], levels = [0, 12];
    for (const belt of BELTS) { const from = levels.at(-1)!, steps = Math.max(1, Math.round((belt - from) / 12)); for (let i = 1; i <= steps; i++) levels.push(from + (belt - from) * i / steps); levels.push(belt + 5); }
    levels.push(550, 561, DECK);
    shape.look = facadeLook("bands", 2);
    for (let i = 0; i + 1 < levels.length; i++) shape.loft(ring(levels[i]), ring(levels[i + 1]), BELTS.includes(levels[i]) ? "slate" : i === 0 ? "glaze" : "glass");
    // Ledges above and below the belts catch the light.
    for (const z of [12, ...BELTS, ...BELTS.map((b) => b + 5)]) { const low = ring(z - 0.5, -0.7), high = ring(z + 0.5, -0.7); shape.loft(low, high, "steel").loft(high, ring(z + 0.5), "steel").loft(ring(z - 0.5), low, "steel"); }
    // The parapet: highest beside the notch, winding down all the way round.
    const count = outline.length, start = notchOf(outline), rim = (i: number) => TOP - 38 * ((i - start + count) % count / (count - 1)) ** 0.85;
    const STEPS = 4, skin = (i: number, step: number, inset: number, last = false): Point3 => { const index = i % count, high = last ? rim(start + count - 1) : rim(index); return place(outline[index], DECK + (high - DECK) * step / STEPS, inset); };
    for (let n = 0; n < count; n++) {
      const i = (start + n) % count, last = n === count - 1, j = (i + 1) % count;
      if (last) {
        // The step in the notch from the lowest end of the spiral up to its highest.
        const low = rim(i);
        const a = place(outline[i], DECK), b = place(outline[j], DECK), c = place(outline[j], low), d = place(outline[i], low);
        shape.sheet([a, b, c], "glaze").sheet([a, c, d], "glaze");
        continue;
      }
      for (let k = 0; k < STEPS; k++) {
        const face = (inset: number, surface: Surface, back: boolean) => {
          const a = skin(i, k, inset), b = skin(j, k, inset), c = skin(j, k + 1, inset), d = skin(i, k + 1, inset);
          for (const tri of [[a, b, c], [a, c, d]]) shape.face(back ? tri.reverse() : tri, surface);
        };
        face(0, k === STEPS - 1 ? "steel" : "glass", false); face(1.2, "steel", true);
      }
      const a = skin(i, STEPS, 0), b = skin(j, STEPS, 0), c = skin(j, STEPS, 1.2), d = skin(i, STEPS, 1.2);
      shape.face([a, b, c], "lamp").face([a, c, d], "lamp");
      // Ribs inside the open crown.
      if (n % 2 === 0) shape.cable(Array.from({ length: STEPS + 1 }, (_, k) => skin(i, k, 2)), 0.7, "white");
    }
    shape.face(cornersOf(ring(DECK)), "granite");
    // The end wall of the spiral where it stands clear above its foot.
    const high = outline[start], tall = [0, 1, 2, 3, 4].map((k) => { const z = DECK + (rim(start) - DECK) * k / STEPS; return [place(high, z), place(high, z, 1.2)] as const; });
    for (let k = 0; k < STEPS; k++) shape.sheet([tall[k][0], tall[k][1], tall[k + 1][1]], "steel").sheet([tall[k][0], tall[k + 1][1], tall[k + 1][0]], "steel");
    // The core with its damper hall, and ring beams, seen inside the crown.
    shape.prism(ringOutline(13, 20), DECK, 583, "glaze", { roof: "steel" }).prism(ringOutline(8, 16), 583, 590, "steel", { roof: "slate" }).box(6, 6, 590, 594, "iron");
    // Glass canopies over the doors, one to a side.
    for (let k = 0; k < 3; k++) { const a = 222 + 60 + 120 * k, porch = new Shape().box(9, 26, 8, 9, "steel", 44, 0, { floor: true }).columns([47, -10], [47, 10], 4, 0, 8, 0.5, "steel"); shape.add(porch, 0, 0, 0, a); }
  },
};
/** Where the spiral starts: just past the notch's deepest point. */
const notchOf = (outline: Plan): number => outline.findIndex(([x, y]) => Math.abs(y) < 1e-6 && x > 0);
/** The loop without the notch, which makes it convex. */
const cornersOf = (loop: readonly Point3[]): Point3[] => loop.filter((_, i) => i !== 3);

/** A square shaft cut by two sweeping curves to a blade along its diagonal, with an opening near the top. */
const financialCenter: Landmark = {
  name: "Shanghai World Financial Center", at: [194.5, -47], heading: 310.2, clears: 34, height: 492,
  build(shape) {
    const R = 42.3, TOP = 492, SILL = 428, HEAD = 472, BELTS = [48, 102, 156, 210, 264, 318, 372];
    const half = (z: number) => 41 - 35.4 * (z / TOP) ** 1.4;
    const ring = (z: number): Point3[] => { const w = half(z), x = R - w; return [[R, 0, z], [x, w, z], [-x, w, z], [-R, 0, z], [-x, -w, z], [x, -w, z]]; };
    shape.look = facadeLook("grid", 8);
    const levels = [0, 14];
    for (const belt of [...BELTS, SILL]) { const from = levels.at(-1)!; for (let i = 1; i <= 4; i++) levels.push(from + (belt - from) * i / 4); if (belt < SILL) levels.push(belt + 4.5); }
    for (let i = 0; i + 1 < levels.length; i++) shape.loft(ring(levels[i]), ring(levels[i + 1]), BELTS.includes(levels[i]) ? "steel" : i === 0 ? "granite" : "glass");
    // The opening is wider at its head than at its sill.
    const gap = (z: number) => 17.5 + 8 * (z - SILL) / (HEAD - SILL), steps = [SILL, 443, 458, HEAD];
    for (let i = 0; i < 3; i++) {
      const [low, high] = [steps[i], steps[i + 1]], a = ring(low), b = ring(high), g = gap(low), h = gap(high), wa = half(low), wb = half(high);
      for (const s of [1, -1]) {
        // The blade's two flanks on either side of the opening, its outer edges, and the jamb.
        const outer = (loop: Point3[], y: number): Point3 => loop[y > 0 ? (s > 0 ? 1 : 2) : (s > 0 ? 5 : 4)], tip = (loop: Point3[]): Point3 => loop[s > 0 ? 0 : 3];
        const put = (points: Point3[], surface: Surface) => shape.face(s > 0 ? points : points.reverse(), surface);
        put([outer(a, 1), [s * g, wa, low], [s * h, wb, high], outer(b, 1)], "glass");
        put([[s * g, -wa, low], outer(a, -1), outer(b, -1), [s * h, -wb, high]], "glass");
        put([tip(a), outer(a, 1), outer(b, 1), tip(b)], "glass");
        put([outer(a, -1), tip(a), tip(b), outer(b, -1)], "glass");
        put([[s * g, wa, low], [s * g, -wa, low], [s * h, -wb, high], [s * h, wb, high]], "white");
      }
    }
    const sill = half(SILL), head = half(HEAD), g = gap(SILL), h = gap(HEAD);
    shape.face([[-g, -sill, SILL], [g, -sill, SILL], [g, sill, SILL], [-g, sill, SILL]], "granite").face([[-h, head, HEAD], [h, head, HEAD], [h, -head, HEAD], [-h, -head, HEAD]], "white");
    // The glazed bridge on the opening's sill, the observatory's lit windows above its head.
    shape.box(2 * g - 1, 9, SILL, SILL + 7, "glaze", 0, 0, { roof: "steel" });
    shape.loft(ring(HEAD), ring(482), "glass").loft(ring(482), ring(TOP), "glass").face(ring(TOP), "granite");
    for (const s of [1, -1]) {
      const y = (z: number) => s * (half(z) + 0.25), at = (x: number, z: number): Point3 => [x, y(z), z];
      const strip = (points: Point3[], surface: Surface) => shape.face(s < 0 ? points : points.reverse(), surface);
      strip([at(-h, 474.5), at(h, 474.5), at(h, 477.5), at(-h, 477.5)], "lamp");
      // A pale frame round the opening.
      shape.cable([at(-g, SILL), at(g, SILL), at(h, HEAD), at(-h, HEAD), at(-g, SILL)], 1.1, "white");
      // Metal edges where the curved cut meets the square shaft, and along the two tall corners.
      for (const t of [1, -1]) shape.cable([...levels.slice(1).filter((_, i) => i % 2 === 0), SILL, 450, HEAD, TOP].map((z): Point3 => [t * (R - half(z)), s * half(z), z]), 0.9, "steel");
      shape.beam([s * R, 0, 0], [s * R, 0, TOP], 0.9, "steel");
    }
    const crown = ring(TOP); shape.cable([...crown, crown[0]], 0.9, "steel");
    for (const x of [-22, 0, 22]) shape.box(14, 5, TOP, TOP + 1.5, "steel", x);
    // The stone foot with its doors.
    for (const turn of [45, 135, 225, 315]) shape.add(new Shape().box(3, 30, 0, 9, "glaze", 30.6, 0).box(6, 34, 9, 10, "steel", 32, 0, { floor: true }), 0, 0, 0, turn);
  },
};

/** A pagoda of steel and glass: thirteen tiers, each shorter than the one below, stepping in to a lotus and a spire. */
const jinMao: Landmark = {
  name: "Jin Mao Tower", at: [37.8, 27.9], heading: 0, clears: 42, height: 421,
  build(shape) {
    // A square with a bay standing out of each side and corners notched twice; one quarter of it, then turned.
    const quarter: Plan = [[1, 0.3], [0.88, 0.3], [0.88, 0.68], [0.77, 0.68], [0.77, 0.77], [0.68, 0.77], [0.68, 0.88], [0.3, 0.88], [0.3, 1]], outline: Plan = [];
    for (let k = 0; k < 4; k++) for (const [x, y] of quarter) outline.push([[x, y], [-y, x], [-x, -y], [y, -x]][k] as [number, number]);
    const ring = (w: number, z: number): Point3[] => outline.map(([x, y]) => [x * w, y * w, z]);
    const lid = (w: number, z: number, surface: Surface) => {
      const rows = [[0.3, 1], [0.68, 0.88], [0.77, 0.77], [0.88, 0.68], [1, 0.3]]; let from = 0;
      for (const [to, x] of rows) {
        const slab = (a: number, b: number) => shape.face([[-x * w, a * w, z], [x * w, a * w, z], [x * w, b * w, z], [-x * w, b * w, z]], surface);
        if (from) { slab(from, to); slab(-to, -from); } else slab(-to, to);
        from = to;
      }
    };
    shape.look = facadeLook("fins", 12);
    // Half-width and top of every tier; the last five are the crown.
    const TIERS: readonly (readonly [number, number])[] = [[30.8, 24], [30.2, 84], [29.2, 136], [28, 181], [26.7, 220], [25.2, 253], [23.5, 281], [21.6, 304], [19.4, 322], [16.8, 336], [13.6, 347], [10.2, 356.5], [6.8, 364], [3.9, 370]];
    let low = 0;
    TIERS.forEach(([w, top], tier) => {
      const eaves = Math.min(3, (top - low) * 0.22), out = tier < 9 ? 1.3 : 1.1, lean = 0.982;
      shape.loft(ring(w, low), ring(w * lean, top - eaves), tier === 0 ? "granite" : tier < 10 ? "paleGlass" : "glaze");
      // The eaves flare out over the wall and end in a bright edge.
      shape.loft(ring(w * lean, top - eaves), ring(w + out, top - 0.7), "steel").loft(ring(w + out, top - 0.7), ring(w + out, top), "white");
      lid(w + out, top, "slate");
      // Upright tubes; those on the bays run past the eaves as finials.
      for (let turn = 0; turn < 4; turn++) {
        const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn], tube = (x: number, y: number, wide: number, over: number) => {
          const at = (k: number, z: number, grow: number): Point3 => { const px = x * k + grow, py = y * k; return [px * c - py * s, px * s + py * c, z]; };
          const path = [at(w, low + 0.2, 0), at(w * lean, top - eaves, 0)];
          fin(shape, path.map((p) => ({ p, out: [c, s] as const })), wide, 0.6, "steel");
          if (over) shape.beam(at(w * lean, top - eaves, 0.6), at(w, top + over, out + 0.5), wide * 1.1, "white", 0.1);
        };
        const over = tier ? Math.min(6, 2 + (top - low) * 0.09) : 0;
        for (const y of tier < 10 ? [-0.27, -0.09, 0.09, 0.27] : [-0.25, 0.25]) tube(1, y, tier < 10 ? 0.8 : 0.5, Math.abs(y) > 0.2 ? over : 0);
        if (tier < 12) for (const y of tier < 9 ? [-0.65, -0.49, 0.49, 0.65] : [-0.62, 0.62]) tube(0.88, y, tier < 9 ? 0.7 : 0.45, Math.abs(y) > 0.6 ? over : 0);
      }
      // Light washes the foot of each wall from the ledge below.
      if (tier > 1) for (let turn = 0; turn < 4; turn++) shape.add(new Shape().box(0.5, w * 0.5, low, low + 0.7, "lamp", w + 0.75, 0), 0, 0, 0, turn * 90);
      low = top;
    });
    // The spire: a bud, rings, and a needle.
    shape.lathe([[2.6, 370], [3.4, 374], [2.2, 379], [1.4, 382], [1.9, 383.5], [1.1, 386], [1, 396], [1.5, 397], [0.8, 398.5], [0.6, 409], [0.9, 410], [0.45, 411], [0.15, 421]], 12, "steel");
    // Porches under pitched glass roofs, one to a side.
    for (let turn = 0; turn < 4; turn++) {
      const porch = new Shape().gable(18, 15, 8, 12.5, "glaze", "y", 0, 38, "steel").box(18.6, 15.6, 7.2, 8, "steel", 0, 38, { floor: true }).columns([-8, 45], [8, 45], 4, 0, 7.2, 0.55, "granite").columns([-8, 36], [8, 36], 2, 0, 7.2, 0.55, "granite");
      onFront(porch, pane(0, 12, 0.2, 7), 31.8, "iron");
      shape.add(porch, 0, 0, 0, turn * 90);
    }
  },
};

/** A Greek portico, tall piers, and a clock tower drawn in by steps to a flagstaff. */
const customHouse: Landmark = {
  name: "Custom House", at: [-1482.3, 180.2], heading: 83.2, clears: [[-1500, 157], [-1465, 157], [-1465, 204], [-1500, 204]], height: 90,
  build(shape) {
    const W = 40, D = 26, CORNICE = 27, ROOF = 32, front = D / 2;
    shape.look = facadeLook("grid", 2);
    shape.box(W, D, 0, 7.5, "granite", 0, 0, { roof: null }).box(W + 0.8, D + 0.8, 7.5, 8.3, "limestone", 0, 0, { floor: true });
    shape.box(W - 0.6, D - 0.6, 8.3, CORNICE - 1.6, "stoneWindows", 0, 0, { roof: null }).box(W, D, CORNICE - 1.6, CORNICE - 0.8, "limestone", 0, 0, { floor: true, roof: null }).box(W + 2.2, D + 2.2, CORNICE - 0.8, CORNICE, "limestone", 0, 0, { floor: true });
    shape.box(W - 2, D - 2, CORNICE, ROOF - 0.8, "stoneWindows", 0, 0, { roof: null }).box(W - 1, D - 1, ROOF - 0.8, ROOF, "limestone", 0, 0, { floor: true, roof: "slate" });
    // Piers from the first ledge to the cornice on all sides; heavy corners.
    for (const [turn, wide, deep] of [[0, W, D], [90, D, W], [180, W, D], [270, D, W]]) {
      const wall = new Shape(), count = wide > 30 ? 9 : 6, step = (wide - 6) / count;
      for (const x of row(count + 1, step)) wall.box(1.3, 1, 8.3, CORNICE - 1.6, "limestone", x, deep / 2 - 0.1);
      for (const x of [-1, 1]) wall.box(3, 1.2, 8.3, CORNICE - 1.6, "limestone", x * (wide / 2 - 1.5), deep / 2 - 0.3);
      for (const x of row(count, step)) if (turn || Math.abs(x) > 8.5) onFront(wall, arch(x, 2, 1.2, 4.6, 6), deep / 2 + 0.2, "iron");
      shape.add(wall, 0, 0, 0, turn);
    }
    // The portico: four Doric columns between end walls, frieze and cornice.
    const PORCH = 17;
    shape.box(PORCH + 1.5, 6, 0, 0.8, "granite", 0, front + 2.5).box(PORCH + 3, 7.4, 0, 0.4, "granite", 0, front + 2.7);
    shape.columns([-6.6, front + 3.8], [6.6, front + 3.8], 4, 0.8, 9.2, 0.85, "limestone", 12);
    for (const x of row(4, 4.4)) shape.box(2.1, 2.1, 9.2, 9.8, "limestone", x, front + 3.8, { floor: true });
    shape.box(PORCH - 1, 5.6, 9.8, 12, "limestone", 0, front + 2.2, { floor: true }).box(PORCH + 0.6, 6.6, 12, 12.8, "limestone", 0, front + 2.4, { floor: true });
    for (const x of row(9, 1.75)) shape.box(0.7, 0.3, 10.4, 11.8, "granite", x, front + 5.1);
    for (const x of row(3, 4.4)) onFront(shape, pane(x, 2.4, 0.9, 7), front + 0.25, "iron");
    // Pavilions on the corners of the roof.
    for (const x of [-1, 1]) for (const y of [-1, 1]) shape.box(7.5, 6.5, ROOF, ROOF + 3.4, "limestone", x * (W / 2 - 5), y * (D / 2 - 4.5)).box(8.3, 7.3, ROOF + 3.4, ROOF + 4, "limestone", x * (W / 2 - 5), y * (D / 2 - 4.5), { floor: true });
    // The tower in the middle of the front, drawn in step by step.
    const tower = new Shape(); tower.look = shape.look;
    tower.box(17, 15.5, ROOF, 40, "stoneWindows", 0, 0, { roof: null }).box(18, 16.5, 40, 41, "limestone", 0, 0, { floor: true });
    tower.box(13.4, 13.4, 41, 53.5, "limestone", 0, 0, { roof: null }).box(14.6, 14.6, 53.5, 54.4, "limestone", 0, 0, { floor: true });
    tower.box(12.6, 12.6, 54.4, 65, "limestone", 0, 0, { roof: null }).box(14, 14, 65, 66, "limestone", 0, 0, { floor: true });
    tower.box(10.6, 10.6, 66, 70.5, "limestone").box(8.4, 8.4, 70.5, 73.5, "limestone").box(6, 6, 73.5, 76, "limestone").box(3.4, 3.4, 76, 78, "limestone", 0, 0, { top: 0.4 });
    for (const x of [-1, 1]) for (const y of [-1, 1]) tower.box(2, 2, 66, 69, "limestone", x * 5.7, y * 5.7).box(1.4, 1.4, 69, 71, "limestone", x * 5.7, y * 5.7, { top: 0.1 }).box(2.4, 2.4, 41, 44, "limestone", x * 7.3, y * 6.6);
    tower.beam([0, 0, 77.5], [0, 0, 90], 0.55, "iron", 0.1);
    for (let turn = 0; turn < 4; turn++) {
      const side = new Shape(), face = 6.3;
      // Slots of the belfry under the clock, and the dial with its hands.
      for (const x of row(3, 2.8)) onFront(side, arch(x, 1.3, 43.5, 51, 6), 6.9, "iron");
      for (const x of [-5.3, 5.3]) side.box(1.7, 0.7, 41, 65, "limestone", x, face + 0.25, { roof: null });
      const dial = (radius: number, y: number, surface: Surface) => onFront(side, ringOutline(radius, 24, 0, 59.7), y, surface);
      dial(3.5, face + 0.2, "slate"); dial(3, face + 0.4, "lamp");
      for (let hour = 0; hour < 12; hour++) { const a = hour * Math.PI / 6, c = Math.cos(a), s = Math.sin(a), w = 0.16, at = (r: number, t: number): [number, number] => [r * c - t * s, 59.7 + r * s + t * c]; onFront(side, [at(2.2, -w), at(2.8, -w), at(2.8, w), at(2.2, w)], face + 0.55, "iron"); }
      for (const [a, r] of [[60, 2.3], [150, 1.6]]) { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), at = (l: number, t: number): [number, number] => [l * c - t * s, 59.7 + l * s + t * c]; onFront(side, [at(-0.4, -0.18), at(r, -0.12), at(r, 0.12), at(-0.4, 0.18)], face + 0.7, "iron"); }
      for (const x of row(3, 2.5)) onFront(side, arch(x, 1.1, 66.8, 68.6, 6), 5.5, "iron");
      tower.add(side, 0, 0, 0, turn * 90);
    }
    shape.add(tower, 0, front - 8.2);
  },
};

/** The former HSBC building: a long front with three arches, six giant columns in pairs, and a dome on a drum above. */
const hsbc: Landmark = {
  name: "HSBC Building", at: [-1489.3, 106.3], heading: 82.7, clears: 22, height: 55,
  build(shape) {
    const W = 84, D = 56, front = D / 2, BASE = 8, EAVES = 24, ROOF = 28.5;
    shape.look = facadeLook("grid", 2);
    // Body, ledges, attic; the middle and both ends of the front stand forward a little.
    const block = (wide: number, deep: number, x: number, y: number, top = ROOF) => {
      shape.box(wide, deep, 0, BASE, "granite", x, y, { roof: null }).box(wide + 0.8, deep + 0.8, BASE, BASE + 0.8, "limestone", x, y, { floor: true });
      shape.box(wide - 0.4, deep - 0.4, BASE + 0.8, EAVES - 1.6, "stoneWindows", x, y, { roof: null }).box(wide, deep, EAVES - 1.6, EAVES - 0.7, "limestone", x, y, { floor: true, roof: null }).box(wide + 1.8, deep + 1.8, EAVES - 0.7, EAVES, "limestone", x, y, { floor: true });
      shape.box(wide - 1.4, deep - 1.4, EAVES, top - 0.6, "stoneWindows", x, y, { roof: null }).box(wide - 0.6, deep - 0.6, top - 0.6, top, "limestone", x, y, { floor: true, roof: "granite" });
    };
    block(W, D, 0, 0); for (const x of [-1, 1]) block(12, 6, x * (W / 2 - 5.9), front - 1.7, ROOF + 0.7);
    // The middle: a rusticated foot with three arches, a loggia of paired columns, a full entablature.
    const M = 30, face = front + 2.6;
    shape.box(M, 6, 0, BASE + 0.4, "limestone", 0, front - 0.4, { roof: null }).box(M + 1, 7, BASE + 0.4, BASE + 1.3, "limestone", 0, front - 0.4, { floor: true });
    for (const x of row(3, 7.4)) { onFront(shape, arch(x, 5.4, 0.1, 4.4, 10), face + 0.2, "white"); onFront(shape, arch(x, 4, 0.1, 4.4, 10), face + 0.4, "iron"); }
    for (const x of [-13, 13]) onFront(shape, arch(x, 1.6, 1.6, 4.4, 6), face + 0.2, "iron");
    for (const x of [-13.2, -10.6, -4.9, -2.4, 2.4, 4.9, 10.6, 13.2]) {
      shape.box(1.9, 1.9, BASE + 1.3, BASE + 1.9, "limestone", x, front + 1.4).columns([x, front + 1.4], [x, front + 1.4], 1, BASE + 1.9, EAVES - 2.6, 0.8, "limestone", 12).box(2, 2, EAVES - 2.6, EAVES - 1.8, "limestone", x, front + 1.4, { floor: true });
    }
    shape.box(M, 5.4, EAVES - 1.8, EAVES + 0.2, "limestone", 0, front - 0.1, { floor: true, roof: null }).box(M + 1.8, 7.2, EAVES + 0.2, EAVES + 1.1, "limestone", 0, front - 0.1, { floor: true });
    shape.box(M, 20, EAVES + 1.1, ROOF + 2, "limestone", 0, front - 7.9, { roof: null }).box(M + 1, 21, ROOF + 2, ROOF + 2.8, "limestone", 0, front - 7.9, { floor: true });
    for (const x of row(7, 4)) onFront(shape, pane(x, 1.7, EAVES + 2, ROOF + 1), front + 2.35, "iron");
    // Openings behind the columns and along the wings.
    for (const x of row(3, 7.4)) for (const [low, high] of [[BASE + 2, BASE + 6.4], [BASE + 7.6, BASE + 11.4]]) onFront(shape, pane(x, 2.6, low, high), front + 0.1, "iron");
    for (const side of [-1, 1]) for (const x of [18.4, 22, 25.6, 36.1]) { onFront(shape, arch(side * x, 2, 1.4, 4.8, 6), (x > 30 ? front + 1.3 : front) + 0.2, "iron"); }
    for (const side of [-1, 1]) for (const x of [16.6, 20.2, 23.8, 27.4]) shape.box(1, 0.8, BASE + 0.8, EAVES - 1.6, "limestone", side * x, front);
    for (const turn of [90, 180, 270]) {
      const wall = new Shape(), wide = turn === 180 ? W : D, deep = turn === 180 ? D : W, count = Math.round((wide - 4) / 5.2);
      for (const x of row(count, 5.2)) onFront(wall, arch(x, 2.2, 1.4, 4.8, 6), deep / 2 + 0.2, "iron");
      for (const x of row(count + 1, 5.2)) wall.box(1, 0.8, BASE + 0.8, EAVES - 1.6, "limestone", x, deep / 2);
      shape.add(wall, 0, 0, 0, turn);
    }
    // The dome: a square block, a drum ringed with columns and windows, ribs, a lantern.
    const cy = front - 8, FOOT = ROOF + 2.8;
    shape.box(23, 19.5, FOOT, FOOT + 2, "limestone", 0, cy);
    shape.prism(ringOutline(9.2, 24, 0, cy), FOOT + 2, FOOT + 8, "limestone", { roof: null });
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, c = Math.cos(a), s = Math.sin(a), m = a + Math.PI / 16;
      shape.columns([10 * c, cy + 10 * s], [10 * c, cy + 10 * s], 1, FOOT + 2, FOOT + 8, 0.45, "limestone", 6);
      fin(shape, [FOOT + 2.8, FOOT + 6.8].map((z) => ({ p: [9.1 * Math.cos(m), cy + 9.1 * Math.sin(m), z] as Point3, out: [Math.cos(m), Math.sin(m)] as const })), 1.3, 0.4, "iron");
      fin(shape, Array.from({ length: 7 }, (_, k) => { const t = Math.PI / 2 * k / 7; return { p: [9.7 * Math.cos(t) * c, cy + 9.7 * Math.cos(t) * s, FOOT + 10 + 10.2 * Math.sin(t)] as Point3, out: [c, s] as const }; }), 0.45, 0.3, "granite");
    }
    shape.prism(ringOutline(10.8, 24, 0, cy), FOOT + 8, FOOT + 9, "limestone", { floor: true }).prism(ringOutline(9.9, 24, 0, cy), FOOT + 9, FOOT + 10, "limestone");
    shape.dome(9.7, FOOT + 10, 10.2, 24, "limestone", 0, cy, 8);
    shape.lathe([[2, FOOT + 19.6], [2, FOOT + 20.6], [1.3, FOOT + 20.7], [1.3, FOOT + 22.4], [1.7, FOOT + 22.5], [0.9, FOOT + 23.2], [0.02, FOOT + 23.7]], 10, "limestone", 0, cy);
    // Skylights and roof houses behind.
    shape.gable(34, 14, ROOF + 1, ROOF + 4, "glaze", "x", 0, -10, "steel").box(35, 15, ROOF, ROOF + 1, "limestone", 0, -10);
    for (const x of [-30, 30]) shape.box(9, 14, ROOF, ROOF + 3.2, "limestone", x, -8, { roof: "slate" });
  },
};

type Facet = { points: Point3[]; surface: Surface };
/** What is left of a convex body below a plane (normal · p <= distance); the cut gets `surface`. */
function cutOff(body: readonly Facet[], normal: Point3, distance: number, surface: Surface): Facet[] {
  const over = (p: Point3) => p[0] * normal[0] + p[1] * normal[1] + p[2] * normal[2] - distance, left: Facet[] = [], rim: Point3[] = [];
  for (const facet of body) {
    const points: Point3[] = [];
    facet.points.forEach((a, i) => {
      const b = facet.points[(i + 1) % facet.points.length], u = over(a), v = over(b);
      if (u <= 0) points.push(a);
      if (u * v < 0) { const t = u / (u - v), p: Point3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; points.push(p); if (!rim.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.05)) rim.push(p); }
    });
    if (points.length > 2) left.push({ ...facet, points });
  }
  if (rim.length < 3) return left;
  // Counter-clockwise about the normal.
  const m = [0, 1, 2].map((k) => rim.reduce((s, p) => s + p[k], 0) / rim.length), e = rim[0].map((v, k) => v - m[k]);
  const f = [normal[1] * e[2] - normal[2] * e[1], normal[2] * e[0] - normal[0] * e[2], normal[0] * e[1] - normal[1] * e[0]], size = Math.hypot(...normal);
  const angle = (p: Point3) => Math.atan2(p.reduce((s, v, k) => s + (v - m[k]) * f[k], 0) / size, p.reduce((s, v, k) => s + (v - m[k]) * e[k], 0));
  rim.sort((p, q) => angle(p) - angle(q));
  return [...left, { points: rim, surface }];
}

/** Shanghai IFC: glass crystals over a many-sided plan, their corners shaved off towards slanting tops. `cuts`: which way each cut faces (degrees counter-clockwise from east), its foot at the wall, and how steep it is. */
const crystal = (shape: Shape, outline: Plan, top: number, cuts: readonly (readonly [turn: number, foot: number, slope: number])[]) => {
  const wall = (z: number) => outline.map(([x, y]): Point3 => [x, y, z]), LOBBY = 12;
  shape.look = facadeLook("fins", 2);
  let body: Facet[] = outline.map((_, i) => { const j = (i + 1) % outline.length; return { points: [wall(LOBBY)[i], wall(LOBBY)[j], wall(top)[j], wall(top)[i]], surface: "glass" }; });
  body.push({ points: wall(top), surface: "slate" });
  for (const [turn, foot, slope] of cuts) {
    const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), reach = Math.max(...outline.map(([x, y]) => x * c + y * s)), t = Math.tan(slope * Math.PI / 180);
    body = cutOff(body, [c * t, s * t, 1], reach * t + foot, "glaze");
  }
  for (const { points, surface } of body) shape.face(points, surface);
  shape.prism(outline.map(([x, y]) => [x * 0.95, y * 0.95]), 0, LOBBY, "glaze", { roof: null }).face(wall(LOBBY).reverse(), "steel");
  // Bright edges: up the corners, and round every facet of the top.
  for (const { points, surface } of body) points.forEach((a, i) => {
    const b = points[(i + 1) % points.length], level = Math.abs(a[2] - b[2]) < 0.1;
    if (surface === "glass" ? !level && b[2] > a[2] : Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 2) shape.beam(a, b, surface === "glass" ? 0.9 : 1, "white");
  });
  // Upright fins on the walls, up to where the glass is cut.
  for (const { points, surface } of body) if (surface === "glass") {
    const [a, b] = points, long = Math.hypot(b[0] - a[0], b[1] - a[1]), n: Point3 = [(b[1] - a[1]) / long, (a[0] - b[0]) / long, 0], count = Math.round(long / 4.5);
    for (let i = 1; i < count; i++) {
      const x = a[0] + (b[0] - a[0]) * i / count, y = a[1] + (b[1] - a[1]) * i / count, along = (p: Point3) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / long / long;
      let high = 0;
      points.forEach((p, k) => { const q = points[(k + 1) % points.length], u = along(p), v = along(q), t = (i / count - u) / (v - u); if (Math.abs(u - v) > 1e-6 && t >= 0 && t <= 1) high = Math.max(high, p[2] + (q[2] - p[2]) * t); });
      if (high > LOBBY + 5) shape.beam([x + n[0] * 0.2, y + n[1] * 0.2, LOBBY], [x + n[0] * 0.2, y + n[1] * 0.2, high], 0.5, "steel");
    }
  }
  // Floors show through the slanting glass, lit at night.
  for (const { points, surface } of body) if (surface === "glaze") {
    const heights = points.map((p) => p[2]), high = Math.max(...heights);
    for (let z = Math.min(...heights) + 5; z < high - 2; z += 7) {
      const ends: Point3[] = [];
      points.forEach((p, k) => { const q = points[(k + 1) % points.length]; if ((p[2] - z) * (q[2] - z) < 0) { const t = (z - p[2]) / (q[2] - p[2]); ends.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, z]); } });
      if (ends.length === 2) shape.beam(ends[0], ends[1], 0.6, "lamp");
    }
  }
};
const ifcNorth: Landmark = {
  name: "Shanghai IFC, north tower", at: [-304, 232.5], heading: 0, clears: 12, height: 260,
  build(shape) {
    crystal(shape, [[-30.5, -8.5], [-19, -18.5], [2.5, -29.5], [17.5, -24], [29.5, 5], [10, 22.5], [-6.5, 29.5], [-17.5, 23], [-26.5, 5.5]], 260, [[-28, 214, 58], [152, 234, 50], [62, 178, 80], [-118, 150, 81]]);
  },
};
const ifcSouth: Landmark = {
  name: "Shanghai IFC, south tower", at: [-398, 176], heading: 0, clears: 12, height: 250,
  build(shape) {
    crystal(shape, [[0, -25], [16.5, -24], [23, -8], [22, 11], [4, 25], [-15.5, 24.5], [-23, 14.5], [-21.5, -18.5]], 250, [[152, 206, 58], [-28, 225, 50], [62, 146, 81], [-118, 170, 80]]);
  },
};

/** Sassoon House, now the Peace Hotel: two wings that part like an A, a stepped front to the Bund, and a steep pyramid of green copper. */
const peaceHotel: Landmark = {
  name: "Peace Hotel (Sassoon House)", at: [-1508, 457], heading: 87.8, clears: [[-1580, 440], [-1560, 440], [-1560, 460], [-1580, 460]], height: 77,
  build(shape) {
    // The mapped block in the model's own axes: the front to the Bund at +y, Dianchi Road at -x.
    const EAVES = 38, MIDDLE = 48;
    const range = (outline: Plan, top: number, storeys = 4) => {
      shape.prism(outline, 0, 7, "granite", { roof: null }).prism(outline, 7, top - 1.6, "stoneWindows", { roof: null }).prism(outline, top - 1.6, top, "limestone", { roof: "granite" });
      // Piers up the walls, ledges across them.
      outline.forEach(([ax, ay], i) => {
        const [bx, by] = outline[(i + 1) % outline.length], long = Math.hypot(bx - ax, by - ay), out: [number, number] = [(by - ay) / long, (ax - bx) / long], count = Math.max(1, Math.round(long / 4.6));
        for (let k = 0; k <= count; k++) { const t = k / count, p: [number, number] = [ax + (bx - ax) * t, ay + (by - ay) * t]; fin(shape, [0.02, top + (k % 4 ? 0 : 1.4)].map((z) => ({ p: [...p, z] as Point3, out })), k % 4 ? 0.8 : 1.4, 0.5, "limestone"); }
        for (let k = 0; k < storeys; k++) { const z = [7, 11.5, top - 9, top - 1.6][k]; shape.beam([ax + out[0] * 0.2, ay + out[1] * 0.2, z], [bx + out[0] * 0.2, by + out[1] * 0.2, z], 0.9, "limestone"); }
      });
    };
    shape.look = facadeLook("grid", 6);
    range([[18.4, -118], [35.6, -120], [13.4, 8], [-1.4, 8]], EAVES);
    range([[-1, 8], [-15.4, 8], [-38, -134], [-19, -128]], EAVES);
    range([[-17, -62], [16, -62], [14, -46], [-15, -46]], EAVES - 4);
    range([[13.6, -16], [13.6, 10], [9, 14.2], [-9.5, 14.2], [-15.5, 9], [-15.5, -16]], MIDDLE);
    // The front steps in twice under the roof.
    const TOWER = 56, cx = -0.8, cy = 1.4;
    shape.box(21, 21, MIDDLE, TOWER - 1, "stoneWindows", cx, cy, { roof: null }).box(22.4, 22.4, TOWER - 1, TOWER, "limestone", cx, cy, { floor: true });
    for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) shape.box(3, 3, MIDDLE, TOWER + 2.4, "limestone", cx + sx * 9.8, cy + sy * 9.8, { roof: null }).box(3, 3, TOWER + 2.4, TOWER + 4, "copper", cx + sx * 9.8, cy + sy * 9.8, { top: 0.3 });
    const square = (half: number, z: number): Point3[] => [[cx - half, cy - half, z], [cx + half, cy - half, z], [cx + half, cy + half, z], [cx - half, cy + half, z]];
    shape.loft(square(9.6, TOWER), square(9.2, TOWER + 1.6), "copper").loft(square(9.2, TOWER + 1.6), square(1.1, 73.4), "copper").face(square(1.1, 73.4), "copper");
    for (let k = 0; k < 4; k++) shape.beam(square(9.2, TOWER + 1.6)[k], square(1.1, 73.4)[k], 0.6, "slate");
    shape.lathe([[1.2, 73.4], [1.2, 74.4], [0.5, 74.6], [0.4, 76], [0.02, 77]], 8, "copper", cx, cy);
    for (let side = 0; side < 4; side++) {
      const part = new Shape();
      // Tall windows, and a crest of dormers at the foot of the pyramid.
      for (const x of [-6, -2, 2, 6]) part.box(1.7, 0.3, MIDDLE + 1, TOWER - 2, "iron", x, 10.6, { roof: null });
      for (const [x, h] of [[-4.6, 3], [0, 5], [4.6, 3]]) part.box(2.4, 3.4, TOWER, TOWER + h, "limestone", x, 8.6, { roof: null }).gable(3, 4, TOWER + h, TOWER + h + 1.8, "copper", "y", x, 8.4).box(1.1, 0.2, TOWER + 0.7, TOWER + h - 0.5, "iron", x, 10.4, { roof: null });
      for (const z of [60, 64, 68]) { const half = 9.2 - 8.1 * (z - TOWER - 1.6) / (73.4 - TOWER - 1.6); part.box(2 * half, 0.4, z, z + 0.3, "slate", 0, half, { floor: true }); }
      shape.add(part, cx, cy, 0, side * 90);
    }
    // The door to the Bund, and arches along the ground floor.
    for (const x of [-6, 0, 6]) { onFront(shape, arch(x, 3.6, 0.1, 3.4), 14.8, "limestone"); onFront(shape, arch(x, 2.7, 0.1, 3.4), 15, "iron"); }
    for (const x of row(5, 3.6)) onFront(shape, pane(x, 1.5, MIDDLE - 8, MIDDLE - 3), 14.35, "iron");
    // Roof houses.
    for (const [x, y] of [[-20, -80], [21, -76], [-24, -112], [25, -108]]) shape.box(7, 9, EAVES, EAVES + 4, "limestone", x, y, { roof: "slate" });
  },
};

export const shanghai: readonly Landmark[] = [shanghaiTower, financialCenter, jinMao, customHouse, hsbc, ifcNorth, ifcSouth, peaceHotel];
