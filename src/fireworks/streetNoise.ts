/**
 * What the sounds of a street are made of, worked out rather than recorded.
 * Each recipe gives way every few thousand samples, so that drawing goes on.
 * Loops come out equally loud (LOOP_RMS), single sounds with the same peak.
 */
export const RATE = 24_000;
export const LOOP_RMS = 0.1, SHOT_PEAK = 0.5;
export type Recipe = Generator<void, Float32Array<ArrayBuffer>>;

function seeded(state: number): () => number {
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
const blank = (seconds: number) => new Float32Array(Math.round(seconds * RATE));
const SLICE = 4_096;

/** Runs a recipe to its end. */
export function finish(recipe: Recipe): Float32Array<ArrayBuffer> { for (;;) { const step = recipe.next(); if (step.done) return step.value; } }

function even(out: Float32Array<ArrayBuffer>, rms = LOOP_RMS): Float32Array<ArrayBuffer> {
  let sum = 0, mean = 0;
  for (const v of out) mean += v / out.length;
  for (const v of out) sum += (v - mean) ** 2;
  const scale = rms / (Math.sqrt(sum / out.length) || 1);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) * scale;
  return out;
}
function peaked(out: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  let most = 0;
  for (const v of out) most = Math.max(most, Math.abs(v));
  // From silence, and to it.
  const rise = Math.min(24, out.length), fall = Math.min(480, out.length);
  for (let i = 0; i < out.length; i++) out[i] *= SHOT_PEAK / (most || 1) * Math.min(1, i / rise, (out.length - 1 - i) / fall);
  return out;
}

/** Noise whose end runs on into its beginning. */
function* seamless(seconds: number, next: () => number): Recipe {
  const out = blank(seconds), n = out.length, over = RATE / 2;
  for (let i = 0; i < RATE / 4; i++) next();
  for (let i = 0; i < n + over; i++) {
    const v = next();
    if (i < n) out[i] = i < over ? v * Math.sin(i / over * Math.PI / 2) : v;
    else out[i - n] += v * Math.cos((i - n) / over * Math.PI / 2);
    if (i % SLICE === 0) yield;
  }
  return even(out);
}
/** Less and less from 60 Hz up, and next to nothing below 30: no loudspeaker has a use for that. */
function brown(random: () => number): () => number { let v = 0, slow = 0; return () => { v = v * 0.985 + (random() * 2 - 1) * 0.06; slow += 0.008 * (v - slow); return v - slow; }; }
function pink(random: () => number): () => number {
  let a = 0, b = 0, c = 0;
  return () => { const w = random() * 2 - 1; a = 0.99765 * a + w * 0.0990460; b = 0.96300 * b + w * 0.2965164; c = 0.57000 * c + w * 1.0526913; return (a + b + c + w * 0.1848) * 0.2; };
}

/** Lays one short sound over a loop, round its end. */
function lay(out: Float32Array, at: number, long: number, sound: (t: number, part: number) => number): void {
  const n = out.length, from = Math.floor(at * RATE), count = Math.floor(long * RATE);
  for (let i = 0; i < count; i++) out[(from + i) % n] += sound(i / RATE, i / count);
}
const TAU = 2 * Math.PI, hump = (part: number) => Math.sin(Math.PI * part) ** 2;

/** An engine at a steady speed: 50 beats a second, no two alike, with some breath of the exhaust. */
function* engine(): Recipe {
  const random = seeded(7), out = blank(4), beats = 200;
  let hiss = 0;
  for (let i = 0; i < beats; i++) {
    const strong = (i % 4 === 0 ? 1.15 : 0.9) + 0.25 * random(), at = (i + 0.10 * random()) / 50;
    lay(out, at, 0.05, (t, part) => { hiss += 0.12 * (random() * 2 - 1 - hiss); return strong * Math.min(1, t * 900) * (1 - part) * (Math.sin(TAU * 74 * t) * Math.exp(-t * 48) + 0.30 * Math.sin(TAU * 163 * t) * Math.exp(-t * 80) + 0.8 * hiss * Math.exp(-t * 60)); });
    if (i % 4 === 0) yield;
  }
  return even(out);
}

