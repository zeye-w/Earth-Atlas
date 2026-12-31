#!/usr/bin/env python3
"""The country around a 3D city whose own streets are drawn level: its coast and its mountains, for the distance.

    pip install rasterio scipy && python scripts/city/build-around.py reykjavik

Writes public/data/cities/<id>-around.bin (gzip): a length (uint32) and a JSON
header, then heights in decimetres (int16) on a square grid, the first row
southernmost, metres east and north of the site as in build-ground.py; -1 is sea.

Heights: Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and
Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA).
"""
import gzip, json, math, struct, sys, time
from pathlib import Path
import numpy as np, rasterio
from scipy import ndimage

# Latitude, longitude, nodes a side, metres between them, and whether mountains rise among the houses.
SITES = {"reykjavik": (64.1460, -21.9330, 301, 160, False), "cape-town": (-33.9140, 18.4200, 321, 80, True), "papeete": (-17.5375, -149.5665, 361, 160, True)}
OUT = Path(__file__).resolve().parents[2] / "public" / "data" / "cities"
GLO30 = "/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{0}/{0}.tif"


def tile(south, west):
    name = f"Copernicus_DSM_COG_10_{'N' if south >= 0 else 'S'}{abs(south):02d}_00_{'E' if west >= 0 else 'W'}{abs(west):03d}_00_DEM"
    try:
        with rasterio.open(GLO30.format(name)) as file:
            return file.read(1).astype(float), ~file.transform
    except rasterio.errors.RasterioIOError as error:
        # There are no files for the open sea.
        print("  no tile", name, str(error)[:80], flush=True)
        return None, None


def eased(hills, metres):
    """No cliffs beside the last houses, `metres` away: the slope down to the level streets stays walkable."""
    t = np.clip((metres - 500) / 900, 0, 1)
    most = 0.42 * metres + 1 + 1500 * t * t * (3 - 2 * t)
    return most * (1 - np.exp(-hills / most)) * (1 - t) + hills * t


def above_the_streets(name, heights, step):
    """Streets are drawn level: what the ground rises above the houses nearest to it, from the last of them on."""
    plan = json.loads((OUT / f"{name}.json").read_text())
    nodes, unit = heights.shape[0], plan["unit"]
    count = np.zeros(heights.shape)
    for building in plan["buildings"]:
        east, north = (int(round(v * unit / step)) + nodes // 2 for v in building[5][0][:2])
        count[north, east] += 1
    # A hut or two on a hillside are no town.
    town = ndimage.gaussian_filter(count, 160 / step) > 0.35 * (step / 80) ** 2
    away, (rows, columns) = ndimage.distance_transform_edt(~town, return_indices=True)
    # The lowest houses near by count: those far up one side of a ridge would swallow it.
    level = ndimage.gaussian_filter(ndimage.minimum_filter(heights[rows, columns], round(1100 / step)), 350 / step)
    # Farther off the houses' own height matters no more: mountains keep theirs, but for that of the middle of town.
    u = np.clip(away * step / 2500, 0, 1)
    low = np.percentile(heights[town], 20)
    level += (np.minimum(low, level) - level) * u * u * (3 - 2 * u)
    t = np.clip((away * step - 0.5 * step) / 280, 0, 1)
    hills = np.maximum(0, heights - level) * t * t * (3 - 2 * t)
    # Plains and low rises stay with the level ground, on which suburbs are drawn.
    v = np.clip((ndimage.maximum_filter(hills, max(3, round(500 / step))) - 25) / 65, 0, 1)
    return eased(hills * v * v * (3 - 2 * v), away * step)


def build(name):
    lat0, lon0, NODES, STEP, close = SITES[name]
    phi, e2, a = math.radians(lat0), 0.00669437999014, 6378137.0
    w = math.sqrt(1 - e2 * math.sin(phi) ** 2)
    north, east = a * (1 - e2) / w ** 3 * math.pi / 180, a / w * math.cos(phi) * math.pi / 180
    fine, half = 4, STEP * (NODES - 1) / 2
    # Finer first, then the mean around every node.
    line = -half + STEP / fine * np.arange((NODES - 1) * fine + 1)
    x, y = np.meshgrid(line, line)
    lat, lon, heights = lat0 + y / north, lon0 + x / east, np.zeros((line.size, line.size))
    for south in range(math.floor(lat.min()), math.floor(lat.max()) + 1):
        for west in range(math.floor(lon.min()), math.floor(lon.max()) + 1):
            data, inverse = tile(south, west)
            if data is None:
                continue
            here = (lat >= south) & (lat < south + 1) & (lon >= west) & (lon < west + 1)
            columns, rows = inverse * (lon[here], lat[here])
            heights[here] = ndimage.map_coordinates(data, [rows - 0.5, columns - 0.5], order=1, mode="nearest")
    sea = ndimage.uniform_filter((heights < 0.4).astype(float), fine)[::fine, ::fine] > 0.5
    mean = ndimage.uniform_filter(heights, fine)[::fine, ::fine]
    if close:
        mean = above_the_streets(name, mean, STEP)
        sea &= mean < 0.5
    grid = np.where(sea, -1, np.maximum(0, np.round(mean * 10))).astype("<i2")
    print(name, f"up to {mean.max():.0f} m, sea {sea.mean():.0%}", flush=True)
    if mean.max() < 100 or not 0.02 < sea.mean() < 0.95:
        raise SystemExit("Implausible heights")
    header = json.dumps({"source": "Copernicus DEM GLO-30 © DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA",
                         "built": time.strftime("%Y-%m-%d", time.gmtime()), "nodes": NODES, "step": STEP, "close": close}).encode()
    header += b" " * (-len(header) % 4)
    path = OUT / f"{name}-around.bin"
    path.write_bytes(gzip.compress(struct.pack("<I", len(header)) + header + grid.tobytes(), 9, mtime=0))
    print(name, path.stat().st_size // 1024, "KB", flush=True)


for site in sys.argv[1:] or SITES:
    if site in SITES:
        build(site)
