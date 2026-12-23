import assert from "node:assert/strict";
import { test } from "node:test";
import { Cartesian3 } from "cesium";
import { FILM, lookAt, orbitAt, PLANET_ROUNDS, solarDistanceAt, TOPICS } from "../src/cinema/film.ts";
import { ahead, around, groundPose, magnetosphereCamera } from "../src/cinema/poses.ts";
import { hasSphere } from "../src/astronomy/planetBodies.ts";
import { ENGLISH as en } from "../src/locales/en.ts";

const RADIUS = 6_371_000;

test("the film shows every topic once a round, with a caption in both languages", () => {
  assert.deepEqual(FILM.map(({ topic }) => topic), [...TOPICS]);
  for (const text of [...FILM, ...PLANET_ROUNDS].flatMap(({ title, note, label }) => [title, note, label])) if (text) assert.ok(en[text], text);
  for (const scene of FILM) if (scene.shot !== "stage") assert.ok(scene.seconds >= 8 && scene.seconds <= 20, scene.topic);
  for (const { key } of PLANET_ROUNDS) assert.ok(hasSphere(key), key);
});

test("cameras over the globe stay above it, look at their subject and never stand still", () => {
  for (const { topic, shot, seconds } of FILM) {
    if (shot === "stage" || shot.kind !== "look") continue;
    for (const origin of [{ longitude: 170, latitude: 23 }, { longitude: -60, latitude: 55 }]) {
      let last = null;
      for (let i = 0; i <= 40; i++) {
        const { destination, direction, up } = groundPose(lookAt(shot, i / 40, origin));
        assert.ok(Cartesian3.magnitude(destination) > RADIUS + 1_500_000, topic);
        assert.ok(Math.abs(Cartesian3.dot(direction, up)) < 1e-9 && Math.abs(Cartesian3.magnitude(direction) - 1) < 1e-9, topic);
        if (last) {
          const step = Cartesian3.distance(destination, last) / (seconds / 40);
          assert.ok(step > 40_000 && step < 40_000_000, topic + " " + step);
        }
        last = destination;
      }
    }
  }
});

test("space cameras circle what they look at", () => {
  const { shot } = FILM.find(({ topic }) => topic === "belts"), distance = 1.1e8, view = groundPose({ lon: -90, lat: 5, range: (distance - RADIUS) / 1000, heading: 0, pitch: -90 });
  for (const t of [0, 0.5, 1]) {
    const orbit = orbitAt(shot, t), pose = around(view, Cartesian3.ZERO, orbit);
    assert.ok(Math.abs(Cartesian3.magnitude(pose.destination) / distance - orbit.zoom) < 1e-9);
    assert.ok(Cartesian3.magnitude(ahead(pose, distance * orbit.zoom)) < 1);
  }
  const side = magnetosphereCamera(Date.UTC(2026, 5, 1));
  assert.ok(Cartesian3.dot(Cartesian3.normalize(Cartesian3.subtract(side.target, side.destination, new Cartesian3()), new Cartesian3()), side.direction) > 0.999);
  const solar = FILM.find(({ topic }) => topic === "solar").shot;
  assert.equal(solarDistanceAt(solar, 0), solar.start);
  assert.ok(Math.abs(solarDistanceAt(solar, 1) - solar.end) < 1e-9);
});
