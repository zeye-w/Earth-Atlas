#!/usr/bin/env python3
"""Ground plans for the 3D city view, from Overture Maps (its OpenStreetMap part, ODbL).

    pip install overturemaps shapely && python scripts/city/build-ground.py [city ...]

Writes public/data/cities/<id>.json: roads, railways, water, green areas,
mapped trees and building footprints within HALF metres of each city's model
view (the coordinates below mirror src/cityViews.ts). Coordinates are half
metres east and north of the site, each point after a line's first as a
difference.
"""
import json, math, subprocess, sys, tempfile, time
from pathlib import Path
from shapely import make_valid
from shapely.geometry import LineString, MultiPolygon, Polygon, box, shape as from_geojson
from shapely.ops import transform, unary_union

SITES = {
    "beijing": (39.9087, 116.4605), "washington": (38.8895, -77.0353), "london": (51.5138, -0.0837),
    "paris": (48.8584, 2.2945), "tokyo": (35.6812, 139.7671), "new-york": (40.7075, -74.0113),
}
HALF = 3300
UNIT = 0.5
OUT = Path(__file__).resolve().parents[2] / "public" / "data" / "cities"
FRAME = box(-HALF, -HALF, HALF, HALF)

ROADS = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 2, "tertiary": 3, "unclassified": 4, "residential": 4,
         "living_street": 4, "pedestrian": 5, "service": 5}
WOODED = {"park", "garden", "forest", "wood", "cemetery", "scrub", "nature_reserve", "botanical_garden"}
GRASS = {"grass", "meadow", "recreation_ground", "village_green", "pitch", "golf_course", "grassland", "grave_yard", "playground"}


def download(kind, bounds):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "out.geojson"
        for attempt in range(4):
            done = subprocess.run(["overturemaps", "download", "--bbox=" + bounds, "-f", "geojson", "--type=" + kind, "-o", str(path)], capture_output=True, text=True)
            if done.returncode == 0:
                return json.loads(path.read_text(encoding="utf-8"))["features"]
            print("  retry:", kind, done.stderr[-300:], flush=True)
            time.sleep(15 * (attempt + 1))
    raise SystemExit("Overture unavailable: " + kind)


def from_osm(properties):
    return any(source.get("dataset") == "OpenStreetMap" for source in properties.get("sources") or [])