/** Drops on stone and tin, and now and then one into a puddle. */
function* drops(): Recipe {
  const random = seeded(11), out = blank(7);
  for (let i = 0; i < 1_500; i++) {
    const loud = 0.1 + random() ** 4, at = random() * 7;
    if (random() < 0.06) { const low = 650 + 900 * random(); lay(out, at, 0.045, (t, part) => 0.55 * loud * hump(Math.sqrt(part)) * Math.sin(TAU * (low * t + low * 9 * t * t))); }
    else { const tone = 1_400 + 3_800 * random(), fade = 260 + 500 * random(); lay(out, at, 0.018, (t, part) => loud * Math.min(1, t * 3_000) * (1 - part) * Math.exp(-t * fade) * (0.45 * Math.sin(TAU * tone * t) + 0.8 * (random() * 2 - 1))); }
    if (i % 40 === 0) yield;
  }
  return even(out);
}

/** Water over stones: many small bubbles, each rising a little in pitch, over a soft rush. */
function* brook(): Recipe {
  const random = seeded(13), out = yield* seamless(8, pink(random));
  for (let i = 0; i < 1_500; i++) {
    const tone = 330 + 1_500 * random() ** 2, loud = 0.16 * (0.15 + random() ** 2) * (500 / (tone + 200));
    lay(out, random() * 8, 0.02 + 0.06 * random(), (t, part) => loud * hump(Math.sqrt(part)) * Math.sin(TAU * (tone * t + tone * 2.2 * t * t)));
    if (i % 24 === 0) yield;
  }
  return even(out);
}

/** Three crickets, each with its own pitch and time. */
function* crickets(): Recipe {
  const random = seeded(17), out = blank(6);
  for (const [tone, chirps, loud] of [[4_150, 13, 1], [4_480, 11, 0.6], [3_870, 8, 0.45]]) for (let i = 0; i < chirps; i++) {
    const at = (i + 0.12 * random()) / chirps * 6;
    for (let k = 0; k < 4; k++) lay(out, at + k * 0.030, 0.021, (t, part) => loud * (0.6 + 0.13 * k) * hump(part) * Math.sin(TAU * tone * (t + k)));
    yield;
  }
  return even(out);
}

/** Talk some way off, by ten people at once: its rise and fall, no words. */
function* murmur(): Recipe {
  const random = seeded(19), out = blank(9);
  for (let voice = 0; voice < 10; voice++) {
    const pitch = voice % 2 ? 105 + 30 * random() : 180 + 45 * random();
    for (let at = random(); at < 9;) {
      // A phrase falls towards its end, then a breath.
      const words = 4 + Math.floor(random() * 9);
      for (let word = 0; word < words && at < 9; word++) {
        const long = 0.11 + 0.15 * random(), f0 = pitch * (1.12 - 0.22 * word / words + 0.10 * (random() - 0.5)), one = 320 + 420 * random(), two = 900 + 1_000 * random(), loud = 0.5 + 0.5 * random();
        let phase = random(), a1 = 0, a2 = 0, b1 = 0, b2 = 0;
        const r1 = Math.exp(-Math.PI * 90 / RATE), r2 = Math.exp(-Math.PI * 130 / RATE), c1 = 2 * r1 * Math.cos(TAU * one / RATE), c2 = 2 * r2 * Math.cos(TAU * two / RATE);
        lay(out, at, long, (_, part) => {
          phase += f0 * (1 + 0.05 * Math.sin(part * 3)) / RATE; phase -= Math.floor(phase);
          const buzz = (phase - 0.5) * 0.04 + (random() - 0.5) * 0.008, a = buzz + c1 * a1 - r1 * r1 * a2, b = buzz + c2 * b1 - r2 * r2 * b2;
          a2 = a1; a1 = a; b2 = b1; b1 = b;
          return loud * hump(part ** 0.7) * (a + 0.35 * b);
        });
        at += long * (0.85 + 0.3 * random());
        yield;
      }
      at += 0.4 + 1.6 * random();
    }
  }
  return even(out);
}

