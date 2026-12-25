/**
 * Makes public/data/people from Microsoft Rocketbox avatars (MIT licence):
 *   node scripts/people/build.mjs <clone of github.com/microsoft/Microsoft-Rocketbox>
 * Needs, outside this project's own packages: npm i --no-save three@0.170 meshoptimizer@0.22 sharp
 *
 * Per avatar: a mesh in two finenesses, fingers and faces fixed in a relaxed
 * pose; its bones at rest; and one picture that holds the textures of body,
 * head and hair. How bones turn in each clip is kept once for all women and
 * once for all men; avatars.ts works out each one's matrices from it.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
globalThis.window = globalThis; globalThis.self = globalThis; console.warn = () => undefined;
const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
const { AnimationMixer, Matrix4, Quaternion, Vector3 } = await import("three");
const { MeshoptSimplifier } = await import("meshoptimizer");
const { default: sharp } = await import("sharp");
await MeshoptSimplifier.ready;

const [root] = process.argv.slice(2), OUT = new URL("../../public/data/people/", import.meta.url).pathname;
const PEOPLE = ["Adults/Female_Adult_01", "Adults/Female_Adult_02", "Adults/Female_Adult_07", "Adults/Female_Adult_09", "Adults/Female_Adult_14", "Adults/Female_Adult_15", "Professions/Business_Female_01",
  "Adults/Male_Adult_03", "Adults/Male_Adult_05", "Adults/Male_Adult_06", "Adults/Male_Adult_08", "Adults/Male_Adult_12", "Adults/Male_Adult_13", "Professions/Business_Male_01",
  "Adults/Female_Adult_03", "Adults/Female_Adult_12", "Professions/Sports_Female_02", "Adults/Male_Adult_09", "Adults/Male_Adult_10", "Professions/Business_Male_02"];
/** Those met most in the streets of East Asia. */
const EAST = new Set(["Female_Adult_03", "Female_Adult_12", "Sports_Female_02", "Male_Adult_09", "Male_Adult_10", "Business_Male_02"]);
const BONES = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head", ...["L", "R"].flatMap((side) => ["Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0"].map((bone) => side + "_" + bone))].map((name) => "Bip01_" + name);
const NEAR = 3_400, FAR = 750, SIZE = 1024;
/** Where each texture goes in the picture: left, top, width, height in shares. */
const PLACES = { body: [0, 0, 0.625, 1], head: [0.625, 0, 0.375, 0.6], opacity: [0.625, 0.6, 0.375, 0.4] };

const load = (path) => { const file = readFileSync(root + "/Assets/" + path); return new FBXLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), ""); };
const clip = (path) => load("Animations/all_animations_max_motextr_" + path + ".max.fbx").animations[0];
/** Name, file for women and for men, frames kept, and seconds at least and at most of the stretch that is taken; whole without them. The order is that of CLIP in avatars.ts. */
const CLIPS = [
  ["walk", "xy/f_walk_neutral_01", "xy/m_walk_neutral_01", 24], ["idle", "static/f_idle_neutral_01", "static/m_idle_neutral_01", 32, 6, 8], ["umbrella", "xy/f_walk_neutral_01", "xy/m_walk_neutral_01", 24],
  ["sit", "static/f_sit_chair_idle_neutral_01", "static/m_sit_chair_idle_neutral_01", 32, 6, 9], ["sitLook", "static/f_sit_chair_idle_look_around", "static/m_sit_chair_idle_look_around", 40, 5, 8],
  ["talk", "static/f_gestic_talk_neutral_01", "static/m_gestic_talk_neutral_01", 64, 7, 9], ["listen", "static/f_gestic_listen_neutral_01", "static/m_gestic_listen_neutral_01", 40, 7, 9],
  ["phone", "static/f_cell_phone_textmessage", "static/m_cell_phone_talk_01", 40, 6, 9], ["look", "static/f_idle_look_around_01", "static/m_idle_look_around_01", 32],
];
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
const chunks = [], list = [];
let bytes = 0, shared = [];
const keep = (array) => { const buffer = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = Buffer.alloc((4 - buffer.length % 4) % 4), at = bytes; chunks.push(buffer, pad); bytes += buffer.length + pad.length; return at; };
mkdirSync(OUT, { recursive: true });

