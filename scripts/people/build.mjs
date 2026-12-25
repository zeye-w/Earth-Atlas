/**
 * Makes public/data/people from Microsoft Rocketbox avatars (MIT licence):
 *   node scripts/people/build.mjs <clone of github.com/microsoft/Microsoft-Rocketbox>
 * Needs, outside this project's own packages: npm i --no-save three@0.170 meshoptimizer@0.22 sharp
 *
 * Per avatar: a mesh in two finenesses, fingers and faces fixed in a relaxed
 * pose; its bones' matrices for walking, standing and walking with an umbrella;
 * and one picture that holds the textures of body, head and hair.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
globalThis.window = globalThis; globalThis.self = globalThis; console.warn = () => undefined;
const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
const { AnimationMixer, Matrix4, Vector3 } = await import("three");
const { MeshoptSimplifier } = await import("meshoptimizer");
const { default: sharp } = await import("sharp");
await MeshoptSimplifier.ready;

const [root] = process.argv.slice(2), OUT = new URL("../../public/data/people/", import.meta.url).pathname;
const PEOPLE = ["Adults/Female_Adult_01", "Adults/Female_Adult_02", "Adults/Female_Adult_07", "Adults/Female_Adult_09", "Adults/Female_Adult_14", "Adults/Female_Adult_15", "Professions/Business_Female_01",
  "Adults/Male_Adult_03", "Adults/Male_Adult_05", "Adults/Male_Adult_06", "Adults/Male_Adult_08", "Adults/Male_Adult_12", "Adults/Male_Adult_13", "Professions/Business_Male_01"];
const BONES = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head", ...["L", "R"].flatMap((side) => ["Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0"].map((bone) => side + "_" + bone))].map((name) => "Bip01_" + name);
const FRAMES = 24, NEAR = 3_400, FAR = 750, SIZE = 1024;
/** Where each texture goes in the picture: left, top, width, height in shares. */
const PLACES = { body: [0, 0, 0.625, 1], head: [0.625, 0, 0.375, 0.6], opacity: [0.625, 0.6, 0.375, 0.4] };

const load = (path) => { const file = readFileSync(root + "/Assets/" + path); return new FBXLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), ""); };
const clip = (path) => load("Animations/all_animations_max_motextr_" + path + ".max.fbx").animations[0];
const CLIPS = Object.fromEntries(["f", "m"].map((sex) => [sex, { walk: clip(`xy/${sex}_walk_neutral_01`), idle: clip(`static/${sex}_idle_neutral_01`) }]));
const HOLD = clip("static/f_cell_phone_textmessage");
/** Turned and in metres: x to the right, y ahead, z up. */
const OURS = new Matrix4().set(-0.01, 0, 0, 0, 0, 0, 0.01, 0, 0, 0.01, 0, 0, 0, 0, 0, 1);

/** Uncompressed or run-length 24/32-bit TGA. */
function tga(path) {
  const file = readFileSync(path), type = file[2], wide = file.readUInt16LE(12), high = file.readUInt16LE(14), deep = file[16] / 8, out = Buffer.alloc(wide * high * 4), flip = !(file[17] & 32);
  let at = 18 + file[0], i = 0;
  const put = (p) => { const x = i % wide, y = Math.floor(i / wide), o = ((flip ? high - 1 - y : y) * wide + x) * 4; out[o] = file[p + 2]; out[o + 1] = file[p + 1]; out[o + 2] = file[p]; out[o + 3] = deep === 4 ? file[p + 3] : 255; i++; };
  while (i < wide * high) {
    if (type === 2) { put(at); at += deep; continue; }
    const head = file[at++], count = (head & 127) + 1;
    if (head & 128) { for (let k = 0; k < count; k++) put(at); at += deep; } else for (let k = 0; k < count; k++) { put(at); at += deep; }
  }
  return { data: out, info: { width: wide, height: high, channels: 4 } };
}
const half = (value) => { const f = new Float32Array([value]), x = new Uint32Array(f.buffer)[0], sign = x >> 16 & 0x8000, e = (x >> 23 & 255) - 112, m = x >> 13 & 1023; return e <= 0 ? sign : e >= 31 ? sign | 0x7bff : sign | e << 10 | m; };

