import type { Season } from "./cityWeather.ts";
import type { Blocked } from "./cityWalk.ts";
import { BIRDS, echo, RATE, samples, STEPS } from "./streetNoise.ts";

/**
 * What one hears on foot in a city, illustrative like its traffic: the town
 * afar, the cars that are really passing, one's own steps, weather, birds.
 * The upper part is plain arithmetic for tests; StreetMix plays it in any
 * audio context, StreetSound in the page.
 */
export interface Scene {
  east: number; north: number; heading: number; /** Metres above the street. */ height: number;
  /** Steps taken so far, with the part of the present one. */
  steps: number;
  night: number; rain: number; snowfall: number; fog: number; wet: number; snow: number; season: Season;
  mountain: boolean; /** There is a church near enough to be heard. */ church: boolean;
  /** Close by. */ people: number; trees: number;
  /** As in cityTraffic.ts. */
  cars: { count: number; places: Float32Array; bodies: Float32Array } | null;
  /** Houses and water. */ solid: Blocked;
}
const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

/** Cars are heard this far; those within the wider reach make the street a busy one. */
const HEAR_M = 95, BUSY_M = 260, FASTEST = 30, SOUND_MPS = 343;
export interface Passing { car: number; /** Metres to it. */ far: number; /** Metres a second. */ speed: number; /** -1 left to 1 right. */ pan: number; /** Its pitch, 1 at rest. */ pitch: number; /** -1 behind to 1 ahead. */ ahead: number }

/** The cars that can be heard, nearest first, and how busy it is around (0 to 1). `before`: their places `seconds` ago. */
export function passingCars(scene: Pick<Scene, "east" | "north" | "heading" | "height" | "cars">, before: Float32Array | null, seconds: number): { near: Passing[]; busy: number } {
  const { cars, east, north, heading, height } = scene, near: Passing[] = [];
  let traffic = 0;
  if (cars) for (let car = 0; car < cars.count; car++) {
    const at = car * 4, dx = cars.places[at] - east, dy = cars.places[at + 1] - north;
    if (Math.abs(dx) > BUSY_M || Math.abs(dy) > BUSY_M) continue;
    const level = Math.hypot(dx, dy), far = Math.max(1.5, Math.hypot(level, height - 1.7));
    traffic += 1 / (1 + (far / 70) ** 2);
    if (far > HEAR_M) continue;
    let vx = 0, vy = 0;
    if (before && seconds > 0) { vx = (cars.places[at] - before[at]) / seconds; vy = (cars.places[at + 1] - before[at + 1]) / seconds; }
    // Put back in somewhere else, not driven there.
    if (Math.hypot(vx, vy) > FASTEST) vx = vy = 0;
    const bearing = Math.atan2(dx, dy) - heading;
    // Right beside one's ear it is on both sides.
    near.push({ car, far, speed: Math.hypot(vx, vy), pan: Math.sin(bearing) * 0.85 * clamp(level / 4), pitch: SOUND_MPS / (SOUND_MPS + (vx * dx + vy * dy) / Math.max(1.5, level)), ahead: Math.cos(bearing) });
  }
  return { near: near.sort((a, b) => a.far - b.far), busy: 1 - Math.exp(-traffic / 6) };
}

/** Which car each voice follows: it stays with one while that is among the nearest; -1 is silent, for one turn before it takes up another. */
export function shareVoices(held: readonly number[], near: readonly Passing[]): number[] {
  const worth = ({ car, far, speed }: Passing) => (4 + speed) / far * (held.includes(car) ? 1.4 : 1);
  const wanted = [...near].sort((a, b) => worth(b) - worth(a)).slice(0, held.length).map(({ car }) => car), next = held.map((car) => wanted.includes(car) ? car : -1), free = wanted.filter((car) => !next.includes(car));
  return next.map((car, i) => car < 0 && held[i] < 0 ? free.shift() ?? -1 : car);
}

