import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildMesh, looksOf, tintOf, VERTEX_BYTES } from "../src/fireworks/cityMesh.ts";
import { eiffelTower } from "../src/fireworks/eiffelTower.ts";
import { orientalPearl } from "../src/fireworks/orientalPearl.ts";
import { checkPlan } from "../src/fireworks/cityPlan.ts";

const plan = (buildings) => ({ half: 3300, unit: 0.5, water: [], wooded: [], grass: [], roads: [], rails: [], buildings });
/** 40 x 20 m, wound either way. */
const BOX = [-40, -20, 80, 0, 0, 40, -80, 0], CLOCKWISE = [-40, -20, 0, 40, 80, 0, 0, -40];

function triangles(chunks) {
  const out = [];
  for (const { vertices, indices } of chunks) {
    const data = new DataView(vertices);
    const corner = (index) => { const at = index * VERTEX_BYTES; return { p: [data.getInt16(at, true) / 10, data.getInt16(at + 2, true) / 10, data.getUint16(at + 4, true) / 10], n: [8, 9, 10].map((k) => data.getInt8(at + k) / 127) }; };
    for (let i = 0; i < indices.length; i += 3) out.push([corner(indices[i]), corner(indices[i + 1]), corner(indices[i + 2])]);
  }
  return out;
}
const cross = ([a, b, c]) => {
  const u = b.p.map((v, i) => v - a.p[i]), v = c.p.map((w, i) => w - a.p[i]);
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
};
/** Volume enclosed by outward faces; the open underside at height 0 would add nothing. */
const volume = (faces) => faces.reduce((sum, [a, b, c]) => sum + (a.p[0] * (b.p[1] * c.p[2] - b.p[2] * c.p[1]) - a.p[1] * (b.p[0] * c.p[2] - b.p[2] * c.p[0]) + a.p[2] * (b.p[0] * c.p[1] - b.p[1] * c.p[0])) / 6, 0);
const near = (a, b, e) => assert.ok(Math.abs(a - b) < e, `${a} ~ ${b}`);

test("a block has the right volume and outward faces, however its outline is wound", () => {
  for (const ring of [BOX, CLOCKWISE]) {
    const faces = triangles(buildMesh(plan([[60, 0, 0, 0, 0, [ring]]]), 3000));
    assert.equal(faces.length, 10);
    near(volume(faces), 40 * 20 * 30, 1);
    for (const face of faces) { const n = cross(face); assert.ok(n[0] * face[0].n[0] + n[1] * face[0].n[1] + n[2] * face[0].n[2] > 0, "stored normals agree with the winding"); }
  }
});

test("courtyards stay open and shaped roofs close", () => {
  near(volume(triangles(buildMesh(plan([[60, 0, 0, 0, 0, [BOX, [-20, -10, 40, 0, 0, 20, -40, 0]]]]), 3000))), (40 * 20 - 20 * 10) * 30, 1);
  // Walls to 20 m, then 10 m of roof: a pyramid, a gable, a hip.
  const roofed = (roof) => volume(triangles(buildMesh(plan([[60, 0, 0, roof, 20, [BOX]]]), 3000)));
  near(roofed(1), 800 * 20 + 800 * 10 / 3, 20);
  near(roofed(2), 800 * 20 + 800 * 10 / 2, 20);
  assert.ok(roofed(3) < roofed(2) && roofed(3) > roofed(1));
  for (const roof of [4, 5]) assert.ok(roofed(roof) > roofed(1) && roofed(roof) < 800 * 30);
});

test("parts may hang above the ground, and what is out of reach is left out", () => {
  const heights = triangles(buildMesh(plan([[120, 80, 0, 0, 0, [BOX]]]), 3000)).flat().map(({ p }) => p[2]);
  assert.equal(Math.min(...heights), 40); assert.equal(Math.max(...heights), 60);
  assert.deepEqual(buildMesh(plan([[60, 0, 0, 0, 0, [[6300, 0, 80, 0, 0, 40, -80, 0]]]]), 3000), []);
});

test("materials follow use and height", () => {
  for (let i = 0; i < 40; i++) {
    assert.ok(tintOf(0, 200, i) < 4 && tintOf(2, 40, i) < 4, "glass");
    for (const tint of [tintOf(1, 90, i), tintOf(0, 12, i), tintOf(4, 70, i)]) assert.ok(tint >= 4 && tint < 10, "masonry");
    assert.equal(tintOf(3, 330, i), 13);
  }
});

for (const id of ["beijing", "shanghai", "washington", "london", "paris", "tokyo", "new-york"]) {
  test(id + ": the bundled plan is complete and makes a mesh", () => {
    const city = checkPlan(JSON.parse(readFileSync(new URL(`../public/data/cities/${id}.json`, import.meta.url), "utf8")));
    assert.match(city.source, /OpenStreetMap/);
    assert.ok(city.buildings.length > 5000 && city.roads.length > 1000);
    const chunks = buildMesh(city, 3000), bytes = chunks.reduce((sum, chunk) => sum + chunk.vertices.byteLength + chunk.indices.byteLength, 0);
    assert.ok(chunks.length > 10 && chunks.length < 50);
    assert.ok(bytes > 2e6 && bytes < 60e6, bytes + " bytes");
  });
}

test("the Eiffel Tower is an open frame of closed, outward beams, not its mapped blocks", () => {
  const faces = eiffelTower(), heights = faces.flat().map((point) => point[2]);
  assert.equal(Math.max(...heights), 330); assert.ok(Math.min(...heights) > -2);
  assert.ok(faces.length > 2000 && faces.length < 12000, String(faces.length));
  const standIn = { ...plan([[660, 0, 5, 0, 0, [BOX]]]), landmark: { name: "eiffel-tower", at: [100, 0] } };
  const drawn = triangles(buildMesh(standIn, 3000));
  assert.ok(drawn.flat().every(({ p }) => p[0] > 0), "the stand-in itself is not drawn");
  assert.deepEqual(buildMesh({ ...standIn, landmark: undefined }, 3000), []);
});

test("the Oriental Pearl Tower closes its spheres and faces outward", () => {
  const parts = orientalPearl(), heights = parts.flatMap(({ face }) => face.map((point) => point[2]));
  assert.equal(Math.max(...heights), 468); assert.equal(Math.min(...heights), 0);
  // All spheres together, by their outward faces.
  const solid = parts.filter(({ rose }) => rose).flatMap(({ face: [a, b, c, d] }) => [[a, b, c], [a, c, d]]).map((face) => face.map((p) => ({ p })));
  const expected = [25, 22.5, 8, 6.5, 6.5, 6.5, 6.5, 6.5].reduce((sum, r) => sum + 4 / 3 * Math.PI * r ** 3, 0);
  near(volume(solid), expected, expected * 0.05);
});

test("stages of one skyscraper look alike, neighbours keep their own look", () => {
  const stage = (top, base) => [top, base, 2, 0, 0, [BOX]];
  const looks = looksOf(plan([stage(600, 400), stage(200, 0), stage(400, 200), [300, 0, 2, 0, 0, [[600, 0, 80, 0, 0, 40, -80, 0]]]]));
  assert.deepEqual(looks[0], looks[1]); assert.deepEqual(looks[2], looks[1]);
  assert.equal(looks[1].number, 1); assert.equal(looks[3].number, 3);
});