const chunks = [], list = [];
let bytes = 0;
const keep = (array) => { const buffer = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = Buffer.alloc((4 - buffer.length % 4) % 4), at = bytes; chunks.push(buffer, pad); bytes += buffer.length + pad.length; return at; };
mkdirSync(OUT, { recursive: true });
for (const path of PEOPLE) {
  const name = path.split("/")[1], sex = /Female/.test(name) ? "f" : "m", scene = load(`Avatars/${path}/Export/${name}.fbx`);
  let mesh; scene.traverse((node) => { if (node.isSkinnedMesh) mesh = node; });
  scene.updateMatrixWorld(true);
  const { bones, boneInverses } = mesh.skeleton, { geometry, bindMatrix } = mesh, at = Object.fromEntries(bones.map((bone, i) => [bone.name, i]));
  // Each bone goes with the nearest one that is kept.
  const kept = bones.map((bone) => { let node = bone; while (node && !BONES.includes(node.name)) node = node.parent; return Math.max(0, BONES.indexOf(node?.name)); });
  const mixer = new AnimationMixer(scene), { walk, idle } = CLIPS[sex];
  // Turning only: this one's own proportions stay; the hips also rise and fall.
  const only = (source, keepIt) => { const copy = source.clone(); copy.tracks = copy.tracks.filter(({ name: track }) => /quaternion$/.test(track) && keepIt(track.split(".")[0]) || track === "Bip01.position"); return copy; };
  const matrices = (source, time) => {
    mixer.stopAllAction(); const action = mixer.clipAction(source); action.reset().play(); mixer.setTime(time); scene.updateMatrixWorld(true);
    // The way walked is left out: they walk on the spot.
    const hips = scene.getObjectByName("Bip01"), shift = new Matrix4().makeTranslation(-hips.position.x, 0, -hips.position.z);
    return bones.map((bone, i) => new Matrix4().copy(OURS).multiply(shift).multiply(bone.matrixWorld).multiply(boneInverses[i]).multiply(bindMatrix));
  };
  const all = () => true, walking = only(walk, all), standing = only(idle, all), arm = /Bip01_R_(Clavicle|UpperArm|Forearm|Hand|Finger)/;
  const holding = only(walk, (bone) => !arm.test(bone)); holding.tracks.push(...HOLD.clone().tracks.filter(({ name: track }) => arm.test(track) && /quaternion$/.test(track)).map((track) => { const middle = Math.floor(track.times.length / 2) * 4; track.times = new Float32Array([0]); track.values = track.values.slice(middle, middle + 4); return track; }));
  const rest = matrices(walking, 0), fixed = kept.map((k, i) => new Matrix4().copy(rest[at[BONES[k]]]).invert().multiply(rest[i]));

  // Corners, with what small bones do to them already done.
  const { position, normal, uv, skinIndex, skinWeight } = geometry.attributes, count = position.count, seen = new Map(), corners = [], indices = [], sheetOf = new Array(count).fill("body");
  for (const { start, count: size, materialIndex } of geometry.groups) for (let i = start; i < start + size; i++) sheetOf[i] = [].concat(mesh.material)[materialIndex].name.split("_").pop();
  for (let i = 0; i < count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i), n = new Vector3().fromBufferAttribute(normal, i), sum = new Vector3(), way = new Vector3(), weights = new Map();
    for (let k = 0; k < 4; k++) { const w = skinWeight.getComponent(i, k), b = skinIndex.getComponent(i, k); if (w <= 0) continue; sum.addScaledVector(p.clone().applyMatrix4(fixed[b]), w); way.addScaledVector(n.clone().transformDirection(fixed[b]), w); weights.set(kept[b], (weights.get(kept[b]) ?? 0) + w); }
    const heavy = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4), total = heavy.reduce((a, [, w]) => a + w, 0), [left, top, wide, high] = PLACES[sheetOf[i]] ?? PLACES.body, inside = (v) => Math.min(0.998, Math.max(0.002, v));
    sum.divideScalar(total || 1);
    const corner = { p: sum, n: way.normalize(), u: left + inside(uv.getX(i)) * wide, v: top + inside(1 - uv.getY(i)) * high, heavy: heavy.map(([b, w]) => [b, w / total]) };
    const key = [sum.x.toFixed(2), sum.y.toFixed(2), sum.z.toFixed(2), corner.u.toFixed(4), corner.v.toFixed(4)].join();
    let index = seen.get(key); if (index === undefined) { seen.set(key, index = corners.length); corners.push({ ...corner, n: corner.n.clone() }); } else corners[index].n.add(corner.n);
    indices.push(index);
  }
  const places = Float32Array.from(corners.flatMap(({ p }) => [p.x, p.y, p.z])), 
    // The inside of the mouth is never seen, and would poke through the lips of a simpler mesh.
    mouth = (i) => { const [left, top, wide, high] = PLACES.head, u = (corners[i].u - left) / wide, v = (corners[i].v - top) / high; return u > 0 && u < 0.15 && v > 0.57 && v < 0.97; },
    whole = Uint32Array.from(indices.filter((_, k) => !mouth(indices[k - k % 3])));
  const fineness = (triangles) => MeshoptSimplifier.simplify(whole, places, 3, Math.min(whole.length, triangles * 3), 0.05)[0];
  const near = fineness(NEAR), far = fineness(FAR);
  // Only corners still in use, in the order they come.
  const order = new Map(), renumber = (from) => Uint16Array.from(from, (i) => { if (!order.has(i)) order.set(i, order.size); return order.get(i); }), nearIndices = renumber(near), farIndices = renumber(far);
  // Bones' matrices take corners in the mesh's own centimetres; stored in metres.
  const vertices = Buffer.alloc(order.size * 24), SPAN = 2.5;
  const own = new Matrix4().makeScale(0.01, 0.01, 0.01), back = new Matrix4().makeScale(100, 100, 100);
  for (const [i, to] of order) {
    const { p, n, u, v, heavy } = corners[i], o = to * 24; n.normalize();
    [p.x, p.y, p.z].forEach((c, k) => vertices.writeInt16LE(Math.round(c * 0.01 / SPAN * 32767), o + k * 2));
    [n.x, n.y, n.z].forEach((c, k) => vertices.writeInt8(Math.round(c * 127), o + 8 + k));
    vertices.writeUInt16LE(Math.round(u * 65535), o + 12); vertices.writeUInt16LE(Math.round(v * 65535), o + 14);
    let left = 255; heavy.forEach(([b, w], k) => { const byte = k === heavy.length - 1 ? left : Math.min(left, Math.round(w * 255)); left -= byte; vertices.writeUInt8(b, o + 16 + k); vertices.writeUInt8(byte, o + 20 + k); });
  }
  const poses = new Uint16Array(FRAMES * 3 * BONES.length * 12);
  let out = 0, low = Infinity; const kinds = [[walking, walk.duration], [standing, idle.duration], [holding, walk.duration]], frames = kinds.flatMap(([source, long]) => Array.from({ length: FRAMES }, (_, f) => { const now = matrices(source, f / FRAMES * long); return BONES.map((bone) => new Matrix4().copy(now[at[bone]]).multiply(back)); }));
  // Feet on the ground: the lowest sole while walking.
  const soles = [...order.keys()].filter((i) => corners[i].heavy[0] && /Toe0|Foot/.test(BONES[corners[i].heavy[0][0]]));
  for (const pose of frames.slice(0, FRAMES)) for (const i of soles) low = Math.min(low, corners[i].p.clone().multiplyScalar(0.01).applyMatrix4(pose[corners[i].heavy[0][0]]).z);
  for (const pose of frames) for (const matrix of pose) { const e = matrix.elements; for (let row = 0; row < 3; row++) for (let column = 0; column < 4; column++) poses[out++] = half(e[column * 4 + row] - (row === 2 && column === 3 ? low : 0)); }
  // Where the hand is that holds an umbrella.
  const hand = new Vector3(), palm = [...order.keys()].filter((i) => corners[i].heavy[0][0] === BONES.indexOf("Bip01_R_Hand"));
  for (const i of palm) hand.addScaledVector(corners[i].p.clone().multiplyScalar(0.01).applyMatrix4(frames[FRAMES * 2][BONES.indexOf("Bip01_R_Hand")]), 1 / palm.length);
  const travel = walk.tracks.find(({ name: track }) => track === "Bip01.position").values, stride = Math.abs(travel.at(-1) - travel[2]) / 100;
  list.push({ name, stride: +stride.toFixed(3), rest: +idle.duration.toFixed(2), hand: [hand.x, hand.y, hand.z - low].map((v) => +v.toFixed(3)), vertices: [keep(vertices), order.size], near: [keep(nearIndices), nearIndices.length], far: [keep(farIndices), farIndices.length], poses: keep(poses) });

  const dir = `${root}/Assets/Avatars/${path}/Textures/`, code = readFileSync(`${root}/Assets/Avatars/${path}/Export/${name}.fbx`).toString("latin1").match(/([fm]\d{3})_body/i)?.[1] ?? "";
  const { readdirSync } = await import("node:fs"), layers = [];
  for (const [sheet, [left, top, wide, high]] of Object.entries(PLACES)) {
    const file = readdirSync(dir).find((entry) => entry.includes(sheet + "_color")); if (!file) continue;
    const { data, info } = tga(dir + file);
    layers.push({ input: await sharp(data, { raw: info }).resize(Math.round(wide * SIZE), Math.round(high * SIZE), { fit: "fill" }).png().toBuffer(), left: Math.round(left * SIZE), top: Math.round(top * SIZE) });
  }
  // Colours and gaps apart: laid over one another, the gaps in hair and lashes would be filled.
  const sheet = { width: SIZE, height: SIZE, channels: 4 }, solid = await Promise.all(layers.map(async (layer) => ({ ...layer, input: await sharp(layer.input).removeAlpha().png().toBuffer() })));
  const colours = await sharp({ create: { ...sheet, background: { r: 90, g: 70, b: 55, alpha: 1 } } }).composite(solid).removeAlpha().raw().toBuffer(), gaps = await sharp({ create: { ...sheet, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).raw().toBuffer(), pixels = Buffer.alloc(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) { colours.copy(pixels, i * 4, i * 3, i * 3 + 3); pixels[i * 4 + 3] = gaps[i * 4 + 3]; }
  await sharp(pixels, { raw: sheet }).webp({ quality: 78, alphaQuality: 70, effort: 6, exact: true }).toFile(OUT + name + ".webp");
  console.log(name, code, order.size, "corners", nearIndices.length / 3, farIndices.length / 3, "triangles, stride", stride.toFixed(2), "low", low.toFixed(3));
}
writeFileSync(OUT + "people.bin", Buffer.concat(chunks));
writeFileSync(OUT + "people.json", JSON.stringify({ source: "Microsoft Rocketbox avatars, MIT licence (LICENSE.txt)", bones: BONES.length, frames: FRAMES, span: 2.5, people: list }) + "\n");
writeFileSync(OUT + "LICENSE.txt", "People in the streets: made from Microsoft Rocketbox avatars, https://github.com/microsoft/Microsoft-Rocketbox (scripts/people/build.mjs).\n\n" + readFileSync(root + "/LICENSE.md", "utf8"));
