import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildMesh, looksOf, mansardRoof, PLAIN, signedArea, tintOf, VERTEX_BYTES } from "../src/fireworks/cityMesh.ts";
import { eiffelTower } from "../src/fireworks/eiffelTower.ts";
import { orientalPearl } from "../src/fireworks/orientalPearl.ts";
import { styleOf } from "../src/fireworks/cityStyle.ts";
import { checkPlan, yardsOf } from "../src/fireworks/cityPlan.ts";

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
    for (const tint of [tintOf(1, 90, i), tintOf(0, 12, i), tintOf(4, 70, i)]) assert.ok(tint >= 4 && tint < PLAIN, "masonry");
    assert.equal(tintOf(3, 330, i), PLAIN);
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

const PARIS = { latitude: 48.86, longitude: 2.3 };
test("houses are built the way their city builds", () => {
  assert.equal(styleOf(PARIS).look, 1);
  assert.equal(styleOf({ latitude: 51.51, longitude: -0.09 }).look, 2);
  assert.equal(styleOf({}).look, 0);
  assert.ok(styleOf({ latitude: 31.24, longitude: 121.5 }).green > styleOf({ latitude: 40.71, longitude: -74.01 }).green);
  const walls = styleOf(PARIS).walls.map((i) => i + 4);
  for (let i = 0; i < 40; i++) {
    assert.ok(walls.includes(tintOf(1, 18, i, styleOf(PARIS).walls)));
    assert.ok(tintOf(1, 90, i, styleOf({ latitude: 51.51, longitude: -0.09 }).walls) < 10, "no brick towers");
  }
});

test("a mansard storey starts on a whole storey and leans in, courtyards included", () => {
  const style = { ...styleOf(PARIS), mansards: 1 }, outer = [-20, -15, 20, -15, 20, 15, -20, 15], court = [-6, -4, -6, 4, 6, 4, 6, -4];
  const roof = mansardRoof(style, [outer, court], 20, 1);
  assert.ok(Math.abs(roof.eaves / 3.2 - Math.round(roof.eaves / 3.2)) < 1e-9);
  assert.equal(roof.faces.length, 8);
  assert.ok(roof.top > roof.eaves && Math.abs(roof.top - 20) < 1.7);
  assert.ok(signedArea(roof.lids[0]) < signedArea(outer));
  assert.ok(Math.abs(signedArea(roof.lids[1])) > Math.abs(signedArea(court)));
  assert.equal(mansardRoof(style, [outer], 60, 1), null, "too tall");
  assert.equal(mansardRoof(style, [[0, 0, 2.5, 0, 2.5, 30, 0, 30]], 20, 1), null, "too narrow");
});

test("lawns lie outside the house they belong to, and none are made up among mountains", () => {
  const city = { ...plan(Array.from({ length: 60 }, () => [40, 0, 1, 0, 0, [BOX]])), latitude: 31.24, longitude: 121.5 }, lawns = yardsOf(city);
  assert.ok(lawns.length > 20);
  for (const { x, y, wide } of lawns) assert.ok(Math.max(Math.abs(x) - 20, Math.abs(y) - 10) >= wide, `${x}, ${y}`);
  assert.equal(yardsOf({ ...city, alpine: true }).length, 0);
});

test("every wall knows how long it is and how far along it a corner lies", () => {
  const [chunk] = buildMesh(plan([[24, 0, 1, 0, 0, [BOX]]]), 3000), data = new DataView(chunk.vertices); let walls = 0;
  for (let at = 0; at < data.byteLength; at += VERTEX_BYTES) {
    const up = data.getInt8(at + 10), along = data.getUint16(at + 12, true), long = data.getUint16(at + 14, true);
    if (up) assert.equal(long, 0); else { walls++; assert.ok(long > 0 && (along === 0 || along === long)); }
  }
  assert.ok(walls >= 16);
});
