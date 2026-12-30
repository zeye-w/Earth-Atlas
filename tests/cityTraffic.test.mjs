import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { drivesOnLeft } from "../src/fireworks/cityPlan.ts";
import { buildNet, Traffic } from "../src/fireworks/cityTraffic.ts";

const load = (id) => JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url), "utf8"));

test("cars keep to their side of the street, turn off at crossings and turn back at dead ends", () => {
  // A crossroads of four 200 m arms, 9 m wide.
  const arm = (dx, dy) => [3, 0, [0, 0, dx, dy]];
  const plan = { unit: 1, longitude: 2, latitude: 48, roads: [arm(200, 0), arm(-200, 0), arm(0, 200), arm(0, -200)] };
  const traffic = new Traffic(buildNet(plan, 1000), 20);
  assert.equal(traffic.count, 20);
  for (let i = 0; i < 60 * 40; i++) {
    traffic.advance(1 / 40);
    for (let car = 0; car < traffic.count; car++) {
      const [x, y, sin, cos] = traffic.places.slice(car * 4, car * 4 + 4);
      assert.ok(Math.min(Math.abs(x), Math.abs(y)) < 5 && Math.max(Math.abs(x), Math.abs(y)) < 206, `${x} ${y}`);
      assert.ok(Math.abs(Math.hypot(sin, cos) - 1) < 1e-3);
      // Well along an arm: on the right as driven.
      if (Math.abs(x) > 40 && Math.abs(x) < 160 && Math.abs(sin) > 0.99) assert.ok(-y * sin > 0, `${x} ${y} ${sin}`);
    }
  }
});

for (const [id, left] of [["tokyo", true], ["london", true], ["paris", false], ["shanghai", false], ["new-york", false]]) {
  test(id + ": its streets join up and the traffic is quick to move", () => {
    const plan = load(id), net = buildNet(plan, 2600);
    assert.equal(drivesOnLeft(plan), left);
    const oneWay = net.oneWay.reduce((sum, value) => sum + value, 0) / net.oneWay.length;
    assert.ok(oneWay > 0.01 && oneWay < 0.7, "one-way share " + oneWay);
    const traffic = new Traffic(net, 2400);
    assert.ok(traffic.count > 1500, String(traffic.count));
    const start = performance.now();
    let jumps = 0;
    for (let i = 0; i < 300; i++) {
      const before = Float32Array.from(traffic.places);
      traffic.advance(1 / 30);
      for (let car = 0; car < traffic.count; car++) if (Math.hypot(traffic.places[car * 4] - before[car * 4], traffic.places[car * 4 + 1] - before[car * 4 + 1]) > 8) jumps++;
    }
    assert.ok(performance.now() - start < 3000, "advance is slow");
    assert.ok(jumps < traffic.count * 0.05, jumps + " jumps");
    assert.ok(traffic.places.every(Number.isFinite));
  });
}

test("a small town has fewer cars on its streets than a great city", async () => {
  const { styleOf } = await import("../src/fireworks/cityStyle.ts");
  const share = (latitude, longitude) => styleOf({ latitude, longitude }).cars ?? 1;
  assert.ok(share(64.146, -21.933) < 0.3);
  for (const [lat, lon] of [[39.9087, 116.4605], [40.7075, -74.0113], [22.285, 114.162]]) assert.equal(share(lat, lon), 1);
});