// How the hips move and every bone turns, frame after frame: [x, height, z of the hips in millimetres, 0], then a quaternion for the hips' root and each bone.
const NODES = ["Bip01", ...BONES], smooth = (t) => t * t * (3 - 2 * t);
const clips = [], turns = [];
let frames = 0;
for (const [name, women, men, count, least, most] of CLIPS) {
  const seconds = [];
  [women, men].forEach((path, sex) => {
    const source = clip(path), arm = /Bip01_R_(Clavicle|UpperArm|Forearm|Hand)$/, at = new Quaternion();
    const track = (from, node) => from.tracks.find((entry) => entry.name === node + ".quaternion"), places = source.tracks.find((entry) => entry.name === "Bip01.position"), moving = NODES.map((node) => track(source, node).createInterpolant()), held = NODES.map((node) => name === "umbrella" && arm.test(node) && track(HOLD, node));
    const place = places.createInterpolant();
    const look = (time) => ({ hips: [...place.evaluate(time)], turns: moving.map((bone, i) => { if (held[i]) { const middle = Math.floor(held[i].times.length / 2) * 4; return new Quaternion().fromArray(held[i].values, middle); } return new Quaternion().fromArray(bone.evaluate(time)).normalize(); }) });
    const apart = (a, b) => a.turns.reduce((sum, turn, i) => sum + turn.angleTo(b.turns[i]) ** 2, 0) + a.hips.reduce((sum, v, k) => sum + ((v - b.hips[k]) / 8) ** 2, 0);
    // The stretch whose end is most like its beginning, also in how it moves; its last part runs into what came before the beginning.
    let start = 0, long = source.duration, fade = 0, best = Infinity;
    if (least) {
      const STEP = 0.1, looks = Array.from({ length: Math.floor(long / STEP) + 1 }, (_, k) => look(k * STEP));
      for (let a = 6; a < looks.length - 3; a++) for (let b = a + Math.round(least / STEP); b < looks.length - 3 && b <= a + most / STEP; b++) { const worth = apart(looks[a], looks[b]) + apart(looks[a + 2], looks[b + 2]); if (worth < best) { best = worth; start = a * STEP; long = (b - a) * STEP; } }
      fade = 0.6;
    } else if (name === "look") { fade = 0.6; start = 0.6; long -= 0.6; }
    const poses = Array.from({ length: count }, (_, k) => {
      const t = k / count * long, pose = look(start + t), share = fade && t > long - fade ? smooth((t - long + fade) / fade) : 0;
      if (share) { const before = look(start + t - long); pose.turns.forEach((turn, i) => turn.slerp(before.turns[i], share)); pose.hips = pose.hips.map((v, i) => v + (before.hips[i] - v) * share); }
      return pose;
    });
    // On the spot: the way walked is left out, and whoever stands sways about the origin.
    const middle = [0, 2].map((k) => poses.reduce((sum, { hips }) => sum + hips[k], 0) / count), walks = path.startsWith("xy");
    for (const { hips, turns: now } of poses) { turns[sex] ??= []; turns[sex].push(walks ? 0 : Math.round((hips[0] - middle[0]) * 10), Math.round(hips[1] * 10), walks ? 0 : Math.round((hips[2] - middle[1]) * 10), 0, ...now.flatMap((turn) => at.copy(turn).normalize().toArray().map((v) => Math.round(v * 32767)))); }
    seconds.push(+long.toFixed(2));
    console.log(name, path, "from", start.toFixed(1), "for", long.toFixed(1), "s, ends apart by", least ? best.toFixed(3) : "-");
  });
  clips.push({ name, from: frames, frames: count, seconds }); frames += count;
}
const motion = turns.map((list) => keep(Int16Array.from(list))), FRAME = 4 + NODES.length * 4;

