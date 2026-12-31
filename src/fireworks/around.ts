import { hazeGlsl } from "./cityFacade.ts";

/** The country around a city whose own streets are level (scripts/city/build-around.py): heights in decimetres, -1 for the sea, the first row southernmost. */
export interface Around { nodes: number; step: number; heights: Int16Array; /** Mountains among the houses: heights are already those above the level streets. */ close?: boolean }

/** What grows and lies there: moss and lava under a low snow line, sandstone and scrub, rain forest within a reef. */
export const LANDS = { tundra: 0, fynbos: 1, tropic: 2 } as const;
export type Land = keyof typeof LANDS;
/** Cities with such a file; `aurora`: the share of their clear dark nights with northern lights. */
export const AROUND: Readonly<Record<string, { land: Land; aurora: number; /** Share of palms among the trees. */ palms: number; /** Mountains rise among the houses. */ close: boolean; /** Towards the "day" Sun (east, north, up), where it stands in the north. */ day?: readonly [number, number, number] }>> = {
  reykjavik: { land: "tundra", aurora: 1, palms: 0, close: false }, "cape-town": { land: "fynbos", aurora: 0, palms: 0.10, close: true, day: [0.42, 0.52, 0.74] }, papeete: { land: "tropic", aurora: 0, palms: 0.42, close: true, day: [-0.46, 0.44, 0.77] },
};
export const aroundUrl = (id: string) => `/data/cities/${id}-around.bin`;

export function readAround(file: ArrayBuffer): Around {
  const length = new DataView(file).getUint32(0, true), { nodes, step, close } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Around;
  const heights = new Int16Array(file, 4 + length, nodes * nodes);
  return { nodes, step, heights, close };
}

/** The plan ends here; from there on the land rises to its true height, which the level streets do not have. */
const LEVEL_TO_M = 3_300, TRUE_FROM_M = 6_500;
/** Land lower than this is left to the ground sheet. */
const LOW_M = 6, CLOSE_LOW_M = 1.5;

