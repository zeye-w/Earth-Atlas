import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildNet, Traffic } from "../src/fireworks/cityTraffic.ts";
import { stepLength } from "../src/fireworks/cityWalk.ts";
import { BIRDS, echo, LOOP_RMS, samplesNow, SHOT_PEAK, SOUNDS, STEPS } from "../src/fireworks/streetNoise.ts";
import { behindHouses, carLevels, footfalls, LAYERS, openness, passingCars, sceneLevels, shareVoices, soundWanted, StreetSound } from "../src/fireworks/streetSound.ts";

const here = { east: 0, north: 0, heading: 0, height: 1.7 };
const carsAt = (...list) => ({ count: list.length, places: Float32Array.from(list.flat()), bodies: Float32Array.from(list.flatMap(() => [1.85, 4.5, 1.5, 0])) });
const day = { night: 0, rain: 0, snowfall: 0, fog: 0, wet: 0, snow: 0, season: "summer", mountain: false, church: false, people: 0, trees: 0, height: 1.7 };
const open = () => false;

test("a car is heard on the side where it is, higher in pitch while it comes", () => {
  const before = carsAt([20, 0, -1, 0]).places, cars = carsAt([18.8, 0, -1, 0]);
  const [coming] = passingCars({ ...here, cars }, before, 0.1).near;
  assert.ok(coming.pan > 0.8 && coming.pan <= 1 && Math.abs(coming.speed - 12) < 0.01);
  assert.ok(coming.pitch > 1.03 && coming.pitch < 1.05);
  const [going] = passingCars({ ...here, cars }, carsAt([17.6, 0, 1, 0]).places, 0.1).near;
  assert.ok(going.pitch < 0.97);
  // Turned round, it is on the left; looked at, in the middle and ahead.
  assert.ok(passingCars({ ...here, heading: Math.PI, cars }, null, 0).near[0].pan < -0.8);
  const [ahead] = passingCars({ ...here, heading: Math.PI / 2, cars }, null, 0).near;
  assert.ok(Math.abs(ahead.pan) < 1e-6 && ahead.ahead > 0.99);
  // One put back in elsewhere has not raced there.
  assert.equal(passingCars({ ...here, cars }, carsAt([900, 0, 1, 0]).places, 0.1).near[0].speed, 0);
  assert.deepEqual(passingCars({ ...here, cars: null }, null, 0), { near: [], busy: 0 });
});

test("voices stay with their cars, and are silent once before they take up another", () => {
  const car = (car, far, speed = 10) => ({ car, far, speed, pan: 0, pitch: 1, ahead: 1 });
  let held = shareVoices([-1, -1], [car(4, 10), car(7, 20), car(9, 60)]);
  assert.deepEqual(held, [4, 7]);
  // Hardly nearer is no reason to change.
  assert.deepEqual(shareVoices(held, [car(4, 10), car(9, 18), car(7, 20)]), [4, 7]);
  held = shareVoices(held, [car(9, 8), car(4, 10), car(7, 40)]);
  assert.deepEqual(held, [4, -1]);
  assert.deepEqual(shareVoices(held, [car(9, 8), car(4, 10), car(7, 40)]), [4, 9]);
  assert.deepEqual(shareVoices([4, 9], []), [-1, -1]);
});

test("cars: louder near and fast, hissing in the wet, dull behind houses", () => {
  const at = (far, speed) => ({ car: 0, far, speed, pan: 0, pitch: 1, ahead: 0 }), dry = { wet: 0, snow: 0, mountain: false };
  const near = carLevels(at(5, 12), 1.5, false, dry);
  for (const far of [10, 25, 60, 95]) assert.ok(carLevels(at(far, 12), 1.5, false, dry).tyre < near.tyre);
  assert.equal(carLevels(at(95, 12), 1.5, false, dry).engine, 0);
  assert.equal(carLevels(at(5, 0), 1.5, false, dry).tyre, 0);
  assert.ok(carLevels(at(5, 0), 1.5, false, dry).engine > 0);
  const wet = carLevels(at(5, 12), 1.5, false, { ...dry, wet: 1 });
  assert.ok(wet.tyre > 1.5 * near.tyre && wet.tone > 2 * near.tone);
  const hidden = carLevels(at(5, 12), 1.5, true, dry);
  assert.ok(hidden.tyre < 0.3 * near.tyre && hidden.tone < near.tone);
  assert.ok(carLevels(at(5, 12), 3.1, false, dry).rate < near.rate);
  const wall = (x) => x > 10 && x < 30;
  assert.ok(behindHouses(0, 0, 40, 0, wall) && !behindHouses(0, 0, 0, 40, wall));
  assert.equal(openness(0, 0, open), 1);
  assert.ok(openness(0, 0, (x) => Math.abs(x) > 8) < 0.1);
});

test("each step is heard once, in time, and none after a halt", () => {
  for (const [speed, slow, fast] of [[3.2, 1.8, 2.1], [9, 3, 3.5]]) {
    const pace = speed / stepLength(speed);
    assert.ok(pace > slow && pace < fast, `${pace} steps a second`);
    const heard = [];
    let done = 0;
    for (let tick = 0; tick < 80; tick++) {
      const time = tick * 0.125, falls = footfalls(time * pace, pace, done, 0.165);
      done = falls.done;
      heard.push(...falls.at.map((after) => time + after));
    }
    assert.ok(Math.abs(heard.length - 10 * pace) <= 1.5);
    heard.forEach((time, i) => assert.ok(Math.abs(time * pace - (i + 0.5)) < 1e-6));
  }
  assert.deepEqual(footfalls(7.45, 0, 7, 0.165), { at: [], done: 7 });
  // After a long gap one goes on from there.
  assert.ok(footfalls(40, 2, 3, 0.165).at.length <= 1);
});