/** Heel, then sole. */
function* step(ground: "dry" | "wet" | "snow", seed: number): Recipe {
  const random = seeded(100 + seed), out = blank(ground === "dry" ? 0.22 : 0.32), gap = 0.055 + 0.02 * random();
  if (ground === "snow") {
    // Crystals giving way under the weight, many at a time.
    for (let i = 0; i < 170; i++) {
      const part = random(), at = 0.24 * part, tone = 900 + 2_600 * random(), loud = (0.2 + random() ** 3) * Math.sin(Math.PI * Math.min(1, part * 1.05) ** 0.6);
      lay(out, at, 0.010, (t, share) => loud * (1 - share) * Math.min(1, t * 2_000) * (0.5 * Math.sin(TAU * tone * t) + 0.6 * (random() * 2 - 1)));
    }
    let low = 0;
    lay(out, 0, 0.2, (_, part) => { low += 0.10 * (random() * 2 - 1 - low); return 1.6 * low * hump(part ** 0.6); });
  } else {
    let soft = 0, scuff = 0;
    const thud = 105 + 35 * random(), tap = 640 + 300 * random();
    lay(out, 0, 0.06, (t, part) => { soft += 0.35 * (random() * 2 - 1 - soft); return (1 - part) * Math.min(1, t * 1_500) * (0.9 * Math.sin(TAU * thud * t) * Math.exp(-t * 55) + 0.45 * Math.sin(TAU * tap * t) * Math.exp(-t * 210) + 1.4 * soft * Math.exp(-t * 170)); });
    lay(out, gap, 0.11, (t, part) => { const w = random() * 2 - 1; scuff += 0.42 * (w - scuff); return (0.60 + 0.20 * random()) * scuff * hump(part ** 0.35) + 0.35 * Math.sin(TAU * thud * 0.8 * t) * Math.exp(-t * 70) * Math.min(1, t * 900) * (1 - part); });
    if (ground === "wet") {
      let last = 0;
      lay(out, gap * 0.6, 0.20, (_, part) => { const w = random() * 2 - 1, bright = w - last; last = w; return 0.20 * bright * hump(part ** 0.4) * (0.6 + 0.4 * random()); });
      for (let i = 0; i < 5; i++) { const tone = 900 + 1_500 * random(); lay(out, 0.05 + 0.2 * random(), 0.02, (t, part) => 0.10 * hump(part) * Math.sin(TAU * tone * (t + 8 * t * t))); }
    }
  }
  yield;
  return peaked(out);
}

/** Notes of a bird: start (s), length (s), pitch from and to (Hz), loudness. */
type Note = readonly [number, number, number, number, number];
function* bird(kind: number, seed: number): Recipe {
  const random = seeded(200 + seed), notes: Note[] = [];
  let at = 0.01;
  if (kind === 0) for (let i = 0, n = 3 + Math.floor(3 * random()); i < n; i++) { const top = 4_300 + 900 * random(); notes.push([at, 0.05, 3_000 + 400 * random(), top, 0.8], [at + 0.045, 0.07, top, 2_900 + 500 * random(), 1]); at += 0.24 + 0.16 * random(); }
  else if (kind === 1) {
    // A blackbird's few slow whistles, and a thin twitter after them.
    let tone = 1_900 + 300 * random();
    for (let i = 0; i < 4; i++) { const next = 1_650 + 1_000 * random(), long = 0.14 + 0.16 * random(); notes.push([at, long, tone, next, 1]); at += long + 0.04 + 0.05 * random(); tone = next * (0.9 + 0.2 * random()); }
    for (let i = 0; i < 5; i++) { notes.push([at, 0.045, 3_600 + 1_500 * random(), 4_200 + 1_300 * random(), 0.25]); at += 0.062; }
  } else for (let i = 0, high = 4_700 + 300 * random(); i < 5; i++) { notes.push([at, 0.10, high, high * 0.98, 0.9], [at + 0.135, 0.13, high * 0.78, high * 0.77, 1]); at += 0.33; }
  const out = blank(at + 0.15);
  for (const [start, long, from, to, loud] of notes) {
    let turn = 0;
    lay(out, start, long, (t, part) => { turn += (from + (to - from) * part + 35 * Math.sin(TAU * 27 * t)) / RATE; return loud * hump(part ** 0.75) * (Math.sin(TAU * turn) + 0.08 * Math.sin(2 * TAU * turn)); });
    yield;
  }
  return peaked(out);
}

