import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CLIP, halves, poseRows } from "../src/fireworks/avatarPoses.ts";
import { checkAvatars } from "../src/fireworks/avatars.ts";
import { roadCheck } from "../src/fireworks/cityFurniture.ts";
import { checkPlan } from "../src/fireworks/cityPlan.ts";
import { buildNet } from "../src/fireworks/cityTraffic.ts";
import { blockedLookup } from "../src/fireworks/cityWalk.ts";
import { PassersBy } from "../src/fireworks/passersBy.ts";
import { FOLK, settle, SETTLED } from "../src/fireworks/settled.ts";
import { bench, cafe } from "../src/fireworks/streetModels.ts";
import { streetSet, THING } from "../src/fireworks/streetPlaces.ts";
import { walkGrid } from "../src/fireworks/walkGrid.ts";

const at = (name) => new URL("../public/data/people/" + name, import.meta.url), file = readFileSync(at("people.bin")), bin = file.buffer.slice(file.byteOffset, file.byteOffset + file.length), list = checkAvatars(JSON.parse(readFileSync(at("people.json"))), file.length);
const number = (h) => (h & 0x8000 ? -1 : 1) * (h & 0x7c00 ? (1 + (h & 1023) / 1024) * 2 ** ((h >> 10 & 31) - 15) : 0);
/** Corners in one frame, each with its bone. */
function corners(person, rows, frame, step = 5) {
  const out = [], [from, count] = person.vertices;
  for (let i = 0; i < count; i += step) {
    const o = from + i * 24, p = [0, 1, 2].map((k) => file.readInt16LE(o + k * 2) / 32767 * list.span), sum = [0, 0, 0];
    for (let k = 0; k < 4; k++) { const weight = file[o + 20 + k] / 255, row = (frame * list.bones + file[o + 16 + k]) * 12; for (let r = 0; r < 3; r++) sum[r] += weight * (number(rows[row + r * 4]) * p[0] + number(rows[row + r * 4 + 1]) * p[1] + number(rows[row + r * 4 + 2]) * p[2] + number(rows[row + r * 4 + 3])); }
    out.push({ p: sum, bone: file[o + 16], phone: file.readInt16LE(o + 6) > 0 });
  }
  return out;
}
/** Everybody about in part of a city: haunt, its own row, and those there. */
function folk(id, rain = false, late = false, picks = [0, 1, 2, 3, 4, 5]) {
  const plan = checkPlan(JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url)))), set = streetSet(plan, 1_200), all = [];
  for (const haunt of ["bench", "cafe", "folk"]) for (let i = 0; i < set[haunt].length; i += THING) { const [x, y, heading, kind, own] = set[haunt].subarray(i, i + THING), out = []; settle(haunt, x, y, heading, kind, own, 0, 100, picks, rain, late, out); all.push({ haunt, x, y, heading, kind, out }); }
  return { plan, all, people: all.reduce((sum, { out }) => sum + out.length / SETTLED, 0) };
}

test("half floats", () => { const values = [0, 1, -1, 0.5, 1.75, -0.003, 12.5], back = [...halves(Float32Array.from(values))].map(number); values.forEach((v, i) => assert.ok(Math.abs(v - back[i]) <= Math.abs(v) / 1000)); });

test("whoever stands is on the ground, whoever sits is on the seat, and no clip jumps", () => {
  const top = (shape, wide) => { let high = 0; for (let i = 0; i < shape.vertices.length; i += 9) if (Math.abs(shape.vertices[i + 1]) < 0.3 && Math.abs(shape.vertices[i]) > wide && shape.vertices[i + 2] < 0.5) high = Math.max(high, shape.vertices[i + 2]); return high; };
  for (const seat of [top(bench(), 0.1), top(cafe(), 0.4)]) assert.ok(Math.abs(seat - 0.467) < 0.01, String(seat));
  assert.equal(list.clips.reduce((sum, { from, frames }) => { assert.equal(from, sum); return sum + frames; }, 0), list.frames);
  for (const person of list.people) {
    const rows = poseRows(list, person, bin);
    for (const [clip, { from, frames, seconds }] of list.clips.entries()) {
      assert.ok(seconds[person.sex] > 1 && seconds[person.sex] < 10);
      const all = corners(person, rows, from), soles = all.filter(({ bone, phone }) => !phone && (bone === 12 || bone === 13 || bone === 20 || bone === 21)), low = Math.min(...soles.map(({ p }) => p[2])), high = Math.max(...all.map(({ p }) => p[2]));
      assert.ok(low > -0.02 && low < 0.05, `${person.name} ${clip} ${low}`);
      const sits = clip === CLIP.SIT || clip === CLIP.SIT_LOOK;
      assert.ok(sits ? high > 1.15 && high < 1.55 : high > 1.55 && high < 1.98, `${person.name} ${clip} ${high}`);
      // The thighs' joints: a hand's breadth above a seat.
      if (sits) { const thighs = all.filter(({ bone, p }) => (bone === 0 || bone === 10 || bone === 18) && Math.abs(p[1]) < 0.1).map(({ p }) => p[2]), middle = thighs.reduce((a, b) => a + b) / thighs.length; assert.ok(middle > 0.5 && middle < 0.72, `${person.name} ${middle}`); }
      // From one frame to the next, and from the last to the first.
      const steps = Array.from({ length: frames }, (_, f) => { let most = 0; for (let bone = 0; bone < list.bones; bone++) for (const k of [3, 7, 11]) { const [a, b] = [f, (f + 1) % frames].map((g) => number(rows[((from + g) * list.bones + bone) * 12 + k])); most = Math.max(most, Math.abs(a - b)); } return most; });
      assert.ok(steps.at(-1) <= Math.max(...steps.slice(0, -1)) * 1.3 + 0.01, `${person.name} ${clip} ${steps.at(-1)}`);
    }
    const phone = corners(person, rows, list.clips[CLIP.PHONE].from, 1).filter((corner) => corner.phone);
    assert.ok(phone.length === 24 && phone.every(({ p }) => p[2] > 1 && p[2] < 1.85), person.name);
  }
  assert.ok(list.people.filter(({ east }) => east).length >= 6);
});