test("what is heard where: town, park, village, weather, seasons", () => {
  const at = (more, busy = 0.8, space = 0.3) => sceneLevels({ ...day, ...more }, busy, space, 0);
  assert.ok(at({}).layers.rumble > 1.5 * at({ night: 1 }).layers.rumble);
  assert.ok(at({}).layers.rumble > 1.5 * at({}, 0).layers.rumble);
  assert.ok(at({}, 0, 1).layers.wind > at({}, 0, 0).layers.wind);
  const alp = at({ mountain: true });
  assert.ok(alp.layers.rumble < 0.03 && alp.layers.brook > 0 && alp.layers.wind > at({}).layers.wind && alp.cows > 0);
  assert.equal(at({ mountain: true, season: "winter" }).cows, 0);
  assert.equal(at({}).layers.brook, 0);
  assert.ok(at({ rain: 1 }).layers.rain > 0.2 && at({}).layers.rain === 0);
  assert.ok(at({ snow: 1 }).clear < 0.4 * at({}).clear && at({ snow: 1 }).layers.hum < 0.6 * at({}).layers.hum);
  assert.ok(at({ trees: 8 }).birds > 0);
  for (const quiet of [{ trees: 0 }, { trees: 8, night: 1 }, { trees: 8, rain: 1 }, { trees: 8, season: "winter" }]) assert.equal(at(quiet).birds, 0);
  assert.ok(at({ trees: 8, night: 1 }).layers.crickets > 0);
  for (const quiet of [{ trees: 8 }, { trees: 8, night: 1, season: "autumn" }, { trees: 8, night: 1, rain: 1 }]) assert.equal(at(quiet).layers.crickets, 0);
  assert.ok(at({ people: 12 }).layers.murmur > 0 && at({ people: 2 }).layers.murmur === 0);
  // From high above there is little of it, and no level is ever wild.
  assert.ok(at({ rain: 1, height: 600 }).layers.rain < 0.03);
  for (let time = 0; time < 400; time += 3) for (const more of [{}, { rain: 1, wet: 1, night: 1 }, { mountain: true, fog: 1 }, { snow: 1, snowfall: 1, fog: 0.16 }]) {
    const { layers } = sceneLevels({ ...day, people: 40, trees: 40, ...more }, 1, 1, time);
    for (const name of LAYERS) assert.ok(layers[name] >= 0 && layers[name] < 0.7, name);
  }
});

test("sounds: finite, equally loud, and loops without a seam", () => {
  const LOOPS = ["brown", "pink", "engine", "drops", "brook", "crickets", "murmur"];
  assert.equal(SOUNDS.length, LOOPS.length + 3 + 3 * STEPS + BIRDS);
  for (const name of SOUNDS) {
    const data = samplesNow(name), n = data.length;
    assert.ok(data.every(Number.isFinite), name);
    if (LOOPS.includes(name)) {
      assert.ok(Math.abs(Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / n) - LOOP_RMS) < 1e-3, name);
      let most = 0;
      for (let i = 1; i < n; i++) most = Math.max(most, Math.abs(data[i] - data[i - 1]));
      assert.ok(Math.abs(data[0] - data[n - 1]) <= most, name);
    } else {
      assert.ok(data.every((v) => Math.abs(v) <= SHOT_PEAK + 1e-6), name);
      assert.ok(Math.abs(data[0]) < 1e-6 && Math.abs(data[n - 1]) < 1e-6, name);
    }
  }
  // Rumble joins on smoothly: its steps there are like any others.
  const rumble = samplesNow("brown"), steps = Math.sqrt(rumble.reduce((sum, v, i) => sum + (i ? (v - rumble[i - 1]) ** 2 : 0), 0) / rumble.length);
  assert.ok(Math.abs(rumble[0] - rumble.at(-1)) < 5 * steps);
  assert.ok(echo(8_000, 1).every(Number.isFinite));
});

test("in a real street some of its cars are heard, each by one voice", () => {
  const plan = JSON.parse(readFileSync(new URL("../public/data/cities/paris.json", import.meta.url), "utf8")), traffic = new Traffic(buildNet(plan, 2600), 2_400);
  const [east, north] = traffic.places;
  let held = [-1, -1, -1, -1, -1], before = traffic.places.slice(), heard = 0;
  for (let i = 0; i < 80; i++) {
    traffic.advance(0.1);
    const { near, busy } = passingCars({ ...here, east, north, cars: traffic }, before, 0.1);
    before = traffic.places.slice();
    held = shareVoices(held, near);
    const used = held.filter((car) => car >= 0);
    assert.equal(new Set(used).size, used.length);
    heard += used.length;
    assert.ok(busy >= 0 && busy < 1);
    for (const { pan, pitch } of near) assert.ok(Math.abs(pan) <= 1 && pitch > 0.9 && pitch < 1.1);
  }
  assert.ok(heard > 0);
});

test("without Web Audio or storage a walk is simply silent", () => {
  assert.equal(soundWanted(), true);
  const bare = { addEventListener() {}, removeEventListener() {}, hidden: false }, { document, window } = globalThis;
  Object.assign(globalThis, { document: bare, window: bare });
  try { const sound = new StreetSound(() => null, true); sound.set(false); sound.set(true); sound.close(); sound.close(); }
  finally { Object.assign(globalThis, { document, window }); }
});