for (const path of PEOPLE) {
  const name = path.split("/")[1], sex = /Female/.test(name) ? 0 : 1, scene = load(`Avatars/${path}/Export/${name}.fbx`);
  let mesh; scene.traverse((node) => { if (node.isSkinnedMesh) mesh = node; });
  scene.updateMatrixWorld(true);
  const { bones, boneInverses } = mesh.skeleton, { geometry, bindMatrix } = mesh, at = Object.fromEntries(bones.map((bone, i) => [bone.name, i]));
  // Each bone goes with the nearest one that is kept.
  const kept = bones.map((bone) => { let node = bone; while (node && !BONES.includes(node.name)) node = node.parent; return Math.max(0, BONES.indexOf(node?.name)); });
  // Turning only: this one's own proportions stay; the hips also rise and fall.
  const parents = BONES.map((bone) => { const parent = NODES.indexOf(scene.getObjectByName(bone).parent.name); if (parent < 0) throw new Error("No parent for " + bone); return parent; });
  const matrices = (frame) => {
    const at = frame * FRAME, list = turns[sex];
    NODES.forEach((node, i) => { const bone = scene.getObjectByName(node); if (!i) bone.position.set(list[at] / 10, list[at + 1] / 10, list[at + 2] / 10); bone.quaternion.fromArray(list, at + 4 + i * 4).normalize(); });
    scene.updateMatrixWorld(true);
    return bones.map((bone, i) => new Matrix4().copy(OURS).multiply(bone.matrixWorld).multiply(boneInverses[i]).multiply(bindMatrix));
  };
  // Fingers and face as in the first moment of the walk.
  const mixer = new AnimationMixer(scene), first = clip(CLIPS[0][1 + sex]); first.tracks = first.tracks.filter(({ name: track }) => /quaternion$/.test(track)); mixer.clipAction(first).play(); mixer.setTime(0);
  const rest = matrices(0), fixed = kept.map((k, i) => new Matrix4().copy(rest[at[BONES[k]]]).invert().multiply(rest[i]));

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
  const vertices = Buffer.alloc((order.size + 24) * 24), SPAN = 2.5;
  const back = new Matrix4().makeScale(100, 100, 100);
  for (const [i, to] of order) {
    const { p, n, u, v, heavy } = corners[i], o = to * 24; n.normalize();
    [p.x, p.y, p.z].forEach((c, k) => vertices.writeInt16LE(Math.round(c * 0.01 / SPAN * 32767), o + k * 2));
    [n.x, n.y, n.z].forEach((c, k) => vertices.writeInt8(Math.round(c * 127), o + 8 + k));
    vertices.writeUInt16LE(Math.round(u * 65535), o + 12); vertices.writeUInt16LE(Math.round(v * 65535), o + 14);
    let left = 255; heavy.forEach(([b, w], k) => { const byte = k === heavy.length - 1 ? left : Math.min(left, Math.round(w * 255)); left -= byte; vertices.writeUInt8(b, o + 16 + k); vertices.writeUInt8(byte, o + 20 + k); });
  }
  // A telephone in the right palm, among the last corners: marked, so that it is shown only to those who use it (avatars.ts). Along the fingers, towards the palm and across, in centimetres.
  const grip = at.Bip01_R_Hand, out = new Matrix4().copy(boneInverses[grip]).multiply(bindMatrix).multiply(back).invert(), middle = [11, 4.1, 0], sizes = [7, 0.45, 3.5], phone = [];
  for (let axis = 0; axis < 3; axis++) for (const way of [-1, 1]) {
    const first = order.size + phone.length, n = new Vector3().setComponent(axis, way).transformDirection(out), [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = new Vector3(...middle); p.setComponent(axis, middle[axis] + way * sizes[axis]).setComponent(a, middle[a] + i * sizes[a]).setComponent(b, middle[b] + j * sizes[b]); phone.push([p.applyMatrix4(out), n]); }
    phone.indices = [...(phone.indices ?? []), first, first + 1, first + 2, first, first + 2, first + 3];
  }
  phone.forEach(([p, n], i) => {
    const o = (order.size + i) * 24;
    [p.x, p.y, p.z].forEach((c, k) => vertices.writeInt16LE(Math.round(c / SPAN * 32767), o + k * 2)); vertices.writeInt16LE(32767, o + 6);
    [n.x, n.y, n.z].forEach((c, k) => vertices.writeInt8(Math.round(c * 127), o + 8 + k)); vertices.writeUInt8(BONES.indexOf("Bip01_R_Hand"), o + 16); vertices.writeUInt8(255, o + 20);
  });
  const nearAll = Uint16Array.from([...nearIndices, ...phone.indices]);

  // The bones at rest: each one's place on its parent in centimetres, and the matrix that takes corners to it.
  const skeleton = new Float32Array(BONES.length * 15);
  BONES.forEach((bone, i) => { const e = new Matrix4().copy(boneInverses[at[bone]]).multiply(bindMatrix).multiply(back).elements; skeleton.set([...scene.getObjectByName(bone).position.toArray(), ...[0, 1, 2].flatMap((row) => [0, 1, 2, 3].map((column) => e[column * 4 + row]))], i * 15); });
  // Feet on the ground: the lowest sole of each clip; how high a seat is under them; where the hand with an umbrella is.
  const all = [...order.keys()].map((i) => ({ p: corners[i].p.clone().multiplyScalar(0.01), bone: corners[i].heavy[0][0] })), of = (...names) => all.filter(({ bone }) => names.some((part) => BONES[bone].endsWith(part)));
  const soles = of("Toe0", "Foot"), under = of("Pelvis", "Thigh"), palm = of("R_Hand"), posed = (frame) => matrices(frame).map((matrix) => matrix.multiply(back)), v = new Vector3();
  const low = clips.map((entry) => { let least = Infinity; for (let f = 0; f < entry.frames; f += entry.name === "walk" ? 1 : 4) { const now = posed(entry.from + f); for (const { p, bone } of soles) least = Math.min(least, v.copy(p).applyMatrix4(now[at[BONES[bone]]]).z); } return least; });
  // With an umbrella as without.
  low[2] = low[0];
  const hand = (() => { const now = posed(clips[2].from), sum = new Vector3(); for (const { p, bone } of palm) sum.addScaledVector(v.copy(p).applyMatrix4(now[at[BONES[bone]]]), 1 / palm.length); sum.z -= low[2]; return sum.toArray().map((c) => +c.toFixed(3)); })();
  const sitting = posed(clips[3].from), seat = Math.min(...under.map(({ p, bone }) => { v.copy(p).applyMatrix4(sitting[at[BONES[bone]]]); return Math.abs(v.y) < 0.12 ? v.z : Infinity; })) - low[3];
  const travel = clip(CLIPS[0][1 + sex]).tracks.find(({ name: track }) => track === "Bip01.position").values, stride = Math.abs(travel.at(-1) - travel[2]) / 100;
  list.push({ name, ...(EAST.has(name) ? { east: true } : {}), sex, stride: +stride.toFixed(3), hand, low: low.map((z) => +z.toFixed(4)), vertices: [keep(vertices), order.size + phone.length], near: [keep(nearAll), nearAll.length], far: [keep(farIndices), farIndices.length], skeleton: keep(skeleton) });
  shared = parents;

  const dir = `${root}/Assets/Avatars/${path}/Textures/`, code = readFileSync(`${root}/Assets/Avatars/${path}/Export/${name}.fbx`).toString("latin1").match(/([fm]\d{3})_body/i)?.[1] ?? "";
  const layers = [];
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
  console.log(name, code, order.size, "corners", nearIndices.length / 3, farIndices.length / 3, "triangles, stride", stride.toFixed(2), "low", low.map((z) => z.toFixed(3)).join(" "), "seat", seat.toFixed(3));
}
writeFileSync(OUT + "people.bin", Buffer.concat(chunks));
writeFileSync(OUT + "people.json", JSON.stringify({ source: "Microsoft Rocketbox avatars, MIT licence (LICENSE.txt)", bones: BONES.length, parents: shared, frames, span: 2.5, clips, motion, people: list }) + "\n");
writeFileSync(OUT + "LICENSE.txt", "People in the streets: made from Microsoft Rocketbox avatars, https://github.com/microsoft/Microsoft-Rocketbox (scripts/people/build.mjs).\n\n" + readFileSync(root + "/LICENSE.md", "utf8"));