/** Whether houses stand between two places. */
export function behindHouses(east: number, north: number, x: number, y: number, solid: Blocked): boolean {
  const far = Math.hypot(x - east, y - north), count = Math.floor(far / 3);
  let walls = 0;
  for (let i = 1; i < count; i++) if (solid(east + (x - east) * i / count, north + (y - north) * i / count) && ++walls > 1) return true;
  return false;
}
/** 0 between houses, 1 in the open. */
export function openness(east: number, north: number, solid: Blocked): number {
  let free = 0;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; let far = 6; while (far < 60 && !solid(east + Math.sin(a) * far, north + Math.cos(a) * far)) far += 6; free += far / 60; }
  return clamp((free / 12 - 0.35) / 0.55);
}

export interface CarLevels { tyre: number; engine: number; tone: number; rate: number }
/** How a passing car sounds: hiss of the tyres with its speed, more on a wet street; the engine. */
export function carLevels({ far, speed, pitch, ahead }: Passing, high: number, hidden: boolean, { wet, snow, mountain }: Pick<Scene, "wet" | "snow" | "mountain">): CarLevels {
  const heavy = high > 2.6 ? 1.7 : high > 1.9 ? 1.25 : 1, near = 5 / (far + 2) * clamp((HEAR_M - far) / 30) * (hidden ? 0.22 : 1), roll = clamp(speed / 12, 0, 1.4) ** 1.4;
  return {
    tyre: near * roll * (0.55 + 0.55 * wet) * (1 - 0.6 * snow) * heavy ** 0.5,
    // The village has only small electric ones.
    engine: near * heavy * (0.20 + 0.45 * roll) * (mountain ? 0.12 : 1),
    tone: (800 + 1_900 * wet * (1 - snow) + 350 * roll) * (hidden ? 0.4 : 0.85 + 0.15 * ahead) * (1 - 0.3 * far / HEAR_M) * pitch,
    rate: (0.62 + 0.85 * clamp(speed / 14)) / heavy ** 0.6 * pitch,
  };
}

/** When feet come down between now and `ahead` seconds on: seconds from now. `done`: steps already heard; a foot is down halfway through each step. */
export function footfalls(steps: number, pace: number, done: number, ahead: number): { at: number[]; done: number } {
  const at: number[] = [];
  // Never a whole row of them after a pause.
  done = Math.max(done, Math.ceil(steps - 0.5) - 1);
  if (pace > 0.4) while (done < steps - 0.5 + pace * ahead) { at.push(Math.max(0, (done + 0.5 - steps) / pace)); done++; }
  return { at, done };
}

/** A slow, never repeating rise and fall, -1 to 1. */
export const wander = (time: number, own: number): number => 0.45 * Math.sin(time * 0.31 + own) + 0.33 * Math.sin(time * 0.117 + own * 2.3) + 0.22 * Math.sin(time * 0.73 + own * 4.1);

export const LAYERS = ["rumble", "hum", "wind", "rain", "drops", "brook", "crickets", "murmur"] as const;
export type Layer = typeof LAYERS[number];
export interface Levels { layers: Record<Layer, number>; /** Hz: where the muffling begins. */ clear: number; /** Pitch of the wind (Hz). */ gust: number; /** How often a second. */ birds: number; cows: number; bells: number }

