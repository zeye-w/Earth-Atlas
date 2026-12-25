"""Turn a 3DGS PLY (y-down, log scales, linear opacity, SH DC colour) into a one-tile 3D Tiles
tileset whose glb uses KHR_gaussian_splatting + KHR_gaussian_splatting_compression_spz_2,
the form Cesium 1.146 renders. Positions are re-centred on the middle of the ground under the
model, in metres, y-up, so the app can place it with an east-north-up frame."""
import gzip, json, struct, sys
import numpy as np
sys.path.insert(0, sys.argv[0].rsplit('/', 1)[0])
from plyread import read

src, out_dir = sys.argv[1], sys.argv[2]
d = read(src)
x, y, z = d['x'].astype(np.float64), d['y'].astype(np.float64), d['z'].astype(np.float64)
alpha = np.clip(d['opacity_linear'], 0, 1)
keep = alpha >= 0.02
# Ground: the most common height among the lower part (y is down in the source).
hist, edges = np.histogram(y[keep], bins=400)
g = int(np.argmax(hist)); ground = (edges[g] + edges[g + 1]) / 2
cx, cz = np.median(x[keep]), np.median(z[keep])
print('ground y', round(ground, 3), 'centre', round(cx, 3), round(cz, 3), 'kept', int(keep.sum()), 'of', len(x))

def pick(a): return a[keep]
x, y, z, alpha = pick(x), pick(y), pick(z), pick(alpha)
w, qx, qy, qz = (pick(d['rot_%d' % i]).astype(np.float64) for i in range(4))
s = np.stack([pick(d['scale_%d' % i]) for i in range(3)], 1)
dc = np.stack([pick(d['f_dc_%d' % i]) for i in range(3)], 1)

# Down/forward (RDF) to up/back (RUB): flip y and z; the same for rotations.
px, py, pz = x - cx, -(y - ground), -(z - cz)
qy, qz = -qy, -qz
n = len(px)

pos = np.stack([px, py, pz], 1)
fixed = np.round(pos * 4096).astype(np.int64)
assert np.abs(fixed).max() < (1 << 23), 'scene too large for 12 fractional bits'
fixed &= 0xFFFFFF
pos_bytes = np.stack([(fixed >> (8 * k)) & 0xFF for k in range(3)], 2).astype(np.uint8).reshape(-1)
alpha_bytes = np.round(alpha * 255).astype(np.uint8)
color_bytes = np.clip(np.round((dc * 0.15 + 0.5) * 255), 0, 255).astype(np.uint8).reshape(-1)
scale_bytes = np.clip(np.round((s + 10) * 16), 0, 255).astype(np.uint8).reshape(-1)
q = np.stack([qx, qy, qz, w], 1)
q /= np.linalg.norm(q, axis=1, keepdims=True)
q[q[:, 3] < 0] *= -1
rot_bytes = np.clip(np.round(q[:, :3] * 127.5 + 127.5), 0, 255).astype(np.uint8).reshape(-1)
header = struct.pack('<IIIBBBB', 0x5053474E, 2, n, 0, 12, 0, 0)
spz = gzip.compress(header + pos_bytes.tobytes() + alpha_bytes.tobytes() + color_bytes.tobytes() + scale_bytes.tobytes() + rot_bytes.tobytes(), 9)
pad = (-len(spz)) % 4
blob = spz + b'\0' * pad

ext = ['KHR_gaussian_splatting', 'KHR_gaussian_splatting_compression_spz_2']
gltf = {
    'asset': {'version': '2.0', 'generator': 'earth-atlas build_splat_tiles.py'},
    'extensionsUsed': ext, 'extensionsRequired': ext,
    'buffers': [{'byteLength': len(blob)}],
    'bufferViews': [{'buffer': 0, 'byteOffset': 0, 'byteLength': len(spz)}],
    'accessors': [
        {'componentType': 5126, 'count': n, 'type': 'VEC3', 'min': pos.min(0).round(4).tolist(), 'max': pos.max(0).round(4).tolist()},
        {'componentType': 5121, 'normalized': True, 'count': n, 'type': 'VEC4'},
        {'componentType': 5126, 'count': n, 'type': 'VEC3'},
        {'componentType': 5126, 'count': n, 'type': 'VEC4'},
    ],
    'meshes': [{'primitives': [{
        'mode': 0,
        'attributes': {'POSITION': 0, 'COLOR_0': 1, 'KHR_gaussian_splatting:SCALE': 2, 'KHR_gaussian_splatting:ROTATION': 3},
        'extensions': {'KHR_gaussian_splatting': {'kernel': 'ellipse', 'colorSpace': 'srgb_rec709_display',
                                                  'extensions': {'KHR_gaussian_splatting_compression_spz_2': {'bufferView': 0}}}},
    }]}],
    'nodes': [{'mesh': 0}], 'scenes': [{'nodes': [0]}], 'scene': 0,
}
js = json.dumps(gltf, separators=(',', ':')).encode()
js += b' ' * ((-len(js)) % 4)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob
open(out_dir + '/hall.glb', 'wb').write(glb)

# Tile frame is z-up: east = x, north = -z (glTF y-up turned to z-up), up = y.
lo, hi = pos.min(0), pos.max(0)
east, north, up = (lo[0], hi[0]), (-hi[2], -lo[2]), (max(lo[1], -2), hi[1])
c = [(east[0] + east[1]) / 2, (north[0] + north[1]) / 2, (up[0] + up[1]) / 2]
h = [(east[1] - east[0]) / 2, (north[1] - north[0]) / 2, (up[1] - up[0]) / 2]
tileset = {
    'asset': {'version': '1.1'},
    'extensionsUsed': ['3DTILES_content_gltf'], 'extensionsRequired': ['3DTILES_content_gltf'],
    'extensions': {'3DTILES_content_gltf': {'extensionsUsed': ext, 'extensionsRequired': ext}},
    'geometricError': 40,
    'root': {'boundingVolume': {'box': [round(v, 3) for v in c + [h[0], 0, 0, 0, h[1], 0, 0, 0, h[2]]]},
             'geometricError': 0, 'refine': 'ADD', 'content': {'uri': 'hall.glb'}},
}
json.dump(tileset, open(out_dir + '/tileset.json', 'w'), indent=1)
print('splats', n, 'glb bytes', len(glb), 'east', np.round(east, 2), 'north', np.round(north, 2), 'up', np.round(up, 2))
