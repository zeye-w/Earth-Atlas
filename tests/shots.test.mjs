import assert from "node:assert/strict";
globalThis.window ??= globalThis;
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { CITY_STAGES } from "../src/fireworks/cityStages.ts";
import { MAST_HEIGHT, TOWER } from "../src/fireworks/launchComplex.ts";
import { launchPlace } from "../src/fireworks/FireworksOverlay.ts";
import { SHOW_DURATION, showFrame } from "../src/fireworks/launchSequence.ts";
import { SEPARATION_SECONDS } from "../src/fireworks/RocketOverlay.ts";
import { COUNTDOWN_SECONDS } from "../src/fireworks/launchSequence.ts";
import { FIREWORK_CUTS, fireworkShot, LAUNCH_CUTS, launchShot, TOUR_SECONDS, tourShot } from "../src/fireworks/shots.ts";
import { CLOUD_M, veilAt } from "../src/fireworks/skyVeil.ts";
import { checkPlan, emptyPlan } from "../src/fireworks/cityPlan.ts";
import { LAUNCH_SITES } from "../src/launchSites.ts";

const at = (time) => { const f = showFrame(time); return { f, shot: launchShot(time, f.east, f.altitude, f.tilt) }; };

test("cinema's launch cameras stay above ground, clear of the tower and the rocket, and look at it", () => {
  for (let time = 0; time <= SHOW_DURATION; time += 0.1) {
    const { f, shot: { eye, target } } = at(time);
    assert.ok(eye[2] > 3, `${time}`);
    if (eye[2] < MAST_HEIGHT) assert.ok(Math.hypot(eye[0] - TOWER.east, eye[1]) > TOWER.half + 15);
    const away = Math.hypot(eye[0] - f.east, eye[1], eye[2] - f.altitude - 45);
    assert.ok(away > 20 && away < 4_000);
    // The rocket's middle is within the picture.
    const look = target.map((v, i) => v - eye[i]), body = [f.east - eye[0], -eye[1], f.altitude + 45 - eye[2]];
    const cos = look.reduce((sum, v, i) => sum + v * body[i], 0) / Math.hypot(...look) / Math.hypot(...body);
    assert.ok(cos > 0.80, `${time}: ${cos}`);
  }
});

test("shots flow without jumps between the cuts, and every cut changes the angle", () => {
  for (let time = 0.02; time < SHOW_DURATION; time += 0.02) {
    const a = at(time - 0.02), b = at(time);
    const moved = Math.hypot(...b.shot.eye.map((v, i) => v - a.shot.eye[i])), climbed = Math.hypot(b.f.east - a.f.east, b.f.altitude - a.f.altitude);
    if (a.shot.id === b.shot.id) assert.ok(moved <= climbed + 8, `${time}: ${moved}`);
    else assert.ok(LAUNCH_CUTS.some((cut) => Math.abs(cut - time) < 0.03));
  }
  assert.equal(at(SHOW_DURATION).shot.id, LAUNCH_CUTS.length - 1);
  // The boosters fall away in the shot that looks down the rocket.
  assert.equal(at(COUNTDOWN_SECONDS + SEPARATION_SECONDS + 1).shot.id, 6);
});

test("the scenery changes for the globe inside the cloud only", () => {
  assert.equal(veilAt(0), 0); assert.equal(veilAt(6_000), 0); assert.equal(veilAt(20_000), 0);
  assert.ok(veilAt(CLOUD_M - 1) > 0.99 && veilAt(CLOUD_M) > 0.99);
  const cut = at(33);
  assert.ok(veilAt(cut.shot.eye[2]) > 0.9, "the cut at 33 s cannot be seen");
});

test("city shots stay in reach of the city", () => {
  for (const stage of Object.values(CITY_STAGES)) {
    for (let round = 0; round < 6; round++) for (const time of [0, ...FIREWORK_CUTS, 9.9]) {
      const { orbit } = fireworkShot(stage, time, round);
      assert.ok(orbit.distance > 800 && orbit.distance < 4_200 && orbit.pitch > (stage.view.pitch < 0 ? -0.2 : 0.06) && Math.hypot(orbit.east, orbit.north) < 2_400);
    }
    const seen = new Set();
    for (let time = 0; time <= TOUR_SECONDS; time += 0.5) { const { id, orbit } = tourShot(stage, time); seen.add(id); assert.ok(orbit.distance > 700 && orbit.distance < 4_200 && Math.hypot(orbit.east, orbit.north) < 2_400); }
    assert.equal(seen.size, 5);
  }
});

test("every launch site has its surroundings, nearby pads share them, and others get open country", () => {
  for (const site of LAUNCH_SITES) {
    const path = new URL(`../public/data/launch-sites/${site.id}.json`, import.meta.url);
    assert.ok(existsSync(path));
    const plan = checkPlan(JSON.parse(readFileSync(path, "utf8")));
    assert.match(plan.ground, /^#/); assert.equal(plan.half, 12_000);
    assert.equal(launchPlace(site).id, site.id);
  }
  // SLC-41 at Cape Canaveral.
  assert.equal(launchPlace({ latitude: 28.5834, longitude: -80.583 }).id, "ccsfs");
  const lost = launchPlace({ latitude: -30, longitude: 20 });
  assert.equal(lost.id, null); assert.equal(lost.longitude, 20);
  assert.ok(checkPlan(emptyPlan()).ground);
});