/** What a place sounds like at a time (s). */
export function sceneLevels(scene: Pick<Scene, "night" | "rain" | "snowfall" | "fog" | "snow" | "season" | "mountain" | "church" | "people" | "trees" | "height">, busy: number, open: number, time: number): Levels {
  const { night, rain, snowfall, fog, snow, season, mountain, people, trees } = scene, day = 1 - night, hush = 1 - 0.5 * snow, near = 1 / (1 + Math.max(0, scene.height - 2) / 60), dry = clamp(1 - rain * 4);
  const town = mountain ? 0.04 : (0.5 + 0.5 * day) * (0.3 + 0.7 * busy) * hush, blow = 1 + 0.55 * wander(time, 1);
  const warm = season === "summer" ? 1 : season === "spring" ? 0.9 : 0, leafy = clamp(trees / 6);
  return {
    layers: {
      rumble: 0.40 * town * (1 + 0.18 * wander(time, 2)),
      hum: 0.17 * town * (1 + 0.22 * wander(time, 3)),
      wind: ((mountain ? 0.24 : 0.012 + 0.07 * open) + 0.09 * fog * (0.4 + 0.6 * open) + 0.07 * snowfall + 0.05 * rain) * blow,
      rain: 0.27 * rain ** 0.7 * near, drops: 0.12 * rain * near,
      brook: mountain ? 0.11 * (season === "winter" ? 0.45 : 1) * hush : 0,
      crickets: season === "summer" ? 0.035 * clamp((night - 0.35) / 0.4) * dry * leafy * near : 0,
      murmur: 0.045 * clamp((people - 3) / 9) * (1 - 0.5 * rain) * near,
    },
    clear: 16_000 * (1 - 0.72 * snow) * (1 - 0.25 * fog), gust: 380 + 170 * wander(time, 1) + (mountain ? 60 : 0),
    birds: 0.22 * clamp((day - 0.4) / 0.5) * dry * leafy * (warm || (season === "autumn" ? 0.25 : 0)) * (1 - snow),
    // On the meadows from spring to autumn, not in snow or by night.
    cows: mountain && season !== "winter" ? 0.30 * clamp((day - 0.3) / 0.4) * (1 - snow) * (1 - 0.7 * rain) : 0,
    bells: scene.church && night < 0.9 ? 1 / 240 : 0,
  };
}

const VOICES = 5, LOOKAHEAD_S = 0.04;
/** Buffer, filter and quality of each layer; its frequency (Hz). */
const TIMBRE: Record<Layer, readonly [string, BiquadFilterType, number, number]> = {
  rumble: ["brown", "lowpass", 260, 0.4], hum: ["pink", "bandpass", 620, 0.45], wind: ["pink", "bandpass", 420, 0.9], rain: ["pink", "highpass", 900, 0.3],
  drops: ["drops", "highpass", 500, 0.5], brook: ["brook", "bandpass", 900, 0.4], crickets: ["crickets", "lowpass", 5_500, 0.4], murmur: ["murmur", "lowpass", 1_300, 0.4],
};
interface Loop { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; quiet: number }
interface Voice { tyre: AudioBufferSourceNode; engine: AudioBufferSourceNode; filter: BiquadFilterNode; hiss: GainNode; hum: GainNode; pan: StereoPannerNode; fresh: boolean }

/** The sounds of a scene in an audio context; `tick` it several times a second. */
export class StreetMix {
  /** 0 is silent. */
  readonly volume: GainNode;
  private readonly context: BaseAudioContext;
  private readonly find: (name: string) => Float32Array<ArrayBuffer> | null;
  private readonly random: () => number;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly world: BiquadFilterNode;
  private readonly close: GainNode;
  private readonly room: GainNode;
  private readonly loops = new Map<Layer, Loop>();
  private readonly voices: Voice[] = [];
  private held: number[] = Array(VOICES).fill(-1);
  private before: Float32Array | null = null;
  private last = -1;
  private stepped = { steps: -1, done: 0, pace: 0 };
  private busy = -1;
  private open = 0.3;
  private bellAt = 0;
  private birdAfter = 0;

  constructor(context: BaseAudioContext, find: (name: string) => Float32Array<ArrayBuffer> | null = samples, random: () => number = Math.random) {
    this.context = context; this.find = find; this.random = random;
    const limit = context.createDynamicsCompressor(), end = context.createGain();
    limit.threshold.value = -16; limit.knee.value = 8; limit.ratio.value = 14; limit.attack.value = 0.003; limit.release.value = 0.22;
    end.gain.value = 0.62;
    this.volume = context.createGain(); this.volume.gain.value = 0;
    this.close = context.createGain();
    this.world = context.createBiquadFilter(); this.world.type = "lowpass"; this.world.Q.value = 0.3; this.world.frequency.value = 16_000;
    const house = context.createConvolver(), walls = context.createBuffer(2, Math.round(context.sampleRate * 0.9), context.sampleRate);
    for (const ear of [0, 1]) walls.copyToChannel(echo(context.sampleRate, 31 + ear), ear);
    house.buffer = walls;
    this.room = context.createGain(); this.room.gain.value = 0.3;
    this.world.connect(this.close); this.room.connect(house).connect(this.close); this.close.connect(this.volume).connect(limit).connect(end).connect(context.destination);
  }

