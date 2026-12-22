import assert from "node:assert/strict";
import { test } from "node:test";
import { Cartesian3, Ellipsoid } from "cesium";
import { dayLightDirection, retainCity } from "../src/fireworks/cityContext.ts";

test("keep the city during a show and below the post-show 15 km boundary", () => {
  for (const height of [0, 700, 14_999, 15_000]) assert.equal(retainCity(height, false), true);
  for (const height of [15_000.01, 20_000, 1_000_000]) assert.equal(retainCity(height, false), false);
  assert.equal(retainCity(20_000, true), true);
  assert.equal(retainCity(NaN, false), true);
});

test("the day light comes down at 45 degrees from the south-west", () => {
  for (const site of [{ longitude: 116.46, latitude: 39.91 }, { longitude: -74.01, latitude: 40.71 }]) {
    const direction = dayLightDirection(site);
    const up = Ellipsoid.WGS84.geodeticSurfaceNormal(Cartesian3.fromDegrees(site.longitude, site.latitude), new Cartesian3());
    assert.ok(Math.abs(Cartesian3.magnitude(direction) - 1) < 1e-9);
    assert.ok(Math.abs(Cartesian3.dot(direction, up) + Math.SQRT1_2) < 1e-6);
  }
});