for (const id of ["paris", "shanghai", "tokyo"]) test(`people sit, talk and look about in ${id}: always the same, apart from one another, and off the road`, () => {
  const { plan, all, people } = folk(id), onRoad = roadCheck(plan, 1_300), { bits, half, cell } = walkGrid(plan), blocked = blockedLookup(bits, half, cell), seen = new Set();
  assert.deepEqual(folk(id).all.map(({ out }) => out), all.map(({ out }) => out));
  let roads = 0, houses = 0;
  for (const { haunt, x, y, heading, kind, out } of all) {
    assert.ok(out.length % SETTLED === 0 && out.every(Number.isFinite) && out.length <= SETTLED * 3);
    for (let i = 0; i < out.length; i += SETTLED) {
      const [px, py, sin, cos, , model, clip, , size] = out.slice(i, i + SETTLED);
      seen.add(clip);
      if (onRoad(px, py, 0)) roads++;
      // The cell of a wall reaches out before it.
      if ([[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].every(([a, b]) => blocked(px + a, py + b))) houses++;
      assert.ok(Number.isInteger(model) && model < 6 && size > 0.92 && size < 1.06);
      if (haunt === "bench") assert.ok(sin * Math.sin(heading) + cos * Math.cos(heading) > 0.999);
      // Towards the table, or the middle of the group.
      if (haunt === "cafe" || haunt === "folk" && kind === FOLK.GROUP) assert.ok((sin * (x - px) + cos * (y - py)) / Math.hypot(x - px, y - py) > 0.95);
      for (let j = 0; j < i; j += SETTLED) { assert.ok(Math.hypot(px - out[j], py - out[j + 1]) > 0.75); if (j === i - SETTLED) assert.notEqual(model, out[j + 5]); }
    }
  }
  assert.ok(people > 60 && roads < people * 0.005 && houses < people * 0.005, `${people} ${roads} ${houses}`);
  assert.equal(seen.size, 6);
});

test("in rain nobody sits out or stands without a roof, at night fewer do", () => {
  const day = folk("paris"), night = folk("paris", false, true), rain = folk("paris", true);
  assert.ok(night.people < day.people * 0.75 && rain.people < day.people * 0.4 && rain.people > 0);
  assert.ok(rain.all.every(({ haunt, kind, out }) => !out.length || haunt === "folk" && kind !== FOLK.GROUP));
  // One model alone will do.
  assert.ok(folk("paris", false, false, [0]).people === day.people);
});

test("passers-by walk round those who stand", () => {
  const plan = { unit: 1, roads: [[3, 2, [0, -500, 0, 1000]]], ground: undefined }, people = new PassersBy(buildNet(plan, 600), 30, () => false, 0, 0), settled = [];
  for (const side of [-1, 1]) for (let y = -100; y <= 100; y += 20) settled.push(side * 6.5, y, ...new Array(SETTLED - 2).fill(0));
  people.settled = settled;
  let close = 0, seen = 0;
  for (let step = 0; step < 1_800; step++) {
    people.advance(1 / 30, 0, 0);
    if (step > 60) for (let i = 0; i < people.count; i++) for (let k = 0; k < settled.length; k += SETTLED) { const far = Math.hypot(people.places[i * 4] - settled[k], people.places[i * 4 + 1] - settled[k + 1]); if (far < 0.9) seen++; if (far < 0.3) close++; }
  }
  assert.ok(seen > 100 && close < seen * 0.12, `${close} ${seen}`);
});