  private buffer(name: string, wide = false): AudioBuffer | null {
    const known = this.buffers.get(name);
    if (known) return known;
    const data = this.find(name);
    if (!data) return null;
    const buffer = this.context.createBuffer(wide ? 2 : 1, data.length, RATE);
    buffer.copyToChannel(data, 0);
    // The other ear hears another part of the loop: wide, for nothing.
    if (wide) { const half = data.length >> 1; buffer.copyToChannel(data.slice(half), 1); buffer.copyToChannel(data.slice(0, half), 1, data.length - half); }
    this.buffers.set(name, buffer);
    return buffer;
  }

  private loop(buffer: AudioBuffer, at: number, to: AudioNode): AudioBufferSourceNode {
    const source = this.context.createBufferSource();
    source.buffer = buffer; source.loop = true; source.connect(to);
    source.start(at, this.random() * buffer.duration);
    return source;
  }

  private layer(name: Layer, level: number, at: number, tone?: number): void {
    const { context } = this;
    let loop = this.loops.get(name);
    if (!loop) {
      if (level < 0.001) return;
      const [sound, type, frequency, quality] = TIMBRE[name], buffer = this.buffer(sound, true);
      if (!buffer) return;
      const filter = context.createBiquadFilter(), gain = context.createGain();
      filter.type = type; filter.frequency.value = tone ?? frequency; filter.Q.value = quality; gain.gain.value = 0;
      filter.connect(gain).connect(this.world);
      this.loops.set(name, loop = { source: this.loop(buffer, at, filter), filter, gain, quiet: at });
    }
    loop.gain.gain.setTargetAtTime(level, at, 0.7);
    if (tone) loop.filter.frequency.setTargetAtTime(tone, at, 0.7);
    if (level >= 0.001) loop.quiet = at;
    else if (at - loop.quiet > 8) { loop.source.stop(at); loop.gain.disconnect(); this.loops.delete(name); }
  }

  private voice(at: number): Voice | null {
    const { context } = this, noise = this.buffer("pink", true), beat = this.buffer("engine", true);
    if (!noise || !beat) return null;
    const filter = context.createBiquadFilter(), hiss = context.createGain(), hum = context.createGain(), pan = context.createStereoPanner();
    filter.type = "bandpass"; filter.Q.value = 0.45; hiss.gain.value = hum.gain.value = 0;
    filter.connect(hiss).connect(pan); hum.connect(pan); pan.connect(this.world);
    return { tyre: this.loop(noise, at, filter), engine: this.loop(beat, at, hum), filter, hiss, hum, pan, fresh: true };
  }

  /** One sound by itself. */
  private shot(name: string, at: number, { level, pan = 0, rate = 1, room = 0, own = false }: { level: number; pan?: number; rate?: number; /** Share of echo. */ room?: number; /** One's own: no weather dulls it. */ own?: boolean }): void {
    const { context } = this, buffer = this.buffer(name);
    if (!buffer) return;
    const source = context.createBufferSource(), gain = context.createGain(), side = context.createStereoPanner();
    source.buffer = buffer; source.playbackRate.value = rate; gain.gain.value = level; side.pan.value = pan;
    source.connect(gain).connect(side).connect(own ? this.close : this.world);
    let send: GainNode | null = null;
    if (room) { send = context.createGain(); send.gain.value = room; side.connect(send).connect(this.room); }
    source.onended = () => { side.disconnect(); send?.disconnect(); };
    source.start(at);
  }

