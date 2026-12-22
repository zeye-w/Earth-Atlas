import assert from "node:assert/strict";
import { test } from "node:test";
import { cityAtCamera, REGIONS } from "../src/cityViews.ts";

test("each city is recognised from its overview and from its model view", () => {
  for (const r of REGIONS) {
    assert.equal(cityAtCamera({ lat: r.lat, lon: r.lon, height: 3_500_000 }), r);
    // The model view stands about 2.5 km south of its target.
    assert.equal(cityAtCamera({ lat: r.model.lat - 0.023, lon: r.model.lon, height: 800 }), r);
  }
});

test("switching the view elsewhere moves nothing", () => {
  assert.equal(cityAtCamera({ lat: 48, lon: 2, height: 17_000_000 }), null, "the home view is above Paris, but far out");
  assert.equal(cityAtCamera({ lat: 0, lon: 0, height: 1_000 }), null);
  assert.equal(cityAtCamera({ lat: 48.86, lon: 2.35, height: NaN }), null);
});
