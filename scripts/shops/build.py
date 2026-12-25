"""
Renders the shops one looks into on foot (public/data/shops) with Blender:
    pip install bpy pillow numpy && python scripts/shops/build.py [names...]

Every shop is modelled here, from simple bodies; only the clothes on the
figures come from the people of scripts/people/build.mjs (Microsoft Rocketbox,
MIT licence). Two pictures a shop: the room, seen from EYE metres before the
window so that its opening fills the picture (cityFacade.ts throws it back on
the room's walls), and what stands in the window, seen square on, with gaps.
"""
import json, math, random, subprocess, sys, tempfile
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

ROOT = Path(__file__).resolve().parents[2] / "public/data"
OUT = ROOT / "shops"; TMP = Path(tempfile.gettempdir()) / "terrascope-shops"
WIDE, HIGH, DEEP, EYE = 4.4, 3.6, 5.5, 6.0
SHOW = 2.4  # metres of the window's height that show what stands in it
ROOM_PX, SHOW_PX = (768, 628), (768, 420)
SHOPS = ["fashion", "tailor", "bakery", "books", "flowers", "cafe", "grocer", "home"]

R = random.Random(1)
scene = None
stage = None  # objects are gathered in the room's collection or the window's

def lin(hex):
    return tuple(((int(hex[i:i + 2], 16) / 255) ** 2.2) for i in (1, 3, 5)) + (1,)

def mat(color, rough=0.6, metal=0.0, glow=0.0, kind=None, color2=None, scale=1.0, cache={}):
    key = (color, rough, metal, glow, kind, color2, scale)
    if key in cache: return cache[key]
    m = bpy.data.materials.new("m"); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if glow: b.inputs["Emission Color"].default_value = lin(color); b.inputs["Emission Strength"].default_value = glow
    if kind == "glass": b.inputs["Transmission Weight"].default_value = 0.9; b.inputs["IOR"].default_value = 1.2
    if kind in ("wood", "brick", "tiles", "speckle", "bread"):
        at = n.new("ShaderNodeTexCoord"); place = n.new("ShaderNodeMapping"); l.new(at.outputs["Object"], place.inputs[0])
        mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.inputs[6].default_value = lin(color); mix.inputs[7].default_value = lin(color2 or color)
        if kind in ("brick", "tiles"):
            t = n.new("ShaderNodeTexBrick"); place.inputs["Rotation"].default_value = (math.pi / 2, 0, 0)
            t.inputs["Color1"].default_value = lin(color); t.inputs["Color2"].default_value = lin(color2 or color); t.inputs["Mortar"].default_value = lin("#b9b2a6")
            t.inputs["Scale"].default_value = scale; t.inputs["Mortar Size"].default_value = 0.012; l.new(place.outputs[0], t.inputs[0]); l.new(t.outputs[0], b.inputs["Base Color"])
        else:
            t = n.new("ShaderNodeTexNoise"); t.inputs["Scale"].default_value = scale * (3 if kind == "wood" else 14); t.inputs["Detail"].default_value = 6
            if kind == "wood": place.inputs["Scale"].default_value = (1, 14, 14)
            ramp = n.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].position = 0.35; ramp.color_ramp.elements[1].position = 0.65
            l.new(place.outputs[0], t.inputs[0]); l.new(t.outputs[0], ramp.inputs[0]); l.new(ramp.outputs[0], mix.inputs[0]); l.new(mix.outputs[2], b.inputs["Base Color"])
    cache[key] = m
    return m

def keep(mesh, m, smooth=False, at=(0, 0, 0), turn=0.0):
    o = bpy.data.objects.new("o", mesh); stage.objects.link(o); mesh.materials.append(m)
    o.location = at; o.rotation_euler = (0, 0, turn)
    if smooth: mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    return o