  /** The scene at the context's time `now`; the next call comes in about `gap` seconds. */
  tick(now: number, scene: Scene, gap: number): void {
    const at = now + 0.005, seconds = this.last < 0 ? 0 : now - this.last, { random } = this, first = this.last < 0;
    this.last = now;
    const { near, busy } = passingCars(scene, this.before, seconds), { cars } = scene;
    if (cars) { if (this.before?.length !== cars.places.length) this.before = cars.places.slice(); else this.before.set(cars.places); }
    this.busy = this.busy < 0 ? busy : this.busy + (busy - this.busy) * Math.min(1, seconds / 3);
    this.open += (openness(scene.east, scene.north, scene.solid) - this.open) * Math.min(1, seconds / 1.5);
    const levels = sceneLevels(scene, this.busy, this.open, now);
    for (const name of LAYERS) this.layer(name, levels.layers[name], at, name === "wind" ? levels.gust : undefined);
    this.world.frequency.setTargetAtTime(Math.min(levels.clear, this.context.sampleRate * 0.45), at, 0.7);
    this.room.gain.setTargetAtTime(0.42 * (1 - 0.7 * this.open) * (1 - 0.7 * scene.snow), at, 0.7);
    this.drive(scene, near, at);
    this.walk(scene, seconds, now, gap);
    if (first) { this.bellAt = now + 25 + 60 * random(); return; }
    // Birds here and there, one after another.
    if (now > this.birdAfter && random() < levels.birds * seconds) {
      const name = "bird" + Math.floor(random() * BIRDS);
      this.shot(name, at + 0.1 * random(), { level: 0.035 + 0.075 * random(), pan: 1.6 * random() - 0.8, rate: 0.93 + 0.14 * random(), room: 0.9 });
      this.birdAfter = now + 1.2;
    }
    // A few clanks of one cow at a time.
    if (random() < levels.cows * seconds) {
      const name = random() < 0.5 ? "cow0" : "cow1", pan = 1.7 * random() - 0.85, rate = 0.9 + 0.25 * random(), level = 0.02 + 0.05 * random() ** 2;
      for (let i = 0, t = 0, n = 2 + Math.floor(4 * random()); i < n; i++, t += 0.18 + 0.4 * random()) this.shot(name, at + t, { level: level * (0.5 + 0.5 * random()), pan, rate, room: 0.5 });
    }
    if (levels.bells && now > this.bellAt) {
      const pan = 1.2 * random() - 0.6;
      for (let i = 0, n = 3 + Math.floor(3 * random()); i < n; i++) this.shot("church", at + i * 2.3, { level: 0.055, pan, room: 0.8 });
      this.bellAt = now + 150 + 300 * random();
    }
    // Made ready before they are needed.
    if (levels.birds) this.find("bird0"); if (levels.cows) this.find("cow0"); if (levels.bells) this.find("church");
  }

  private drive(scene: Scene, near: readonly Passing[], at: number): void {
    if (!this.voices.length) { if (!scene.cars?.count) return; for (let i = 0; i < VOICES; i++) { const voice = this.voice(at); if (!voice) return; this.voices.push(voice); } }
    this.held = shareVoices(this.held, near);
    this.voices.forEach((voice, i) => {
      const passing = near.find(({ car }) => car === this.held[i]);
      if (!passing) { for (const { gain } of [voice.hiss, voice.hum]) gain.setTargetAtTime(0, at, 0.03); voice.fresh = true; return; }
      const { places, bodies } = scene.cars!, { car, pan } = passing, { tyre, engine, tone, rate } = carLevels(passing, bodies[car * 4 + 2], behindHouses(scene.east, scene.north, places[car * 4], places[car * 4 + 1], scene.solid), scene);
      // Silent still: at once to where the new one is.
      const ease = voice.fresh ? 0.004 : 0.09;
      voice.pan.pan.setTargetAtTime(pan, at, ease);
      voice.filter.frequency.setTargetAtTime(tone, at, ease);
      voice.engine.playbackRate.setTargetAtTime(rate * (0.94 + 0.12 * (car * 0.618 % 1)), at, voice.fresh ? 0.004 : 0.16);
      voice.tyre.playbackRate.setTargetAtTime(passing.pitch, at, ease);
      voice.hiss.gain.setTargetAtTime(1.15 * tyre, at, 0.11);
      voice.hum.gain.setTargetAtTime(0.75 * engine, at, 0.11);
      voice.fresh = false;
    });
  }

