import { CLIP } from "./avatarPoses.ts";

/** What people keep to when they do not walk: a seat, or a place from streetPlaces.ts, whose size says what goes on there. */
export type Haunt = "bench" | "cafe" | "folk";
export const FOLK = { GROUP: 0, PHONE: 1, WINDOW: 2 } as const;
/** Numbers per person: x, y, sine and cosine of the heading, height of the ground, model, clip, who it is, size, how far through the clip, and from how far they are seen. */
export const SETTLED = 11;
/** How far behind the middle of a bench, and from that of a café table, they sit. */
const BENCH_BACK_M = 0.06, CHAIR_M = 0.72;

const part = (own: number, by: number) => own * by % 1;
/** Which model somebody is, `picks` holding those most met more often. */
export const modelOf = (who: number, picks: readonly number[]): number => picks[Math.floor(who * 97 % 1 * picks.length)];

/**
 * Adds to `out` who is at one place: the same ones each time, as its `own`
 * number says. In rain only those under an awning stay; at night fewer sit out.
 * `busy`, 0 to 1: how many of the places are taken.
 */
export function settle(haunt: Haunt, x: number, y: number, heading: number, kind: number, own: number, z: number, reach: number, picks: readonly number[], rain: boolean, late: boolean, out: number[], busy = 1): void {
  if (part(own, 97.3) > busy) return;
  const sin = Math.sin(heading), cos = Math.cos(heading), draw = part(own, 37);
  let last = -1;
  // To the right, ahead, and the way they face, seen from the place.
  const put = (n: number, right: number, ahead: number, turn: number, clip: number, size?: number) => {
    const who = (part(own, 7.13) + n * 0.377) % 1;
    let model = modelOf(who, picks);
    // Nobody sits or talks with a double.
    if (model === last) model = picks.find((other) => other !== last) ?? model;
    last = model;
    out.push(x + cos * right + sin * ahead, y - sin * right + cos * ahead, Math.sin(heading + turn), Math.cos(heading + turn), z, model, clip, who, size ?? 0.93 + 0.12 * part(who, 131), part(who, 13), reach);
  };
  const seat = (n: number) => part(own, 53 + n * 18) < 0.5 ? CLIP.SIT : CLIP.SIT_LOOK;
  if (haunt === "folk") {
    // A few of the places only: a street is not a fair.
    if (part(own, 43) > (kind === FOLK.GROUP ? 0.25 : 0.5)) return;
    if (kind === FOLK.PHONE) put(0, 0, 0, 0.8 * (draw - 0.5), CLIP.PHONE);
    else if (kind === FOLK.WINDOW) put(0, 0, 0, 0.3 * (draw - 0.5), CLIP.LOOK);
    else if (!rain) {
      const count = draw < 0.12 ? 3 : 2, far = count > 2 ? 0.62 : 0.48;
      for (let n = 0; n < count; n++) { const turn = (part(own, 11) + n / count) * 2 * Math.PI; put(n, Math.sin(turn) * far, Math.cos(turn) * far, turn + Math.PI + 0.3 * (part(own, 29 + n * 6) - 0.5), n ? CLIP.LISTEN : CLIP.TALK); }
    }
    return;
  }
  if (rain || late && part(own, 71) > 0.35) return;
  // Two, one on either side, or nobody; all of one size, as the seats are.
  const both = draw < 0.18, side = part(own, 17) < 0.5 ? -1 : 1;
  if (draw > 0.36) return;
  if (haunt === "bench") { put(0, side * 0.42, -BENCH_BACK_M, 0, seat(0), 1); if (both) put(1, -side * 0.42, -BENCH_BACK_M, 0, seat(1), 1); return; }
  put(0, side * CHAIR_M, 0, -side * Math.PI / 2, seat(0), 1);
  if (both) put(1, -side * CHAIR_M, 0, side * Math.PI / 2, seat(1), 1);
}