/** How high the mesh of mountains among the houses stands over the level streets at a point, metres; 0 where there is none. */
export function reliefAt({ nodes, step, heights }: Around, x: number, y: number): number {
  const half = step * (nodes - 1) / 2, u = Math.min(nodes - 1.001, Math.max(0, (x + half) / step)), v = Math.min(nodes - 1.001, Math.max(0, (y + half) / step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const at = (k: number, l: number) => Math.max(0, heights[l * nodes + k]) / 10;
  return Math.max(0, (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b - CLOSE_LOW_M);
}

/** Hills and mountains beyond the plan as a mesh; `stride`: every how many nodes. */
export function aroundMesh({ nodes, step, heights, close }: Around, stride = 1): { positions: Float64Array; normals: Float32Array; st: Float32Array; indices: Uint32Array } {
  const side = Math.floor((nodes - 1) / stride) + 1, half = step * (nodes - 1) / 2, wide = step * stride;
  const rise = (i: number, j: number) => {
    const x = Math.min(side - 1, Math.max(0, i)) * wide - half, y = Math.min(side - 1, Math.max(0, j)) * wide - half;
    const t = close ? 1 : Math.min(1, Math.max(0, (Math.hypot(x, y) - LEVEL_TO_M) / (TRUE_FROM_M - LEVEL_TO_M)));
    return Math.max(0, heights[(y + half) / step * nodes + (x + half) / step]) / 10 * t * t * (3 - 2 * t) - (close ? CLOSE_LOW_M : LOW_M);
  };
  const numbers = new Int32Array(side * side).fill(-1), positions: number[] = [], normals: number[] = [], st: number[] = [], indices: number[] = [];
  const vertex = (i: number, j: number) => {
    const key = j * side + i;
    if (numbers[key] >= 0) return numbers[key];
    const x = i * wide - half, y = j * wide - half, dx = (rise(i + 1, j) - rise(i - 1, j)) / (2 * wide), dy = (rise(i, j + 1) - rise(i, j - 1)) / (2 * wide), long = Math.hypot(dx, dy, 1);
    positions.push(x, y, rise(i, j)); normals.push(-dx / long, -dy / long, 1 / long); st.push(x / (2 * half) + 0.5, y / (2 * half) + 0.5);
    return numbers[key] = positions.length / 3 - 1;
  };
  for (let j = 0; j < side - 1; j++) for (let i = 0; i < side - 1; i++) {
    if (Math.max(rise(i, j), rise(i + 1, j), rise(i, j + 1), rise(i + 1, j + 1)) <= 0) continue;
    const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
    // Cut along the diagonal that bends less: ridges stay whole.
    if (Math.abs(rise(i, j) - rise(i + 1, j + 1)) < Math.abs(rise(i + 1, j) - rise(i, j + 1))) indices.push(a, b, d, a, d, c); else indices.push(a, b, c, b, d, c);
  }
  return { positions: Float64Array.from(positions), normals: Float32Array.from(normals), st: Float32Array.from(st), indices: Uint32Array.from(indices) };
}

/** Sea (red), and how near the shore is (green: 1 at it, 0 from this far) as a picture, the first row southernmost. */
const SHALLOW_M = 1_500;
export function seaPicture({ nodes, step, heights }: Around): ImageData {
  const picture = new ImageData(nodes, nodes);
  // Distances spread from cell to cell, there and back.
  const away = Float32Array.from(heights, (height) => height < 0 ? 1e6 : 0), near = (i: number, column: number, row: number, dx: number, dy: number) => { if (column + dx >= 0 && column + dx < nodes && row + dy >= 0 && row + dy < nodes) away[i] = Math.min(away[i], away[i + dx + dy * nodes] + step * Math.hypot(dx, dy)); };
  for (const way of [1, -1]) for (let k = 0; k < away.length; k++) { const i = way > 0 ? k : away.length - 1 - k, column = i % nodes, row = (i - column) / nodes; for (const [dx, dy] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) near(i, column, row, dx * way, dy * way); }
  heights.forEach((height, i) => { picture.data[i * 4] = height < 0 ? 255 : 0; picture.data[i * 4 + 1] = Math.round(255 * Math.max(0, 1 - away[i] / SHALLOW_M)); picture.data[i * 4 + 3] = 255; });
  return picture;
}

/** Air beyond the plan is as clear as it is in the north. */
export const NORTHERN_AIR = 0.40;

/** Moss, lava and scree, steep basalt, snow on top; lit by the Sun. */
export const AROUND_GLSL = `${hazeGlsl("cityAir")}
  float landHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float landNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(landHash(i), landHash(i + vec2(1.0, 0.0)), f.x), mix(landHash(i + vec2(0.0, 1.0)), landHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  czm_material czm_getMaterial(czm_materialInput materialInput) {
    czm_material m = czm_getDefaultMaterial(materialInput);
    vec2 metres = (materialInput.st - 0.5) * extent;
    float far = length(materialInput.positionToEyeEC);
    vec3 sight = (vec4(-materialInput.positionToEyeEC, 0.0) * czm_modelView).xyz;
    vec3 n = normalize((vec4(materialInput.normalEC, 0.0) * czm_modelView).xyz);
    // Cesium turns normals to the eye; a slope just past the ridge would be black.
    if (n.z < 0.0) n = -n;
    float height = cityAir.w + sight.z;
    // Gullies run down the slopes; ledges of basalt run level round them.
    vec2 down = normalize(n.xy + 1e-4), across = vec2(-down.y, down.x);
    float slope = 1.0 - n.z, steep = smoothstep(0.025, 0.11, slope);
    float grain = 0.55 * landNoise(metres / 260.0) + 0.30 * landNoise(metres / 75.0) + 0.15 * landNoise(metres / 24.0);
    float gully = landNoise(vec2(dot(metres, across) / 85.0, height / 420.0));
    float ledge = landNoise(vec2(height / 26.0, 3.0 + dot(metres, across) / 900.0));
    if (land > 1.5) { ledge = grain; gully = landNoise(metres / 130.0 + 5.0); }
    vec3 moss = mix(vec3(0.33, 0.33, 0.235), vec3(0.42, 0.375, 0.28), grain);
    moss = mix(moss, vec3(0.42, 0.36, 0.25), max(season.y, season.z) * 0.7);
    
    vec3 rock = mix(vec3(0.23, 0.215, 0.21), vec3(0.40, 0.37, 0.34), 0.6 * ledge + 0.4 * gully);
    float bare = smoothstep(330.0, 620.0, height + 260.0 * (grain - 0.5));
    if (land > 1.5) {
      // Forest to the ridges, ferns on what is too steep for trees.
      float crowns = landNoise(metres / 11.0) * (1.0 - smoothstep(1500.0, 6000.0, far)) + 0.5 * smoothstep(1500.0, 6000.0, far);
      moss = mix(vec3(0.165, 0.225, 0.120), vec3(0.290, 0.345, 0.185), 0.55 * grain + 0.45 * crowns);
      rock = mix(vec3(0.190, 0.220, 0.130), vec3(0.330, 0.335, 0.215), 0.45 * ledge + 0.55 * gully); bare = 0.0;
    } else if (land > 0.5) {
      // Fynbos below grey sandstone cliffs, laid down in beds.
      moss = mix(vec3(0.300, 0.315, 0.215), vec3(0.430, 0.400, 0.290), grain);
      rock = mix(vec3(0.285, 0.270, 0.255), vec3(0.560, 0.520, 0.465), 0.68 * ledge + 0.32 * gully); bare *= 0.35; steep = smoothstep(0.10, 0.30, slope) * smoothstep(180.0, 380.0, height);
    }
    vec3 color = mix(moss, rock, clamp(max(steep, bare), 0.0, 1.0));
    // Where the snow begins; it slides off the steepest walls and lasts in the gullies.
    float line = mix(mix(1050.0, 620.0, season.y), 520.0, season.x);
    line = mix(line, 90.0, season.z);
    if (land > 0.5) line = 9000.0;
    line = mix(line, -40.0, season.w);
    float snow = smoothstep(-90.0, 130.0, height - line + 240.0 * (grain - 0.5) + 150.0 * (0.5 - gully) * steep) * (1.0 - 0.85 * smoothstep(0.05, 0.20, slope) * smoothstep(0.40, 0.62, 0.5 * ledge + 0.5 * gully));
    color = mix(color, vec3(0.88, 0.91, 0.95), snow * 0.95);
    color *= 0.86 + 0.28 * grain;
    // Slopes too fine for the mesh.
    vec3 bent = normalize(vec3(n.xy * 1.7, n.z) + vec3(across, 0.0) * (gully - 0.5) * 0.55 * steep + vec3(down, 0.0) * (ledge - 0.5) * 0.35 * steep);
    if (land > 0.5) color *= 1.12;
    float dim = max(cityAir.y, cityAir.z), sunny = max(0.0, dot(bent, normalize(sun))) * (1.0 - 0.9 * dim);
    vec3 day = color * (mix(vec3(1.10, 1.06, 0.98), vec3(1.55, 0.86, 0.52), cityAir.x) * sunny + mix(vec3(0.34, 0.41, 0.53), vec3(0.34, 0.30, 0.42), cityAir.x) * (0.75 + 0.25 * bent.z) + vec3(0.30) * dim);
    vec3 dark = color * (vec3(0.070, 0.082, 0.125) + vec3(0.02, 0.13, 0.075) * aurora);
    cityToward = dot(normalize(sight.xy + 1e-5), normalize(sun.xy + 1e-5));
    cityAt = max(0.0, height); cityThin = land > 0.5 ? 0.62 : ${NORTHERN_AIR.toFixed(2)};
    m.diffuse = mix(mix(day, dark, night), cityHaze(night), cityHazeAmount(far));
    m.alpha = 1.0;
    return m;
  }`;

/**
 * Northern lights as seen from the side: curtains whose lower edge winds along
 * the sky, with rays above it, green below and violet above. Needs a function
 * skyNoise(vec2). `turn` and `angle`: the direction looked in, radians.
 */
export const AURORA_GLSL = `
  vec3 cityAurora(float turn, float angle, float clock) {
    vec2 ring = vec2(cos(turn), sin(turn)); vec3 light = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float k = float(i), t = clock * (0.012 + 0.004 * k);
      vec2 slow = ring * (1.5 + 0.5 * k) + vec2(17.0 * k + t, 5.0 * k - 0.6 * t);
      float fold = skyNoise(slow) + 0.35 * skyNoise(slow * 3.1 + 4.0) + 0.10 * skyNoise(slow * 9.0 + t);
      float edge = -0.07 + 0.15 * k + 0.27 * fold, h = angle - edge;
      // Rays lean with the folds of the curtain.
      vec2 fine = ring * 46.0 + vec2(9.0 * fold + 2.6 * t, 31.0 * k);
      float rays = 0.6 * skyNoise(fine) + 0.4 * skyNoise(fine * 2.7 + 7.0);
      float bright = smoothstep(0.34, 0.74, skyNoise(ring * 1.25 + vec2(40.0 * k - 1.7 * t, t)) + 0.16);
      float glow = smoothstep(-0.018, 0.022, h) * exp(-max(h, 0.0) / (0.045 + 0.20 * rays * rays)) * (0.45 + 0.85 * rays);
      vec3 tone = mix(vec3(0.16, 0.95, 0.50), vec3(0.62, 0.26, 0.85), smoothstep(0.03, 0.20, h));
      light += tone * glow * bright * (1.0 - 0.22 * k);
    }
    // Overhead the curtains would run together into a point.
    return light * (1.0 - smoothstep(0.85, 1.25, angle)) * smoothstep(-0.01, 0.06, angle);
  }`;

/** How strong the northern lights are, 0 to 1: `rise`, the sine of the Sun's height; not through cloud or fog. */
export const auroraAt = (share: number, rise: number, night: number, overcast: number, fog: number): number =>
  share * night * Math.min(1, Math.max(0, (-0.09 - rise) / 0.1)) * Math.max(0, 1 - 1.3 * Math.max(overcast, fog));
