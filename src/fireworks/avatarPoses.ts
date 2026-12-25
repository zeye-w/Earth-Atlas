/** What people do, in the order of the clips in public/data/people (scripts/people/build.mjs). */
export const CLIP = { WALK: 0, IDLE: 1, UMBRELLA: 2, SIT: 3, SIT_LOOK: 4, TALK: 5, LISTEN: 6, PHONE: 7, LOOK: 8 } as const;
export const CLIPS = Object.keys(CLIP).length;
/** Lengths in metres, times in seconds, places in people.bin as [byte, count]. */
export interface AvatarInfo {
  name: string; /** Met most in East Asia. */ east?: boolean; /** 0 for women, 1 for men: whose motion they take. */ sex: 0 | 1; /** Metres walked in one round of the walk. */ stride: number;
  /** The hand that holds an umbrella. */ hand: [number, number, number];
  /** The lowest sole in each clip. */ low: number[]; vertices: [number, number]; near: [number, number]; far: [number, number]; /** Per bone: its place on its parent in centimetres, and three rows that take corners to it. */ skeleton: number;
}
export interface AvatarList { bones: number; /** Per bone, 0 being the root and 1 the first bone. */ parents: number[]; /** Of all clips together. */ frames: number; span: number; clips: Array<{ name: string; from: number; frames: number; /** Women's and men's. */ seconds: [number, number] }>; /** Women's and men's, byte. */ motion: [number, number]; people: AvatarInfo[] }

/** Numbers as half floats. */
export function halves(values: Float32Array): Uint16Array {
  const bits = new Uint32Array(values.buffer, values.byteOffset, values.length), out = new Uint16Array(values.length);
  for (let i = 0; i < bits.length; i++) { const x = bits[i], sign = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112; out[i] = e <= 0 ? sign : e >= 31 ? sign | 0x7bff : sign | e << 10 | x >>> 13 & 1023; }
  return out;
}

/** Three rows of a matrix per bone and frame, as half floats: the turns of all women or men, on this one's own bones. */
export function poseRows({ bones, parents, frames, clips, motion }: AvatarList, { sex, skeleton, low }: AvatarInfo, bin: ArrayBuffer): Uint16Array {
  const size = 4 + (bones + 1) * 4, turns = new Int16Array(bin, motion[sex], frames * size), rest = new Float32Array(bin, skeleton, bones * 15), out = new Float32Array(frames * bones * 12), world = new Float64Array((bones + 1) * 12);
  let clip = 0;
  for (let frame = 0; frame < frames; frame++) {
    if (frame >= clips[clip].from + clips[clip].frames) clip++;
    const start = frame * size, down = low[clip];
    for (let node = 0; node <= bones; node++) {
      const q = start + 4 + node * 4, scale = 1 / Math.sqrt(turns[q] ** 2 + turns[q + 1] ** 2 + turns[q + 2] ** 2 + turns[q + 3] ** 2), x = turns[q] * scale, y = turns[q + 1] * scale, z = turns[q + 2] * scale, w = turns[q + 3] * scale, to = node * 12;
      const a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - z * w), c = 2 * (x * z + y * w), d = 2 * (x * y + z * w), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z - x * w), g = 2 * (x * z - y * w), h = 2 * (y * z + x * w), i = 1 - 2 * (x * x + y * y);
      if (!node) {
        // Turned and in metres: x to the right, y ahead, z up.
        world.set([-a, -b, -c, -turns[start] / 1000, g, h, i, turns[start + 2] / 1000, d, e, f, turns[start + 1] / 1000 - down]);
        continue;
      }
      const at = (node - 1) * 15, px = rest[at] / 100, py = rest[at + 1] / 100, pz = rest[at + 2] / 100, parent = parents[node - 1] * 12;
      for (let row = 0; row < 12; row += 4) {
        const k = world[parent + row], l = world[parent + row + 1], m = world[parent + row + 2];
        const r = world[to + row] = k * a + l * d + m * g, s = world[to + row + 1] = k * b + l * e + m * h, t = world[to + row + 2] = k * c + l * f + m * i, u = world[to + row + 3] = k * px + l * py + m * pz + world[parent + row + 3];
        const o = (frame * bones + node - 1) * 12 + row;
        // What takes corners to the bone is in centimetres.
        for (let column = 0; column < 4; column++) out[o + column] = (r * rest[at + 3 + column] + s * rest[at + 7 + column] + t * rest[at + 11 + column]) / 100 + (column === 3 ? u : 0);
      }
    }
  }
  return halves(out);
}
