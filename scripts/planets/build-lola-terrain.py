"""Build browser-friendly lunar terrain tiles from NASA LRO LOLA LDEM_64 V3.1.

Input is the original 23040 x 11520 signed little-endian IMG (0.5 m/DN),
or its lossless core/halo tile mirror plus manifest.json. Output tiles use
metres relative to the 1737400 m reference sphere, in row-major north-east
order with a one-sample halo. A reversible two-dimensional delta predictor is applied before gzip.
"""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np

ROWS, COLS = 11520, 23040
LEVEL_SEGMENTS = (64, 64, 64, 64, 96, 180)
SOURCE = "https://pds-geosciences.wustl.edu/missions/lro/lola.htm"
MIRROR = "https://github.com/Kritsos/LunarMissionPlanner/tree/d915619835e2232de8d44dcc510d4c054669fb40/Assets/StreamingAssets/LOLA_LDEM64"


def load_grid(input_path, scratch):
    if input_path.is_file():
        assert input_path.stat().st_size == ROWS * COLS * 2
        return np.memmap(input_path, mode="r", dtype="<i2", shape=(ROWS, COLS))
    manifest = json.loads((input_path / "manifest.json").read_text(encoding="utf-8-sig"))
    assert manifest["product"]["product_id"] == "LDEM_64"
    assert manifest["elevation_encoding"]["scaling_factor_m_per_dn"] == 0.5
    grid = np.memmap(scratch, mode="w+", dtype="<i2", shape=(ROWS, COLS))
    for tile in manifest["tiles"]:
        core, halo = tile["core"], tile["stored_with_halo"]
        file = input_path / tile["file"]
        assert file.stat().st_size == tile["file_size_bytes"]
        raw = np.memmap(file, mode="r", dtype="<i2", shape=(halo["rows"], halo["columns"]))
        row, col = core["row_start"], core["column_start"]
        i, j = row - halo["row_start"], (col - halo["column_start_wrapped"]) % COLS
        grid[row:row + core["rows"], col:col + core["columns"]] = raw[i:i + core["rows"], j:j + core["columns"]]
    grid.flush()
    assert int(grid.min()) == manifest["elevation_encoding"]["observed_minimum_dn"]
    assert int(grid.max()) == manifest["elevation_encoding"]["observed_maximum_dn"]
    return grid


def sample(grid, lat, lon, pole_north, pole_south):
    # Source has pixel-centred coordinates, 0..360 east, north-to-south.
    row = np.clip((90 - lat) * 64 - 0.5, 0, ROWS - 1)
    col = (lon * 64 - 0.5) % COLS
    r0, c0 = np.floor(row).astype(int), np.floor(col).astype(int)
    r1, c1 = np.minimum(r0 + 1, ROWS - 1), (c0 + 1) % COLS
    dy, dx = (row - r0)[:, None], (col - c0)[None, :]
    a = grid[np.ix_(r0, c0)].astype(np.float32)
    b = grid[np.ix_(r0, c1)].astype(np.float32)
    c = grid[np.ix_(r1, c0)].astype(np.float32)
    d = grid[np.ix_(r1, c1)].astype(np.float32)
    heights = np.rint(((a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy) * 0.5).astype("<i2")
    heights[lat >= 90, :] = pole_north
    heights[lat <= -90, :] = pole_south
    return heights


def build(grid, out):
    out.mkdir(parents=True, exist_ok=True)
    pole_north = round(float(grid[0].mean()) * 0.5)
    pole_south = round(float(grid[-1].mean()) * 0.5)
    digest = hashlib.sha256(memoryview(grid)).hexdigest()
    for level, segments in enumerate(LEVEL_SEGMENTS):
        cols, rows = 4 * 2**level, 2 * 2**level
        step = 90 / 2**level / segments
        offsets = np.arange(-1, segments + 2) * step
        folder = out / str(level)
        folder.mkdir(exist_ok=True)
        for y in range(rows):
            lat = 90 - y * (180 / rows) - offsets
            for x in range(cols):
                lon = -180 + x * (360 / cols) + offsets
                heights = sample(grid, lat, lon, pole_north, pole_south)
                # Two-dimensional prediction is lossless and reduces download size.
                delta = heights.copy()
                delta[:, 1:] = heights[:, 1:] - heights[:, :-1]
                delta[1:, :] = delta[1:, :] - delta[:-1, :]
                (folder / f"{x}-{y}.bin.gz").write_bytes(gzip.compress(delta.tobytes(), compresslevel=6, mtime=0))
        print(f"Level {level}: {cols * rows} tiles, {segments} intervals", flush=True)
    metadata = {"product": "NASA LRO LOLA LDEM_64 V3.1", "source": SOURCE, "losslessMirror": MIRROR,
                "sourceGrid": [COLS, ROWS], "sourceSha256": digest, "radiusMeters": 1737400,
                "sourceMetersPerSampleAtEquator": 473.8, "grid": "planetocentric, east-positive, -180 to 180 degrees",
                "heightEncoding": "signed int16 metres, two-dimensional deltas, gzip, one-sample halo",
                "segments": LEVEL_SEGMENTS, "minimumMeters": float(grid.min()) * 0.5,
                "maximumMeters": float(grid.max()) * 0.5, "levelCount": len(LEVEL_SEGMENTS)}
    (out / "manifest.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--scratch", type=Path, required=True)
    args = parser.parse_args()
    build(load_grid(args.input, args.scratch), args.output)
