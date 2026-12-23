#!/usr/bin/env python3
"""The mountains around a 3D city that does not lie on flat ground.

    pip install overturemaps rasterio pyproj scipy requests && python scripts/city/build-terrain.py zermatt

Writes public/data/cities/<id>-terrain.bin (gzip): a length (uint32) and a JSON
header, then for each level its heights and its ground cover. Levels are square
grids of nodes, the first row southernmost, in metres east and north of the
site as in build-ground.py: the country far around, the town, a peak.

Heights: swissALTI3D (© swisstopo) near the town and the peak, Copernicus DEM
GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018,
provided under COPERNICUS by the European Union and ESA) elsewhere. Cover:
Overture Maps land cover (ESA WorldCover, CC BY 4.0).
"""
import gzip, io, json, math, struct, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, rasterio, requests
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.io import MemoryFile
from rasterio.transform import Affine
from scipy import ndimage
from shapely.geometry import shape as from_geojson
from shapely.ops import transform

# Latitude, longitude, and levels: middle (metres east and north), nodes a side (2^k + 1), metres between them.
# A level's edges must lie on nodes of the first one.
SITES = {"zermatt": (46.0207, 7.7491, [(0, 0, 1025, 32), (0, 0, 1025, 8), (-7040, -4928, 513, 8)])}
UNIT = 0.25
CLASSES = {"barren": 0, "forest": 1, "grass": 2, "crop": 2, "moss": 2, "wetland": 2, "shrub": 3, "snow": 4, "urban": 5}
OUT = Path(__file__).resolve().parents[2] / "public" / "data" / "cities"
GLO30 = "/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N{0:02d}_00_E{1:03d}_00_DEM/Copernicus_DSM_COG_10_N{0:02d}_00_E{1:03d}_00_DEM.tif"
STAC = "https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items"


def fetch(url, **options):
    for attempt in range(5):
        try:
            reply = requests.get(url, timeout=90, **options)
            reply.raise_for_status()
            return reply
        except requests.RequestException as error:
            print("  retry:", error, flush=True)
            time.sleep(5 * (attempt + 1))
    raise SystemExit("Unavailable: " + url)


def coarse(lat, lon):
    """Copernicus heights at every point."""
    out = np.full(lat.shape, np.nan)
    for south in range(math.floor(lat.min()), math.floor(lat.max()) + 1):
        for west in range(math.floor(lon.min()), math.floor(lon.max()) + 1):
            with rasterio.open(GLO30.format(south, west)) as tile:
                data = tile.read(1).astype(float)
                columns, rows = ~tile.transform * (lon, lat)
            here = (lat >= south) & (lat < south + 1) & (lon >= west) & (lon < west + 1)
            out[here] = ndimage.map_coordinates(data, [rows[here] - 0.5, columns[here] - 0.5], order=1, mode="nearest")
    return out


def swiss(lat, lon):
    """swissALTI3D (2 m, averaged to about 8) at every point; NaN outside Switzerland."""
    items, url, params = {}, STAC, {"bbox": f"{lon.min()},{lat.min()},{lon.max()},{lat.max()}", "limit": 100}
    while url:
        page = fetch(url, params=params).json()
        for item in page["features"]:
            name = item["id"].split("_")
            for asset in item["assets"].values():
                if "_2_2056_" in asset["href"] and asset["href"].endswith(".tif"):
                    # Keep the newest survey of each square kilometre.
                    if name[-1] not in items or items[name[-1]][0] < name[-2]:
                        items[name[-1]] = (name[-2], asset["href"])
        url, params = next((link["href"] for link in page.get("links", []) if link["rel"] == "next"), None), None
    print("  swissALTI3D squares:", len(items), flush=True)
    if not items:
        raise SystemExit("No swissALTI3D here")
    east, north = Transformer.from_crs(4326, 2056, always_xy=True).transform(lon, lat)
    x0, y1 = math.floor(east.min() / 1000) * 1000, math.ceil(north.max() / 1000) * 1000
    wide, high = math.ceil((east.max() - x0) / 1000) * 500, math.ceil((y1 - north.min()) / 1000) * 500
    mosaic = np.full((high, wide), np.nan, np.float32)

    def load(url):
        with MemoryFile(fetch(url).content) as file, file.open() as tile:
            data = tile.read(1).astype(np.float32)
            data[(data == tile.nodata) | (data < -100) | (data > 9000)] = np.nan
            return round((tile.bounds.left - x0) / 2), round((y1 - tile.bounds.top) / 2), data

    with ThreadPoolExecutor(8) as pool:
        for column, row, data in pool.map(load, [url for _, url in items.values()]):
            top, left = max(0, -row), max(0, -column)
            part = data[top:high - row, left:wide - column]
            if part.size:
                mosaic[max(0, row):max(0, row) + part.shape[0], max(0, column):max(0, column) + part.shape[1]] = part
    known = np.isfinite(mosaic)
    weight = ndimage.gaussian_filter(known.astype(np.float32), 1.6)
    smooth = ndimage.gaussian_filter(np.where(known, mosaic, 0), 1.6) / np.maximum(weight, 1e-3)
    smooth[~known] = np.nan
    return ndimage.map_coordinates(smooth, [(y1 - north) / 2 - 0.5, (east - x0) / 2 - 0.5], order=1, mode="constant", cval=np.nan)