/** A struck bell: each partial's pitch, loudness and time to fade (s). */
function* bell(seconds: number, tone: number, partials: ReadonlyArray<readonly [number, number, number]>, soft: number): Recipe {
  const out = blank(seconds);
  for (const [ratio, loud, fade] of partials) for (let i = 0, w = TAU * tone * ratio / RATE; i < out.length; i++) {
    out[i] += loud * Math.sin(w * i) * Math.exp(-i / RATE / fade) * Math.min(1, i / RATE / soft);
    if (i % SLICE === 0) yield;
  }
  return peaked(out);
}
const CHURCH = [[0.5, 0.5, 2.6], [1, 0.8, 1.7], [1.003, 0.4, 1.6], [1.19, 0.6, 1.4], [1.5, 0.25, 1.0], [2, 0.9, 1.1], [2.51, 0.3, 0.6], [3.01, 0.25, 0.45], [4.1, 0.12, 0.25]] as const;
const COW = [[1, 1, 0.22], [1.48, 0.8, 0.16], [2.13, 0.5, 0.11], [2.9, 0.4, 0.07], [4.2, 0.2, 0.04]] as const;

export const STEPS = 4, BIRDS = 6;
const RECIPES = {
  brown: () => seamless(11, brown(seeded(3))), pink: () => seamless(7, pink(seeded(5))),
  engine, drops, brook, crickets, murmur,
  church: () => bell(6, 392, CHURCH, 0.006), cow0: () => bell(0.9, 610, COW, 0.002), cow1: () => bell(0.9, 735, COW, 0.002),
  ...Object.fromEntries((["dry", "wet", "snow"] as const).flatMap((ground) => Array.from({ length: STEPS }, (_, i) => [ground + i, () => step(ground, i)]))),
  ...Object.fromEntries(Array.from({ length: BIRDS }, (_, i) => ["bird" + i, () => bird(i % 3, i)])),
} as Record<string, () => Recipe>;
export const SOUNDS: readonly string[] = Object.keys(RECIPES);

/** The echo of house fronts, both ears, at the context's own rate. */
export function echo(rate: number, seed: number): Float32Array<ArrayBuffer> {
  const random = seeded(seed), out = new Float32Array(Math.round(rate * 0.9));
  let dull = 0;
  // The echo loses its brightness as it goes on.
  for (let i = 0; i < out.length; i++) { const t = i / rate; dull += (0.10 + 0.5 * Math.exp(-t * 7)) * (random() * 2 - 1 - dull); out[i] = t < 0.012 ? 0 : dull * Math.exp(-t * 6.5) * (1 - i / out.length); }
  return out;
}

const made = new Map<string, Float32Array<ArrayBuffer>>(), queue: Array<[string, Recipe]> = [];
let running = false;
function work(): void {
  const until = performance.now() + 4;
  while (queue.length && performance.now() < until) { const [name, recipe] = queue[0], step = recipe.next(); if (step.done) { made.set(name, step.value); queue.shift(); } }
  if (queue.length) setTimeout(work, 12); else running = false;
}
/** The samples of a sound, kept for the next walk; null while they are being made. */
export function samples(name: string): Float32Array<ArrayBuffer> | null {
  const ready = made.get(name);
  if (ready) return ready;
  if (RECIPES[name] && !queue.some(([other]) => other === name)) { queue.push([name, RECIPES[name]()]); if (!running) { running = true; setTimeout(work, 0); } }
  return null;
}
/** The same at once, for tests and for listening to it without a browser. */
export function samplesNow(name: string): Float32Array<ArrayBuffer> {
  let ready = made.get(name);
  if (!ready) made.set(name, ready = finish(RECIPES[name]()));
  return ready;
}