def box(x0, x1, y0, y1, z0, z1, m, soft=0.0, turn=0.0):
    c = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); a, b, h = (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2
    v = [(x * a, y * b, z * h) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    me = bpy.data.meshes.new("b"); me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.update()
    o = keep(me, m, soft > 0, c, turn)
    if soft:
        d = o.modifiers.new("e", "BEVEL"); d.width = min(soft, a, b, h) * 0.98; d.segments = 4; d.limit_method = "NONE"
    return o

def lathe(at, line, m, sides=24, squash=1.0):
    """A turned body; line: (radius, height) from below."""
    v = [(r * math.cos(i / sides * 2 * math.pi), r * squash * math.sin(i / sides * 2 * math.pi), z) for r, z in line for i in range(sides)]
    f = [(k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i) for k in range(len(line) - 1) for i in range(sides)]
    f += [tuple(range(sides))[::-1], tuple((len(line) - 1) * sides + i for i in range(sides))]
    me = bpy.data.meshes.new("l"); me.from_pydata(v, [], f); me.update()
    return keep(me, m, True, at)

def cyl(x, y, z0, z1, r, m, sides=20): return lathe((x, y, z0), [(r, 0), (r, z1 - z0)], m, sides)
def rod(a, b, r, m):
    a, b = Vector(a), Vector(b); o = lathe((0, 0, 0), [(r, 0), (r, (b - a).length)], m, 8)
    o.matrix_world = Matrix.Translation(a) @ (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4(); return o

def ball(x, y, z, rx, ry, rz, m, rough=0.0, turn=0.0):
    """An ellipsoid, uneven by `rough`."""
    N, K, a = 18, 10, R.random() * 9
    v = []
    for k in range(K + 1):
        p = math.pi * k / K
        for i in range(N):
            t = 2 * math.pi * i / N; w = 1 + rough * (math.sin(3 * t + a) * math.sin(2 * p + a) + 0.6 * math.sin(5 * t + 4 * p + a))
            v.append((rx * w * math.sin(p) * math.cos(t), ry * w * math.sin(p) * math.sin(t), -rz * w * math.cos(p)))
    f = [(k * N + i, k * N + (i + 1) % N, (k + 1) * N + (i + 1) % N, (k + 1) * N + i) for k in range(K) for i in range(N)]
    me = bpy.data.meshes.new("s"); me.from_pydata(v, [], f); me.update(); me.validate()
    return keep(me, m, True, (x, y, z), turn)

def lamp(x, y, z, size, watts, color=(1, 0.86, 0.68), spot=False):
    d = bpy.data.lights.new("l", "SPOT" if spot else "AREA"); d.energy = watts; d.color = color
    if spot: d.spot_size = 1.3; d.spot_blend = 0.7; d.shadow_soft_size = size
    else: d.size = size
    o = bpy.data.objects.new("l", d); scene.collection.objects.link(o); o.location = (x, y, z); return o

# ---- what shops are made of
PASTEL = ["#e8e0d2", "#c9b79c", "#8c9aa8", "#b56b5a", "#54616e", "#d9c3b8", "#6f7f66", "#2f3540", "#c98f4e", "#f1ece2", "#7c4a3f", "#3f5876"]
def cloth(): return mat(R.choice(PASTEL), 0.9)

def garment(x, y, z, long, wide, m, turn=0.0):
    """Hangs from a rail at z, seen from its narrow side when turn is 0: shoulders, folds, a hem."""
    N, K, a = 28, 9, R.random() * 9; v = []
    for k in range(K + 1):
        t = k / K; w = wide * (0.30 + 0.70 * min(1, t * 6)) * (1 + 0.10 * t); d = 0.035 + 0.02 * t
        for i in range(N):
            s = 2 * math.pi * i / N; fold = 1 + 0.35 * t * math.sin(5 * s + a) + 0.15 * math.sin(9 * s + 2 * a + 3 * t)
            v.append((d * math.cos(s) * fold, w / 2 * math.sin(s) * (1 + 0.03 * math.sin(7 * s + a)), -0.06 - t * long))
    f = [(k * N + i, (k + 1) * N + i, (k + 1) * N + (i + 1) % N, k * N + (i + 1) % N) for k in range(K) for i in range(N)]
    me = bpy.data.meshes.new("g"); me.from_pydata(v, [], f); me.update()
    keep(me, m, True, (x, y, z), turn); return rod((x, y, z - 0.07), (x, y, z + 0.02), 0.004, mat("#b9b9b9", 0.3, 1))

def rail(x0, x1, y, z, long=0.95, legs=True):
    iron = mat("#1d1d1f", 0.35, 0.8); rod((x0, y, z), (x1, y, z), 0.014, iron)
    if legs:
        for x in (x0, x1): rod((x, y, 0), (x, y, z), 0.014, iron); rod((x, y - 0.22, 0.02), (x, y + 0.22, 0.02), 0.014, iron)
    x, m = x0 + 0.08, cloth()
    while x < x1 - 0.06:
        if R.random() < 0.3: m = cloth()
        garment(x, y, z, long * R.uniform(0.75, 1.05), 0.46, m, R.uniform(-0.15, 0.15)); x += R.uniform(0.055, 0.10)

def folded(x, y, z, count, wide=0.30):
    for _ in range(count): h = R.uniform(0.028, 0.045); box(x - wide / 2, x + wide / 2, y - 0.15, y + 0.15, z, z + h, cloth(), 0.016, R.uniform(-0.05, 0.05)); z += h

def shelving(x0, x1, y0, y1, levels, m, back=True, fill=None, side=False, thick=0.03):
    """Boards at `levels`; fill(along, depth middle, height, free height) puts something on each."""
    top = levels[-1] + 0.02
    if side:
        for y in (y0, y1): box(x0, x1, y - thick / 2, y + thick / 2, 0, top, m)
        if back: box(*((x0 - 0.01, x0 + 0.005) if x0 < 0 else (x1 - 0.005, x1 + 0.01)), y0, y1, 0, top, m)
    else:
        for x in np.linspace(x0, x1, max(2, round((x1 - x0) / 1.1) + 1)): box(x - thick / 2, x + thick / 2, y0, y1, 0, top, m)
        if back: box(x0, x1, y1 - 0.01, y1 + 0.01, 0, top, m)
    for k, z in enumerate(levels):
        box(x0, x1, y0, y1, z - thick, z, m)
        if fill and k + 1 < len(levels): fill(z, levels[k + 1] - z - thick)

INK = ["#7d2b2b", "#25405e", "#2f5143", "#c9a45b", "#d8d0be", "#3b3532", "#8f5a33", "#5a3a56", "#b8553a", "#1f2a33", "#a9b2a5", "#e6e0d0", "#4a6a7a"]
def books(x0, x1, y, z, high, side=False, deep=0.20):
    s = x0
    while s < x1 - 0.02:
        if R.random() < 0.04: s += R.uniform(0.05, 0.16); continue
        w, h, m = R.uniform(0.014, 0.045), min(high * 0.95, R.uniform(0.19, 0.29)), mat(R.choice(INK), 0.55); d = deep * R.uniform(0.75, 0.95)
        (box(y - d / 2, y + d / 2, s, s + w * 0.95, z, z + h, m) if side else box(s, s + w * 0.95, y - d / 2, y + d / 2, z, z + h, m))
        s += w

def pile(x, y, z, count, turn=0.0):
    for _ in range(count): h = R.uniform(0.02, 0.05); box(x - 0.08, x + 0.08, y - 0.115, y + 0.115, z, z + h, mat(R.choice(INK), 0.45), 0.003, turn + R.uniform(-0.2, 0.2)); z += h
    return z

CRUST = [("#b9722f", "#8a4a1c"), ("#d09a55", "#a5642a"), ("#9c5a26", "#6d3815"), ("#e0b877", "#b67a38")]
def bread(): a, b = R.choice(CRUST); return mat(a, 0.65, kind="bread", color2=b, scale=0.6)
def loaves(x0, x1, y, z, kind=None):
    x = x0; kind = kind or R.choice(["round", "long", "small"])
    while x < x1 - 0.04:
        if kind == "round": ball(x + 0.11, y, z + 0.065, 0.11, 0.11, 0.075, bread(), 0.04); x += 0.225
        elif kind == "long": ball(x + 0.045, y, z + 0.035, 0.038, 0.24, 0.04, bread(), 0.03); x += 0.085
        else:
            for d in (-0.08, 0.08): ball(x + 0.05, y + d, z + 0.03, 0.05, 0.06, 0.04, bread(), 0.08)
            x += 0.115

def cake(x, y, z, r=0.13):
    cyl(x, y, z, z + 0.09, 0.02, mat("#e9e6e0", 0.2)); lathe((x, y, z + 0.09), [(0.02, 0), (r * 1.25, 0.012), (r * 1.25, 0.02)], mat("#f4f2ee", 0.15)); c = R.choice(["#f3e3cf", "#5b3423", "#e7b7b9", "#f6efe2", "#c66a5a"])
    lathe((x, y, z + 0.11), [(r, 0), (r, 0.07), (r * 0.96, 0.085), (0.001, 0.088)], mat(c, 0.4))
    for i in range(9): a = i / 9 * 2 * math.pi; ball(x + math.cos(a) * r * 0.75, y + math.sin(a) * r * 0.75, z + 0.205, 0.018, 0.018, 0.018, mat(R.choice(["#a8202a", "#f5ead8", "#4b1f2e"]), 0.25))

def bottle(x, y, z, m=None):
    r, h = R.uniform(0.032, 0.040), R.uniform(0.26, 0.32); m = m or mat(R.choice(["#1f3a24", "#3a1c14", "#5a6b3a", "#8a5a22", "#d8d2b8", "#20303c"]), 0.08)
    lathe((x, y, z), [(r, 0), (r, h * 0.6), (r * 0.4, h * 0.76), (r * 0.36, h)], m, 14); lathe((x, y, z + h * 0.2), [(r * 1.02, 0), (r * 1.02, h * 0.28)], mat(R.choice(["#efe8d6", "#d9c79a", "#f5f3ee"]), 0.8), 14)

PETAL = ["#d9486a", "#f0b9c4", "#f6f1e6", "#e8a33a", "#b83a3a", "#8a5fa8", "#f0d56a", "#e87a4e", "#cfd8f0"]
def bouquet(x, y, z, size=0.2, stems=26, color=None, tall=0.28):
    green = [mat(c, 0.7) for c in ("#3f6a35", "#5b8044", "#2f5330")]; colors = [color or R.choice(PETAL) for _ in range(2)]
    for i in range(stems):
        a, u = R.random() * 6.283, math.sqrt(R.random()); px, py, pz = x + math.cos(a) * u * size, y + math.sin(a) * u * size, z + tall + size * 0.8 * (1 - u * u) + R.uniform(-0.03, 0.03)
        rod((x + (px - x) * 0.2, y + (py - y) * 0.2, z), (px, py, pz), 0.004, green[0])
        r = size * R.uniform(0.13, 0.24); m = mat(R.choice(colors), 0.7)
        for k in range(6): b = k / 6 * 6.283 + a; ball(px + math.cos(b) * r * 0.55, py + math.sin(b) * r * 0.55, pz, r * 0.62, r * 0.62, r * 0.30, m, 0.1)
        ball(px, py, pz + r * 0.15, r * 0.45, r * 0.45, r * 0.4, m)
    for i in range(stems):
        a, u = R.random() * 6.283, R.uniform(0.5, 1.15); ball(x + math.cos(a) * u * size, y + math.sin(a) * u * size, z + tall * R.uniform(0.5, 1.0), 0.05, 0.022, 0.012, R.choice(green), 0, a)

def plant(x, y, z, high, leaves=60):
    green = [mat(c, 0.45) for c in ("#2f5a30", "#417041", "#5a8a48")]
    for i in range(leaves):
        a, u = R.random() * 6.283, R.uniform(0.2, 1); end = Vector((x + math.cos(a) * u * high * 0.42, y + math.sin(a) * u * high * 0.42, z + high * (1 - 0.55 * u * u) * R.uniform(0.6, 1)))
        rod((x, y, z), end, 0.004, green[0]); o = ball(*end, high * 0.11, high * 0.05, 0.006, R.choice(green), 0, a); o.rotation_euler = (0, R.uniform(-0.2, 0.7), a)

def pot(x, y, z, r=0.13, h=0.22, color=None): lathe((x, y, z), [(r * 0.72, 0), (r, h), (r * 1.05, h), (r * 1.05, h + 0.02), (r * 0.9, h + 0.02), (r * 0.88, h - 0.03)], mat(color or R.choice(["#b46a45", "#d9d4c8", "#4d5459", "#8a8f86", "#c9b28a"]), 0.7))

def table(x, y, m, r=0.33, high=0.74): cyl(x, y, high - 0.03, high, r, m); cyl(x, y, 0.02, high, 0.025, mat("#1b1b1d", 0.4, 0.7)); cyl(x, y, 0, 0.02, 0.2, mat("#1b1b1d", 0.4, 0.7))
def chair(x, y, turn, m):
    c, s = math.cos(turn), math.sin(turn); at = lambda a, b: (x + a * c - b * s, y + a * s + b * c); iron = mat("#1b1b1d", 0.4, 0.7)
    box(x - 0.2, x + 0.2, y - 0.2, y + 0.2, 0.43, 0.47, m, 0.02, turn)
    for a in (-0.17, 0.17):
        for b in (-0.17, 0.17): p = at(a, b); rod((*p, 0), (*p, 0.86 if b > 0 else 0.44), 0.012, iron)
    p = at(0, 0.18); box(p[0] - 0.19, p[0] + 0.19, p[1] - 0.012, p[1] + 0.012, 0.66, 0.86, m, 0.01, turn)

def pendant(x, y, z, r=0.16, color="#22262a"):
    rod((x, y, z + r), (x, y, HIGH), 0.006, mat("#111111", 0.5)); lathe((x, y, z), [(r, 0), (r * 0.8, r * 0.55), (r * 0.25, r * 0.95), (0.02, r)], mat(color, 0.35)); ball(x, y, z + 0.02, 0.05, 0.05, 0.05, mat("#ffdca8", 0.5, glow=14))

def crate(x, y, z, m, fruit, r, wide=0.42, deep=0.32):
    w, d = wide / 2, deep / 2
    for a, b, c, e in ((x - w, x + w, y - d - 0.01, y - d), (x - w, x + w, y + d, y + d + 0.01), (x - w - 0.01, x - w, y - d, y + d), (x + w, x + w + 0.01, y - d, y + d)): box(a, b, c, e, z, z + 0.13, m)
    box(x - w, x + w, y - d, y + d, z, z + 0.05, m); ms = [mat(c, 0.3) for c in fruit]
    for layer in range(2):
        for i in range(int(wide / (2 * r))):
            for j in range(int(deep / (2 * r))): ball(x - w + r * (2 * i + 1) + R.uniform(-1, 1) * r * 0.2, y - d + r * (2 * j + 1) + R.uniform(-1, 1) * r * 0.2, z + 0.07 + r + layer * r * 1.5, r, r, r * R.uniform(0.85, 1.1), R.choice(ms), 0.03)

# ---- figures in real clothes
def poses(name):
    """All poses of one of the people, worked out by the page's own code (needs node)."""
    code = f"""import {{ poseRows }} from "{ROOT.parents[1] / 'src/fireworks/avatarPoses.ts'}"; import {{ readFileSync }} from "node:fs";
        const at = "{ROOT / 'people'}/", list = JSON.parse(readFileSync(at + "people.json", "utf8")), bin = readFileSync(at + "people.bin");
        process.stdout.write(Buffer.from(poseRows(list, list.people.find((one) => one.name === "{name}"), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)).buffer));"""
    return np.frombuffer(subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, check=True).stdout, np.float16).reshape(LIST["frames"], LIST["bones"], 3, 4)
LIST = json.loads((ROOT / "people/people.json").read_text()); BIN = (ROOT / "people/people.bin").read_bytes()
def figure(name, x, y, z, turn, skin="#e6ded2", frame=0, clip=1):
    who = next(p for p in LIST["people"] if p["name"] == name); at, n = who["vertices"]
    raw = np.frombuffer(BIN, np.uint8, n * 24, at).reshape(n, 24); p = raw[:, :6].copy().view(np.int16).reshape(n, 3) / 32767 * LIST["span"]
    uv = raw[:, 12:16].copy().view(np.uint16).reshape(n, 2) / 65535; bones, weights = raw[:, 16:20], raw[:, 20:24] / 255
    pose = poses(name)[LIST["clips"][clip]["from"] + frame].astype(float)
    q = np.einsum("nij,nj->ni", (pose[bones] * weights[:, :, None, None]).sum(1), np.c_[p, np.ones(n)])
    tri = np.frombuffer(BIN, np.uint16, who["near"][1], who["near"][0]).reshape(-1, 3)
    me = bpy.data.meshes.new(name); me.from_pydata(q.tolist(), [], tri.tolist()); me.update()
    layer = me.uv_layers.new(); layer.data.foreach_set("uv", np.c_[uv[tri.ravel(), 0], 1 - uv[tri.ravel(), 1]].ravel())
    # Skin and hair become the figure's own smooth surface; only the clothes stay.
    picture = np.asarray(Image.open(ROOT / f"people/{name}.webp").convert("RGB")).astype(float) / 255; r, g, b = picture[..., 0], picture[..., 1], picture[..., 2]
    step = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1); bare = step(0.10, 0.2, r - b) * step(0.02, 0.07, g - b) * step(0.02, 0.08, r - g); bare[:, 640:] = 1
    own = np.array([int(skin[i:i + 2], 16) / 255 for i in (1, 3, 5)]); done = picture * (1 - bare[..., None]) + own * bare[..., None]
    file = TMP / f"{name}.png"; Image.fromarray((done * 255).astype(np.uint8)).save(file)
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(str(file)); b_ = m.node_tree.nodes["Principled BSDF"]
    m.node_tree.links.new(t.outputs[0], b_.inputs["Base Color"]); b_.inputs["Roughness"].default_value = 0.7
    return keep(me, m, True, (x, y, z), turn)

# ---- the rooms
def shell(floor, walls, back=None, ceiling="#efece6"):
    t = 0.1
    box(-WIDE / 2, WIDE / 2, 0, DEEP, -t, 0, floor); box(-WIDE / 2, WIDE / 2, 0, DEEP, HIGH, HIGH + t, mat(ceiling, 0.9))
    box(-WIDE / 2 - t, -WIDE / 2, 0, DEEP, 0, HIGH, walls); box(WIDE / 2, WIDE / 2 + t, 0, DEEP, 0, HIGH, walls); box(-WIDE / 2, WIDE / 2, DEEP, DEEP + t, 0, HIGH, back or walls)
    for x in (-1.1, 1.1):
        for y in (1.1, 2.6, 4.2): cyl(x, y, HIGH - 0.02, HIGH - 0.005, 0.07, mat("#fff0d6", 0.5, glow=9)); lamp(x, y, HIGH - 0.06, 0.5, 26)
def sides(panel, put, levels=(0.95, 1.35, 1.75, 2.15), wood=None, to=1.55, high=0.9, near=0.12):
    """The side walls next to the window, which one sees from aslant: panelling below, thin shelves above; put(across the wall, along it, height, side)."""
    for side in (-1, 1):
        x = side * WIDE / 2; box(min(x, x - side * 0.02), max(x, x - side * 0.02), 0, DEEP, 0, high, panel); box(min(x, x - side * 0.035), max(x, x - side * 0.035), 0, DEEP, high, high + 0.04, panel)
        for y in np.arange(0.3, DEEP, 0.6): box(min(x, x - side * 0.03), max(x, x - side * 0.03), y - 0.03, y + 0.03, 0.12, high, panel)
        if not put: continue
        for z in levels:
            box(min(x, x - side * 0.16), max(x, x - side * 0.16), near, to, z - 0.025, z, wood or panel); y = near + 0.08
            while y < to - 0.06: y += put(x - side * 0.09, y, z, side)
def framed(y, z, w, h, colors):
    """Pictures on both side walls."""
    for side in (-1, 1):
        x = side * WIDE / 2; a = lambda t: (min(x - side * 0.02, x - side * t), max(x - side * 0.02, x - side * t)); box(*a(0.045), y, y + w, z, z + h, WALNUT()); box(*a(0.05), y + 0.04, y + w - 0.04, z + 0.04, z + h - 0.04, mat("#f2ecdf", 0.7))
        for k in range(5): c = R.choice(colors); u, v = R.uniform(0.15, 0.6) * w, R.uniform(0.15, 0.6) * h; box(*a(0.052 + 0.001 * k), y + u, y + u + 0.28 * w, z + v, z + v + 0.28 * h, mat(c, 0.8))
OAK = lambda s=1.0: mat("#b48a5c", 0.5, kind="wood", color2="#94683d", scale=s)
WALNUT = lambda: mat("#6b4529", 0.45, kind="wood", color2="#4a2d1a")
PLINTH = lambda m, h=0.5: box(-WIDE / 2, WIDE / 2, 0.15, 1.25, 0, h, m)

def fashion(show):
    if show:
        PLINTH(mat("#e9e5dd", 0.6), 0.42)
        for name, x, turn, f in (("Female_Adult_14", -1.35, 2.9, 3), ("Female_Adult_09", 0.05, 3.35, 9), ("Female_Adult_02", 1.4, 2.95, 15)): figure(name, x, 0.7, 0.42, turn, frame=f)
        box(0.55, 0.85, 0.55, 0.85, 0.42, 0.95, mat("#d8d2c6", 0.6)); box(0.60, 0.82, 0.62, 0.78, 0.95, 1.13, mat("#7a3b2c", 0.4), 0.03); return
    shell(OAK(), mat("#cbbba6", 0.9), mat("#c9b8a4", 0.9)); sides(mat("#a8927a", 0.7), lambda x, y, z, s: (folded(x, y + 0.08, z, R.randint(2, 5), 0.13) or 0.36), wood=OAK()); iron = mat("#c8a765", 0.3, 0.9)
    rail(-2.05, -0.35, 5.0, 1.65, legs=False); rail(0.4, 2.05, 5.0, 1.65, legs=False); rail(-0.9, 0.9, 3.0, 1.45)
    for x in (-2.18, 1.86): shelving(x, x + 0.32, 1.9, 4.2, [0.35, 0.8, 1.25, 1.7, 2.15], OAK(), side=True, fill=lambda z, h, x=x: [folded(x + 0.16, y, z, R.randint(3, 6), 0.26) for y in np.arange(2.15, 4.1, 0.36)])
    box(-0.32, 0.32, 5.42, 5.46, 0.3, 2.2, mat("#c9d3d8", 0.05, 1)); box(-0.36, 0.36, 5.44, 5.48, 0.26, 2.24, iron)

def tailor(show):
    if show:
        PLINTH(WALNUT(), 0.45)
        for name, x, turn, f in (("Male_Adult_03", -1.25, 3.4, 2), ("Business_Male_01", 0.55, 2.85, 12)): figure(name, x, 0.7, 0.45, turn, "#3a3532", f)
        for k, x in enumerate((1.45, 1.9)): cyl(x, 0.7, 0.45, 0.85 + 0.25 * k, 0.03, mat("#b8975a", 0.3, 0.9)); cyl(x, 0.7, 0.85 + 0.25 * k, 0.87 + 0.25 * k, 0.16, WALNUT())
        for d in (-0.05, 0.05): ball(1.45 + d, 0.66, 0.92, 0.042, 0.135, 0.05, mat("#4a2413", 0.2))
        lathe((1.9, 0.7, 1.12), [(0.17, 0), (0.17, 0.008), (0.09, 0.015), (0.088, 0.10), (0.07, 0.115)], mat("#54483a", 0.85)); return
    shell(mat("#5b3b26", 0.4, kind="wood", color2="#432a1a"), mat("#3d5549", 0.85), mat("#3d5549", 0.85), "#d8d2c4"); sides(WALNUT(), lambda x, y, z, s: (folded(x, y + 0.08, z, R.randint(2, 5), 0.13) or 0.34), wood=WALNUT())
    for x0 in (-2.1, 0.55): shelving(x0, x0 + 1.55, 5.05, 5.4, [0.4, 0.85, 1.3, 1.75, 2.2], WALNUT(), fill=lambda z, h, x0=x0: [folded(x, 5.2, z, R.randint(3, 6)) for x in np.arange(x0 + 0.22, x0 + 1.5, 0.37)])
    for side in (-1, 1): x = side * 1.95; rod((x, 1.4, 1.7), (x, 4.6, 1.7), 0.014, mat("#b8975a", 0.3, 0.9)); [garment(x, y, 1.7, 0.85, 0.46, mat(R.choice(["#23262c", "#3a4048", "#5a4a3a", "#2c3a4a", "#6a6458", "#1c1c1e"]), 0.9), math.pi / 2 + R.uniform(-0.1, 0.1)) for y in np.arange(1.5, 4.5, 0.085)]
    box(-0.75, 0.75, 2.7, 3.5, 0, 0.9, WALNUT(), 0.02); [folded(x, 3.1, 0.9, R.randint(2, 5)) for x in (-0.5, -0.1, 0.35)]
    box(-0.4, 0.4, 5.44, 5.47, 0.3, 2.3, mat("#c9d3d8", 0.05, 1)); pendant(0, 3.1, 2.3, 0.2, "#b8975a")

def bakery(show):
    if show:
        PLINTH(OAK(), 0.55); box(-2.2, 2.2, 0.75, 1.2, 0.55, 0.85, OAK()); basket = mat("#a87c48", 0.8, kind="wood", color2="#7d5528", scale=3)
        for x in (-1.75, -1.1): lathe((x, 0.45, 0.55), [(0.2, 0), (0.27, 0.13), (0.26, 0.14)], basket); [ball(x + R.uniform(-0.15, 0.15), 0.45 + R.uniform(-0.12, 0.12), 0.70 + 0.03 * k, 0.09, 0.06, 0.05, bread(), 0.07, R.random() * 3) for k in range(5)]
        for k, x in enumerate((-0.35, 0.3, 0.95)): cake(x, 0.45, 0.55 + 0.08 * (k % 2))
        for x in np.arange(-1.9, 0.2, 0.26): ball(x, 0.95, 0.94, 0.12, 0.13, 0.09, bread(), 0.05)
        for x in np.arange(1.35, 2.1, 0.07): o = ball(x, 0.6, 0.92, 0.036, 0.036, 0.36, bread(), 0.02); o.rotation_euler = (R.uniform(-0.12, 0.12), R.uniform(-0.12, 0.12), 0)
        lathe((1.7, 0.6, 0.55), [(0.36, 0), (0.42, 0.32), (0.41, 0.33)], basket); [cake(x, 0.95, 0.85, 0.11) for x in (0.45, 0.85)]; return
    shell(mat("#cfc6b6", 0.5, kind="tiles", color2="#bdb3a1", scale=2.2), mat("#d9c8a8", 0.8), mat("#f2efe6", 0.25, kind="tiles", color2="#e6e1d4", scale=3.4))
    sides(mat("#7f8f80", 0.6), lambda x, y, z, s: (ball(x, y + 0.05, z + 0.05, 0.055, 0.075, 0.055, bread(), 0.05) and 0.165), wood=OAK())
    for x0 in (-2.05, 0.1): shelving(x0, x0 + 1.95, 5.0, 5.42, [0.95, 1.35, 1.75, 2.15, 2.55], OAK(), back=False, fill=lambda z, h, x0=x0: loaves(x0 + 0.06, x0 + 1.9, 5.2, z))
    box(-1.9, 1.3, 3.3, 3.95, 0, 0.95, mat("#e8e2d4", 0.4)); box(-1.95, 1.35, 3.25, 4.0, 0.95, 1.0, OAK()); box(-1.7, 0.4, 3.28, 3.31, 0.35, 0.85, mat("#fff1d8", 0.5, glow=0.7)); loaves(-1.6, 0.35, 3.26, 0.42, "small"); loaves(-1.6, 0.35, 3.26, 0.64, "small")
    box(-1.75, 0.3, 3.35, 3.8, 1.0, 1.02, mat("#ffffff", 0.2)); [cake(x, 3.6, 1.02) for x in np.arange(-1.5, 0.3, 0.42)]
    for x in (-1.3, 0, 1.3): pendant(x, 3.5, 2.25, 0.17, "#d8b25a")
    box(0.7, 1.05, 3.5, 3.8, 1.0, 1.25, mat("#2a2c2e", 0.3)); shelving(-2.15, -1.85, 1.2, 2.9, [0.4, 0.85, 1.3, 1.75], OAK(), side=True, fill=lambda z, h: [bottle(-2.0, y, z) for y in np.arange(1.35, 2.8, 0.11)])

def books_(show):
    if show:
        PLINTH(WALNUT(), 0.5); box(-2.2, 2.2, 0.8, 1.2, 0.5, 0.8, WALNUT())
        for x in np.arange(-1.95, 2.0, 0.34):
            if R.random() < 0.8: o = box(x - 0.085, x + 0.085, 0.99, 1.015, 0.8, 1.06, mat(R.choice(INK), 0.35)); o.rotation_euler = (-0.16, 0, 0); box(x - 0.05, x + 0.05, 0.972, 0.976, 0.96, 0.98, mat("#e9dfc4", 0.5)).rotation_euler = (-0.16, 0, 0)
        for x in np.arange(-1.9, 2.0, 0.42):
            top = pile(x, 0.5, 0.5, R.randint(2, 6), R.uniform(-0.3, 0.3))
            if R.random() < 0.6: o = box(x - 0.08, x + 0.08, 0.52, 0.545, top, top + 0.24, mat(R.choice(INK), 0.35)); o.rotation_euler = (-0.18, 0, 0.1)
        lathe((1.75, 0.95, 0.8), [(0.09, 0), (0.09, 0.02), (0.015, 0.03), (0.015, 0.42)], mat("#b8975a", 0.3, 0.9)); lathe((1.75, 0.95, 1.18), [(0.17, 0), (0.09, 0.2)], mat("#f6e2b8", 0.8, glow=1.6)); return
    shell(mat("#7a5232", 0.45, kind="wood", color2="#5a3a20"), mat("#c7b897", 0.9)); wood = WALNUT(); sides(wood, lambda x, y, z, s: (books(y, 1.5, x, z, 0.33, side=True, deep=0.15) or 9), levels=(0.98, 1.34, 1.70, 2.06, 2.42), to=1.55, wood=wood); levels = [0.12, 0.48, 0.84, 1.20, 1.56, 1.92, 2.28, 2.64]
    shelving(-2.15, 2.15, 5.1, 5.42, levels, wood, fill=lambda z, h: books(-2.1, 2.1, 5.25, z, h))
    for x in (-2.17, 1.87): shelving(x, x + 0.3, 1.7, 5.0, levels, wood, side=True, fill=lambda z, h, x=x: books(1.75, 4.95, x + 0.15, z, h, side=True))
    for y in (2.2, 3.7):
        box(-0.85, 0.85, y - 0.42, y + 0.42, 0.72, 0.77, OAK()); [box(x - 0.03, x + 0.03, b - 0.03, b + 0.03, 0, 0.72, OAK()) for x in (-0.78, 0.78) for b in (y - 0.36, y + 0.36)]
        for x in np.arange(-0.7, 0.8, 0.24):
            for d in (-0.22, 0.12): pile(x, y + d, 0.77, R.randint(1, 5))
        pendant(0, y, 2.2, 0.2, "#2f5143")

def flowers(show):
    zinc = "#8b9296"
    if show:
        PLINTH(mat("#6d7468", 0.7, kind="wood", color2="#5a6156"), 0.4); [box(-2.2, 2.2, y, y + 0.35, 0.4, h, OAK()) for y, h in ((0.62, 0.62), (0.95, 0.9))]
        for x in np.arange(-1.9, 2.1, 0.47): pot(x, 0.40, 0.40, 0.11, 0.2, zinc); bouquet(x, 0.40, 0.56, 0.17, 20, tall=0.2)
        for x in np.arange(-1.7, 2.1, 0.52): pot(x, 0.80, 0.62, 0.12, 0.24, R.choice([zinc, "#b46a45"])); bouquet(x, 0.80, 0.82, 0.2, 24, tall=0.26)
        for x in np.arange(-1.9, 2.1, 0.6): pot(x, 1.1, 0.9, 0.13, 0.24); (plant(x, 1.1, 1.12, R.uniform(0.5, 0.8), 40) if R.random() < 0.55 else bouquet(x, 1.1, 1.12, 0.21, 24, tall=0.32))
        return
    shell(mat("#a7a39a", 0.6, kind="speckle", color2="#8f8b82"), mat("#b9c4ab", 0.9), mat("#b8674a", 0.85, kind="brick", color2="#9c5238", scale=4.6))
    sides(mat("#5f7260", 0.7), lambda x, y, z, s: (pot(x, y + 0.06, z, 0.055, 0.09), plant(x, y + 0.06, z + 0.08, 0.26, 16)) and 0.24, levels=(1.0, 1.5, 2.0), wood=OAK())
    for k, (y, h) in enumerate(((4.3, 0.35), (4.7, 0.75), (5.1, 1.15))):
        box(-2.1, 2.1, y, y + 0.4, 0, h, OAK())
        for x in np.arange(-1.9, 2.0, 0.44): pot(x, y + 0.2, h, 0.13, 0.26, zinc); bouquet(x, y + 0.2, h + 0.22, 0.2, 18, tall=0.28)
    for side in (-1, 1):
        for y in (1.7, 2.4, 3.1, 3.8): pot(side * 1.8, y, 0, 0.2, 0.34); plant(side * 1.8, y, 0.32, R.uniform(0.9, 1.5), 60)
    box(-0.7, 0.7, 2.6, 3.2, 0, 0.92, OAK()); bouquet(-0.35, 2.9, 0.92, 0.2, 24, tall=0.1); box(0.2, 0.55, 2.75, 3.05, 0.92, 0.94, mat("#c9a77a", 0.9)); [pendant(x, 2.9, 2.3, 0.18, "#4c5a4a") for x in (-0.5, 0.5)]
    for x in np.arange(-1.8, 1.9, 0.6): o = [rod((x, 5.2, 3.5), (x, 5.2, 2.75), 0.004, mat("#333333")), plant(x, 5.2, 2.45, 0.45, 40), pot(x, 5.2, 2.35, 0.1, 0.14)]

def cafe(show):
    if show:
        wood = WALNUT(); box(-2.2, 2.2, 0.55, 1.0, 0.98, 1.03, wood); [box(x - 0.02, x + 0.02, 0.6, 0.95, 0, 0.98, mat("#1b1b1d", 0.4, 0.7)) for x in (-2.1, -0.7, 0.7, 2.1)]
        for x in (-1.6, -0.35, 0.75): lathe((x, 0.75, 1.03), [(0.06, 0), (0.075, 0.012), (0.03, 0.014)], mat("#f3f0ea", 0.2)); lathe((x, 0.75, 1.045), [(0.022, 0), (0.042, 0.06), (0.04, 0.06)], mat("#f3f0ea", 0.2))
        pot(1.75, 0.75, 1.03, 0.1, 0.15); plant(1.75, 0.75, 1.17, 0.55, 45); pot(-2.0, 0.78, 1.03, 0.08, 0.12); plant(-2.0, 0.78, 1.14, 0.35, 34); cake(0.2, 0.75, 1.03, 0.11); box(-1.15, -0.93, 0.68, 0.84, 1.03, 1.05, mat("#efe8d6", 0.8), turn=0.3)
        for x in (-1.5, 0, 1.5): lathe((x, 0.35, 0.66), [(0.17, 0), (0.17, 0.045), (0.15, 0.05)], wood); [rod((x + 0.05 * a, 0.35 + 0.05 * b, 0.66), (x + 0.17 * a, 0.35 + 0.17 * b, 0), 0.012, mat("#1b1b1d", 0.4, 0.7)) for a in (-1, 1) for b in (-1, 1)]
        for x in (-1.1, 1.1): rod((x, 0.8, 2.4), (x, 0.8, 2.15), 0.006, mat("#111111")); ball(x, 0.8, 2.05, 0.11, 0.11, 0.11, mat("#ffdba0", 0.4, glow=3.5))
        return
    shell(mat("#8a5f3c", 0.45, kind="wood", color2="#6b4528"), mat("#bfa98a", 0.9), mat("#a85b40", 0.85, kind="brick", color2="#8c4630", scale=4.6), "#4a4440")
    sides(mat("#33443d", 0.6), None, high=1.1); framed(0.25, 1.35, 0.5, 0.7, ["#a85b40", "#33443d", "#c9a45b"]); framed(0.95, 1.5, 0.4, 0.5, ["#25405e", "#d9a23a", "#7d2b2b"])
    shelving(-1.9, 1.2, 5.1, 5.4, [1.25, 1.65, 2.05, 2.45], WALNUT(), back=False, fill=lambda z, h: [bottle(x, 5.25, z) for x in np.arange(-1.8, 1.15, 0.095) if R.random() < 0.9])
    box(-2.0, 1.3, 4.1, 4.6, 0, 1.05, mat("#33443d", 0.5)); box(-2.05, 1.35, 4.05, 4.68, 1.05, 1.1, WALNUT()); box(-0.2, 0.45, 4.2, 4.55, 1.1, 1.5, mat("#c9cccd", 0.15, 1), 0.03); [pendant(x, 4.35, 2.2, 0.15, "#1f1f21") for x in (-1.5, -0.5, 0.5)]
    for x, y in ((-1.35, 2.1), (1.25, 2.3), (-0.1, 3.0), (1.5, 3.6)):
        table(x, y, WALNUT()); chair(x - 0.6, y, math.pi / 2, OAK()); chair(x + 0.6, y, -math.pi / 2, OAK()); lathe((x, y, 0.74), [(0.03, 0), (0.045, 0.1), (0.02, 0.11)], mat("#f3f0ea", 0.3)); pendant(x, y, 2.15, 0.13, "#b8975a")
    box(-2.18, -2.14, 1.5, 3.8, 1.3, 2.2, mat("#22211f", 0.8)); [box(-2.135, -2.13, 1.7 + 0.5 * k, 2.05 + 0.5 * k, 1.5 + 0.2 * j, 1.52 + 0.2 * j, mat("#d8d4c8", 0.9)) for k in range(4) for j in range(3)]

FRUIT = [(["#c8302a", "#d9583a", "#b3261f"], 0.038), (["#e8912a", "#f0a23c"], 0.04), (["#7ba03a", "#93b24a"], 0.038), (["#e6c93a", "#efd65a"], 0.036), (["#5a2a4a", "#6d3557"], 0.032), (["#c9472c", "#a8301f"], 0.033)]
def grocer(show):
    wood = mat("#c09a66", 0.7, kind="wood", color2="#a37c48")
    if show:
        PLINTH(wood, 0.42)
        for row, (y, z) in enumerate(((0.42, 0.42), (0.80, 0.62), (1.12, 0.84))):
            if row: box(-2.2, 2.2, y - 0.18, y + 0.2, 0.42, z, wood)
            for x in np.arange(-1.92, 2.0, 0.46): crate(x, y, z, wood, *R.choice(FRUIT))
        for x in np.arange(-1.9, 2.0, 0.12):
            if R.random() < 0.0: bottle(x, 1.2, 1.1)
        return
    shell(mat("#b9b2a4", 0.5, kind="tiles", color2="#a69e8e", scale=2.2), mat("#c9bf9f", 0.9)); sides(mat("#5d7355", 0.7), lambda x, y, z, s: ((bottle(x, y, z) or 1) if z > 1.2 else ball(x, y, z + 0.045, 0.045, 0.045, 0.045, mat(R.choice(["#c8302a", "#e8912a", "#7ba03a", "#e6c93a"]), 0.3))) and 0.1, wood=wood)
    jar = lambda x, y, z: (lathe((x, y, z), [(0.045, 0), (0.045, 0.12), (0.035, 0.135)], mat(R.choice(["#b8442e", "#d9a23a", "#6b7a34", "#8a4a2a", "#e0cfa0"]), 0.15), 14), cyl(x, y, z + 0.135, z + 0.155, 0.042, mat("#c9b26a", 0.3, 0.8), 14))
    fill = lambda put: lambda z, h: [((bottle if (int(z * 10) % 3) else jar)(*put(s), z)) for s in np.arange(0, 1, 0.026)]
    shelving(-2.1, 2.1, 5.05, 5.4, [0.35, 0.75, 1.15, 1.55, 1.95, 2.35], wood, fill=fill(lambda s: (-2.0 + 4.0 * s, 5.2)))
    for x in (-2.15, 1.83): shelving(x, x + 0.32, 1.8, 4.9, [0.35, 0.75, 1.15, 1.55, 1.95], wood, side=True, fill=fill(lambda s, x=x: (x + 0.16, 1.9 + 2.9 * s)))
    box(-0.8, 0.8, 2.5, 3.6, 0, 0.62, wood); [crate(x, y, 0.62, wood, *R.choice(FRUIT)) for x in (-0.5, 0, 0.5) for y in (2.75, 3.2)]; [pendant(x, 3.0, 2.3, 0.2, "#3f5a44") for x in (-0.6, 0.6)]

def vase(x, y, z, s=1.0, color=None):
    a, b = R.uniform(0.05, 0.12), R.uniform(0.02, 0.05); h = R.uniform(0.18, 0.38)
    lathe((x, y, z), [(a * 0.6 * s, 0), (a * s, h * 0.35 * s), (a * 0.85 * s, h * 0.6 * s), (b * s, h * 0.85 * s), (b * 1.3 * s, h * s)], mat(color or R.choice(["#e9e2d4", "#4d6a72", "#b86b4a", "#2c3338", "#c9a45b", "#8a9a86", "#d9cfc0"]), 0.35))
def armchair(x, y, turn, m, z=0.0):
    c, s = math.cos(turn), math.sin(turn)
    for a, b, w, d, z0, z1 in ((0, 0, 0.62, 0.62, 0.2, 0.44), (0, 0.32, 0.8, 0.2, 0.2, 0.92), (-0.38, 0, 0.16, 0.74, 0.2, 0.62), (0.38, 0, 0.16, 0.74, 0.2, 0.62)): px, py = x + a * c - b * s, y + a * s + b * c; box(px - w / 2, px + w / 2, py - d / 2, py + d / 2, z + z0, z + z1, m, 0.07, turn)
    for a in (-0.3, 0.3):
        for b in (-0.25, 0.3): px, py = x + a * c - b * s, y + a * s + b * c; cyl(px, py, z, z + 0.2, 0.018, OAK(), 10)
def floorlamp(x, y, z=0.0): lathe((x, y, z), [(0.15, 0), (0.15, 0.02), (0.012, 0.03), (0.012, 1.4)], mat("#b8975a", 0.3, 0.9)); lathe((x, y, z + 1.3), [(0.22, 0), (0.15, 0.28)], mat("#f6e2b8", 0.8, glow=1.8))
def home(show):
    if show:
        PLINTH(mat("#dcd4c6", 0.7), 0.4); armchair(-1.05, 0.72, 0.35, mat("#b5683f", 0.95), 0.4); box(-1.22, -0.88, 0.6, 0.72, 0.86, 1.12, mat("#e6dcc4", 0.95), 0.05, 0.35); floorlamp(-1.95, 0.9, 0.4)
        table(0.15, 0.7, OAK(), 0.3, 0.9); [vase(0.15 + d, 0.7 + e, 0.9, 0.9) for d, e in ((-0.13, 0.05), (0.02, -0.06), (0.16, 0.06))]
        for k, x in enumerate((0.85, 1.3, 1.75)): box(x - 0.17, x + 0.17, 0.6, 0.94, 0.4, 0.62 + 0.18 * k, OAK()); vase(x, 0.77, 0.62 + 0.18 * k, 1.35)
        pot(2.0, 1.05, 0.4, 0.12, 0.24); plant(2.0, 1.05, 0.62, 0.8, 40); return
    shell(OAK(0.8), mat("#c5b9a6", 0.9), mat("#5f7478", 0.9)); sides(mat("#8d9b98", 0.7), lambda x, y, z, s: (vase(x, y + 0.03, z, 0.62) or 0.17), levels=(1.0, 1.45, 1.9), to=1.3, wood=OAK()); framed(1.6, 1.4, 0.6, 0.75, ["#b5683f", "#46606a", "#c9a45b"]) if False else None
    shelving(-2.1, 0.1, 5.1, 5.42, [0.4, 0.85, 1.3, 1.75, 2.2], OAK(), fill=lambda z, h: [vase(x, 5.25, z, 0.95) for x in np.arange(-1.95, 0.05, 0.21) if R.random() < 0.85])
    box(-0.0 + 0.4, 2.0, 5.40, 5.44, 1.1, 2.1, mat("#c9a77a", 0.6)); box(0.45, 1.95, 5.38, 5.41, 1.15, 2.05, mat("#d9b98a", 0.9, kind="speckle", color2="#4d6a72", scale=0.12))
    box(0.35, 2.1, 4.3, 5.15, 0.12, 0.42, mat("#8c9a92", 0.95), 0.08); box(0.35, 2.1, 5.0, 5.25, 0.12, 0.85, mat("#8c9a92", 0.95), 0.08); [box(x, x + 0.4, 4.85, 5.0, 0.42, 0.78, cloth(), 0.06, 0.1) for x in (0.45, 0.95, 1.55)]
    box(-0.9, 1.0, 2.2, 3.9, 0, 0.015, mat("#a8553f", 0.95, kind="speckle", color2="#d8c9a8", scale=0.25)); table(0.05, 3.0, WALNUT(), 0.45, 0.42); vase(0.05, 3.0, 0.42); armchair(-1.3, 3.1, -1.2, mat("#46606a", 0.95)); floorlamp(-1.95, 4.2); [pendant(x, 3.0, 2.2, 0.24, "#e9e2d4") for x in (-0.7, 0.8)]
    shelving(1.85, 2.15, 1.4, 3.6, [0.4, 0.85, 1.3, 1.75], OAK(), side=True, fill=lambda z, h: [vase(2.0, y, z, 0.8) for y in np.arange(1.55, 3.5, 0.24)])

MAKE = dict(fashion=fashion, tailor=tailor, bakery=bakery, books=books_, flowers=flowers, cafe=cafe, grocer=grocer, home=home)

def shoot(name, show):
    global scene, stage
    bpy.ops.wm.read_factory_settings(use_empty=True); mat.__defaults__[-1].clear(); R.seed(SHOPS.index(name) * 10 + show)
    scene = bpy.context.scene; stage = scene.collection
    MAKE[name](show)
    lamp(0, 1.2, 3.4, 2.5, 55); front = lamp(0, -2.5, 3.0, 3.0, 130 if show else 60, (0.95, 0.97, 1)); front.rotation_euler = (math.radians(62), 0, 0)
    if show:
        for x in (-1.5, 0, 1.5): spot = lamp(x, 0.05, 3.3, 0.06, 90, spot=True); spot.rotation_euler = (math.radians(14), 0, 0)
    world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True; world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.8, 0.9, 1); world.node_tree.nodes["Background"].inputs[1].default_value = 0.30
    camera = bpy.data.objects.new("c", bpy.data.cameras.new("c")); scene.collection.objects.link(camera); scene.camera = camera; camera.rotation_euler = (math.pi / 2, 0, 0); lens = camera.data
    if show: lens.type = "ORTHO"; lens.ortho_scale = WIDE; camera.location = (0, -4, SHOW / 2)
    else: camera.location = (0, -EYE, HIGH / 2); lens.sensor_fit = "HORIZONTAL"; lens.angle = 2 * math.atan(WIDE / 2 / EYE)
    scene.render.engine = "CYCLES"; c = scene.cycles; c.samples = 20 if "--draft" in sys.argv else 80; c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.max_bounces = 6; c.sample_clamp_indirect = 4
    scene.render.film_transparent = show; scene.render.resolution_x, scene.render.resolution_y = SHOW_PX if show else ROOM_PX
    scene.render.pixel_aspect_x, scene.render.pixel_aspect_y = 1, 1; scene.view_settings.view_transform = "AgX"; scene.view_settings.look = "AgX - Medium High Contrast"; scene.view_settings.exposure = 0.0
    scene.render.image_settings.color_mode = "RGBA"; file = TMP / f"{name}{int(show)}.png"; scene.render.filepath = str(file); bpy.ops.render.render(write_still=True)
    return Image.open(file).convert("RGBA")