  private walk(scene: Scene, seconds: number, now: number, gap: number): void {
    const { stepped, random } = this;
    if (stepped.steps < 0 || scene.height > 6) { this.stepped = { steps: scene.steps, done: 0, pace: 0 }; return; }
    const pace = seconds > 0 ? (scene.steps - stepped.steps) / seconds : 0;
    // Even though frames come unevenly; at a halt at once.
    stepped.pace = pace < 0.4 ? pace : stepped.pace < 0.4 ? pace : stepped.pace + (pace - stepped.pace) * 0.5;
    stepped.steps = scene.steps;
    const { at, done } = footfalls(scene.steps, stepped.pace, stepped.done, gap + LOOKAHEAD_S);
    stepped.done = done;
    const ground = scene.snow > 0.3 ? "snow" : scene.wet > 0.35 ? "wet" : "dry", firm = 0.75 + 0.25 * clamp(stepped.pace - 1.5);
    at.forEach((after, i) => this.shot(ground + Math.floor(random() * STEPS), now + LOOKAHEAD_S + after, { level: (ground === "snow" ? 0.17 : 0.30) * firm * (0.8 + 0.35 * random()), pan: (done - at.length + i) % 2 ? 0.09 : -0.09, rate: 0.93 + 0.14 * random(), room: ground === "snow" ? 0.1 : 0.35, own: true }));
  }
}

const TICK_MS = 125, KEY = "terrascope-street-sound";
/** Whether this browser can play it at all. */
export const canSound = (): boolean => typeof window !== "undefined" && "AudioContext" in window;
/** On, unless the visitor has turned it off. */
export function soundWanted(): boolean { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } }
export function rememberSound(on: boolean): void { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* storage blocked */ } }

/** The sound of one walk. Made in the click that starts it, or browsers keep it silent. */
export class StreetSound {
  private readonly scene: () => Scene | null;
  private context: AudioContext | null = null;
  private mix: StreetMix | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private on: boolean;
  private closed = false;

  /** `scene`: asked for several times a second; null while there is nothing to hear. */
  constructor(scene: () => Scene | null, on: boolean) {
    this.scene = scene; this.on = on;
    document.addEventListener("visibilitychange", this.settle);
    // Kept waiting by the browser until the next touch.
    for (const name of ["pointerup", "keydown"] as const) window.addEventListener(name, this.nudge, true);
    this.settle();
  }

  set(on: boolean): void { this.on = on; this.settle(); }

  private readonly nudge = (): void => { if (this.context && this.context.state !== "running" && this.on && !document.hidden) this.context.resume().catch(() => undefined); };

  private readonly settle = (): void => {
    if (this.closed) return;
    globalThis.clearTimeout(this.rest);
    if (this.on && !document.hidden) {
      if (!this.context && canSound()) try { this.context = new AudioContext({ latencyHint: "balanced" }); this.mix = new StreetMix(this.context); } catch (error) { console.warn("No street sound.", error); }
      if (!this.context || !this.mix) return;
      this.nudge();
      this.fade(1, 0.35);
      this.timer ??= setInterval(this.tick, TICK_MS);
    } else if (this.context) {
      this.fade(0, 0.05);
      this.rest = setTimeout(() => { this.halt(); this.context?.suspend().catch(() => undefined); }, 350);
    }
  };

  private readonly tick = (): void => {
    const { context, mix } = this, scene = context?.state === "running" ? this.scene() : null;
    if (context && mix && scene) mix.tick(context.currentTime, scene, TICK_MS / 1000);
  };
  private fade(to: number, ease: number): void { const { context, mix } = this; if (context && mix) { mix.volume.gain.cancelScheduledValues(context.currentTime); mix.volume.gain.setTargetAtTime(to, context.currentTime, ease); } }
  private halt(): void { globalThis.clearInterval(this.timer); this.timer = undefined; }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    globalThis.clearTimeout(this.rest);
    this.halt();
    document.removeEventListener("visibilitychange", this.settle);
    for (const name of ["pointerup", "keydown"] as const) window.removeEventListener(name, this.nudge, true);
    const { context } = this;
    if (!context) return;
    this.fade(0, 0.15);
    setTimeout(() => void context.close().catch(() => undefined), 900);
  }
}