def joined(fine, rough, step):
    """The fine heights, going over into the rough ones where they end."""
    missing = ~np.isfinite(fine)
    if not missing.any():
        return fine
    away, (rows, columns) = ndimage.distance_transform_edt(missing, return_indices=True)
    return np.where(missing, rough + (fine - rough)[rows, columns] * np.exp(-away * step / 160), fine)


def covers(lat0, lon0, east, north, reach):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "out.geojson"
        bounds = f"{lon0 - reach / east:.6f},{lat0 - reach / north:.6f},{lon0 + reach / east:.6f},{lat0 + reach / north:.6f}"
        subprocess.run(["overturemaps", "download", "--bbox=" + bounds, "-f", "geojson", "--type=land_cover", "-o", str(path)], check=True)
        found = json.loads(path.read_text(encoding="utf-8"))["features"]
    # The same ground comes once per range of map scales: the finest.
    zoom = lambda item: ((item["properties"].get("cartography") or {}).get("max_zoom") or 0)
    finest = max(map(zoom, found))
    out = [(transform(lambda x, y, z=None: ((x - lon0) * east, (y - lat0) * north), from_geojson(item["geometry"])), CLASSES.get(item["properties"].get("subtype"), 0)) for item in found if zoom(item) == finest]
    print("  land cover:", len(out), "of", len(found), "areas", flush=True)
    return out


def packed(values):
    """Differences from what the neighbours west and south suggest, low bytes before high ones: gzip does well on these."""
    v = values.astype(np.int32)
    guess = np.zeros_like(v)
    guess[1:, 1:] = v[1:, :-1] + v[:-1, 1:] - v[:-1, :-1]
    guess[0, 1:], guess[1:, 0] = v[0, :-1], v[:-1, 0]
    rest = (v - guess).astype("<i2").tobytes()
    return rest[0::2] + rest[1::2]


def build(name):
    lat0, lon0, levels = SITES[name]
    phi, e2, a = math.radians(lat0), 0.00669437999014, 6378137.0
    w = math.sqrt(1 - e2 * math.sin(phi) ** 2)
    north, east = a * (1 - e2) / w ** 3 * math.pi / 180, a / w * math.cos(phi) * math.pi / 180
    areas, grids, first, base = covers(lat0, lon0, east, north, levels[0][3] * (levels[0][2] - 1) / 2 + 200), [], None, 0
    for index, (cx, cy, nodes, step) in enumerate(levels):
        half = step * (nodes - 1) / 2
        x, y = np.meshgrid(cx - half + step * np.arange(nodes), cy - half + step * np.arange(nodes))
        lat, lon = lat0 + y / north, lon0 + x / east
        heights = coarse(lat, lon)
        if index:
            heights = joined(swiss(lat, lon), heights, step)
            # The edge meets the first level's exactly, along its straight sides.
            ox, oy, _, wide = levels[0]
            origin = -wide * (levels[0][2] - 1) / 2
            outer = ndimage.map_coordinates(first, [(y - oy - origin) / wide, (x - ox - origin) / wide], order=1, mode="nearest")
            edge = np.minimum.reduce([x - cx + half, cx + half - x, y - cy + half, cy + half - y])
            t = np.clip(edge / (60 * step), 0, 1)
            heights = outer + (heights - outer) * (t * t * (3 - 2 * t))
        else:
            first = heights
        place = Affine(step, 0, cx - half - step / 2, 0, step, cy - half - step / 2)
        cover = rasterize(areas, out_shape=(nodes, nodes), transform=place, fill=0, dtype="uint8")
        grids.append((heights, cover))
        print(name, "level", index, f"{heights.min():.0f} to {heights.max():.0f} m", {k: round(float((cover == v).mean()), 2) for k, v in (("forest", 1), ("grass", 2), ("shrub", 3), ("snow", 4))}, flush=True)
    town = grids[1][0]
    base = round(float(town[town.shape[0] // 2, town.shape[1] // 2]))
    if not 1500 < base < 1750 or grids[2][0].max() < 4440:
        raise SystemExit("Implausible heights")
    header = json.dumps({
        "source": "swissALTI3D © swisstopo; Copernicus DEM GLO-30 © DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; ESA WorldCover via Overture Maps (CC BY 4.0)",
        "built": time.strftime("%Y-%m-%d", time.gmtime()), "base": base, "unit": UNIT, "levels": [{"x": x, "y": y, "nodes": n, "step": s} for x, y, n, s in levels],
    }).encode()
    body = struct.pack("<I", len(header)) + header
    for heights, cover in grids:
        body += packed(np.round((heights - base) / UNIT)) + cover.tobytes()
    path = OUT / f"{name}-terrain.bin"
    path.write_bytes(gzip.compress(body, 9, mtime=0))
    print(name, "base", base, "m", path.stat().st_size // 1024, "KB", flush=True)


for site in sys.argv[1:] or SITES:
    if site in SITES:
        build(site)