def build(name, lat0, lon0):
    phi = math.radians(lat0)
    e2, a = 0.00669437999014, 6378137.0
    w = math.sqrt(1 - e2 * math.sin(phi) ** 2)
    north, east = a * (1 - e2) / w ** 3 * math.pi / 180, a / w * math.cos(phi) * math.pi / 180
    pad = 100
    bounds = f"{lon0-(HALF+pad)/east:.6f},{lat0-(HALF+pad)/north:.6f},{lon0+(HALF+pad)/east:.6f},{lat0+(HALF+pad)/north:.6f}"

    def features(kind):
        for item in download(kind, bounds):
            if item.get("geometry"):
                yield item["properties"], transform(lambda x, y, z=None: ((x - lon0) * east, (y - lat0) * north), from_geojson(item["geometry"]))

    def polygons(shape, smallest):
        if shape is None or shape.is_empty:
            return
        for part in getattr(shape, "geoms", [shape]):
            if isinstance(part, Polygon) and part.area >= smallest:
                yield part
            elif isinstance(part, MultiPolygon):
                yield from polygons(part, smallest)

    def pack(points):
        out, last = [], (0, 0)
        for x, y in points:
            q = (round(x / UNIT), round(y / UNIT))
            if out and q == last:
                continue
            out += [q[0] - last[0], q[1] - last[1]] if out else [*q]
            last = q
        return out

    def rings(polygon, tolerance):
        s = polygon.simplify(tolerance)
        return [pack(r.coords[:-1]) for r in [s.exterior, *s.interiors]] if isinstance(s, Polygon) and not s.is_empty else []

    lines = lambda shape: [g for g in getattr(shape, "geoms", [shape]) if isinstance(g, LineString) and g.length > 4]
    areal = lambda shape: shape.geom_type in ("Polygon", "MultiPolygon")
    roads, rails, water, wooded, grass, trees = [], [], [], [], [], []
    for tags, shape in features("segment"):
        flags = {value for rule in tags.get("road_flags") or tags.get("rail_flags") or [] for value in rule.get("values") or []}
        if "is_tunnel" in flags or "is_indoor" in flags or any((rule.get("value") or 0) < 0 for rule in tags.get("level_rules") or []):
            continue
        kind = ROADS.get(tags.get("class"))
        if tags.get("subtype") == "rail" and tags.get("class") in ("standard_gauge", "narrow_gauge", "light_rail"):
            rails += [pack(part.simplify(0.7).coords) for part in lines(shape.intersection(FRAME))]
        elif tags.get("subtype") == "road" and kind is not None and tags.get("subclass") not in ("parking_aisle", "drive_through"):
            if "is_link" in flags:
                kind = 4
            roads += [[kind, 0, pack(part.simplify(0.7).coords)] for part in lines(shape.intersection(FRAME))]
    for tags, shape in features("water"):
        if (tags.get("level") or 0) < 0 or tags.get("class") in ("swimming_pool", "drain", "ditch"):
            continue
        if areal(shape):
            water.append(make_valid(shape))
        elif tags.get("subtype") in ("river", "canal") and "Line" in shape.geom_type:
            water.append(shape.buffer(5, cap_style=2))
    for layer in ("land_use", "land"):
        for tags, shape in features(layer):
            if tags.get("class") == "tree" and shape.geom_type == "Point":
                if FRAME.contains(shape):
                    trees.append((round(shape.x / UNIT), round(shape.y / UNIT)))
            elif areal(shape) and tags.get("class") in WOODED | GRASS:
                (wooded if tags["class"] in WOODED else grass).append(make_valid(shape))

    merge = lambda shapes: unary_union(shapes).intersection(FRAME) if shapes else None
    water = merge(water)
    clear = (lambda s: s.difference(water) if s is not None and water is not None else s)
    wooded = clear(merge(wooded))
    grass = clear(merge(grass))
    if grass is not None and wooded is not None:
        grass = grass.difference(wooded)

    buildings = []
    # Parts too: a tower on a podium is often mapped as parts with their own heights.
    for layer in ("building", "building_part"):
        for tags, shape in features(layer):
            # The 3D buildings are OpenStreetMap's: others would cast shadows from nowhere.
            if tags.get("is_underground") or not areal(shape) or not from_osm(tags):
                continue
            # Its parts cast the shadow of such a building: the Eiffel Tower is no block.
            height = 3.0 if tags.get("has_parts") else tags.get("height") or (tags.get("num_floors") or 0) * 3.3 or 8.0
            for p in polygons(shape, 20):
                c = p.centroid
                if math.hypot(c.x, c.y) <= HALF - 100 and height > 2.5 and (r := rings(Polygon(p.exterior), 0.8)) and len(r[0]) >= 6:
                    buildings.append([round(min(height, 900)), r[0]])

    trees.sort()
    flat, last = [], (0, 0)
    for x, y in trees:
        flat += [x - last[0], y - last[1]]
        last = (x, y)

    data = {
        "source": "© OpenStreetMap contributors, Overture Maps Foundation; ODbL 1.0", "built": time.strftime("%Y-%m-%d", time.gmtime()),
        "latitude": lat0, "longitude": lon0, "half": HALF, "unit": UNIT,
        "water": [r for p in polygons(water, 60) if (r := rings(p, 0.8))],
        "wooded": [r for p in polygons(wooded, 60) if (r := rings(p, 1))],
        "grass": [r for p in polygons(grass, 60) if (r := rings(p, 1))],
        "roads": sorted(roads, key=lambda r: -r[0]), "rails": rails, "trees": flat, "buildings": buildings,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.json"
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    share = (water.area if water is not None else 0) / FRAME.area
    print(name, {k: len(v) for k, v in data.items() if isinstance(v, list)}, "tall", sum(b[0] >= 60 for b in buildings), f"water {share:.0%}", f"{path.stat().st_size // 1024} KB", flush=True)
    if len(roads) < 200 or len(buildings) < 500 or not 0 <= share < 0.8:
        raise SystemExit(f"{name}: implausible result")


for city in sys.argv[1:] or SITES:
    build(city, *SITES[city])