OUT.mkdir(parents=True, exist_ok=True); TMP.mkdir(exist_ok=True)
# Shops named are made anew, the others taken from the last time where they are still there.
wanted = [a for a in sys.argv[1:] if a in SHOPS] or SHOPS
sheet = Image.new("RGBA", (ROOM_PX[0] * 4, (ROOM_PX[1] + SHOW_PX[1]) * 2))
for name in SHOPS:
    i = SHOPS.index(name); x, y = i % 4 * ROOM_PX[0], i // 4 * (ROOM_PX[1] + SHOW_PX[1])
    for show, down in ((False, 0), (True, ROOM_PX[1])): sheet.paste(shoot(name, show) if name in wanted else Image.open(TMP / f"{name}{int(show)}.png").convert("RGBA"), (x, y + down))
    print("done", name, flush=True)

def spread(sheet):
    """Gives gaps the colour of what is next to them, or a dark rim shows round everything once the picture is made smaller."""
    a = np.asarray(sheet).astype(float); full = a[..., :3] * a[..., 3:] / 255; weight = a[..., 3] / 255; near, share = full, weight
    for reach in (2, 4, 8, 16, 32):
        blur = lambda v: sum(np.roll(np.roll(v, dx, 1), dy, 0) for dx in (-reach, 0, reach) for dy in (-reach, 0, reach)) / 9
        near, share = near + blur(near) * 0.02, share + blur(share) * 0.02
    rgb = np.where(weight[..., None] > 0.99, a[..., :3], near / np.maximum(share, 1e-9)[..., None])
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).astype(np.uint8), "RGBA")

if "--draft" in sys.argv: sheet.save("/tmp/shop/sheet.png")
else: spread(sheet).save(OUT / "shops.webp", quality=82, method=6, exact=True, alpha_quality=80)
