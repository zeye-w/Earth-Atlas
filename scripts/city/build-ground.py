#!/usr/bin/env python3
"""Plans for the 3D city view and the launch sites, from Overture Maps (mostly OpenStreetMap; ODbL).

    pip install overturemaps shapely && python scripts/city/build-ground.py [id ...]

Writes public/data/cities/<id>.json, and public/data/launch-sites/<id>.json for
the virtual launches: roads, railways, water, green areas,
mapped trees and buildings within HALF metres of each city's model
view (the coordinates below mirror src/cityViews.ts). Coordinates are half
metres east and north of the site, each point after a line's first as a
difference.
"""
import json, math, subprocess, sys, tempfile, time
from pathlib import Path
from shapely import STRtree, make_valid
from shapely.geometry import LineString, MultiPolygon, Polygon, box, shape as from_geojson
from shapely.ops import transform, unary_union
from viaducts import raise_roads

SITES = {
    "beijing": (39.9087, 116.4605), "shanghai": (31.2370, 121.5010),
    "washington": (38.8895, -77.0353), "london": (51.5138, -0.0837),
    "paris": (48.8584, 2.2945), "tokyo": (35.6812, 139.7671), "new-york": (40.7075, -74.0113), "zermatt": (46.0207, 7.7491),
    "sydney": (-33.8600, 151.2110), "dubai": (25.1960, 55.2760), "hong-kong": (22.2850, 114.1620), "reykjavik": (64.1460, -21.9330),
    "manchester": (53.4770, -2.2490), "cape-town": (-33.9140, 18.4200), "papeete": (-17.5375, -149.5665),
}
# Where roads that pass over others are built as viaducts (viaducts.py).
VIADUCTS = {*SITES} - {"zermatt"}
# Landmark bridges (src/fireworks/landmarks): middle in metres east and north, heading, half the length.
LANDMARK_BRIDGES = {"london": [(579, -922, 22.8, 190)], "new-york": [(1263, -202, 136.3, 1000), (1762, -59, 157.1, 1000)], "sydney": [(-30, 856, 27.5, 330)]}
# Mirrors src/launchSites.ts, with the colour of bare ground there.
SAND, DRY, GREEN = "#d2c19c", "#bfb48f", "#a3ad7f"
LAUNCH_SITES = {
    "wenchang": (19.6145, 110.951, GREEN), "jiuquan": (40.958, 100.291, SAND), "xichang": (28.2457, 102.0268, GREEN),
    "taiyuan": (38.8634, 111.6085, DRY), "ksc": (28.6083, -80.6041, GREEN), "ccsfs": (28.5619, -80.5774, GREEN),
    "vandenberg": (34.6321, -120.6106, DRY), "starbase": (25.9969, -97.1546, DRY), "baikonur": (45.996, 63.5643, SAND),
    "vostochny": (51.8844, 128.3337, GREEN), "kourou": (5.2617, -52.7867, GREEN), "tanegashima": (30.4009, 130.9749, GREEN),
    "sriharikota": (13.7199, 80.2304, GREEN), "mahia": (-39.2615, 177.8649, GREEN),
}
# The show's own launch complex stands here (src/fireworks/launchComplex.ts): nothing mapped within this many metres.
PAD_CLEARING = 190
HALF = 3300
# A landmark at the very edge keeps the houses round it (src/fireworks/landmarks/index.ts: outpostOf): metres east and north, radius.
OUTPOSTS = {"manchester": (-2809, -1551, 480)}


def within(name, point):
    x, y, radius = OUTPOSTS.get(name, (0, 0, 0))
    return math.hypot(point.x, point.y) <= HALF - 100 or math.hypot(point.x - x, point.y - y) < radius


# Launch sites stand in open country, often by the sea: seen much farther, but with buildings only as near as a city's.
LAUNCH_HALF = 12_000
UNIT = 0.5
# Buildings with a model of their own (src/fireworks/eiffelTower.ts, orientalPearl.ts): metres east and north, radius,
# lowest top to replace, and stand-ins for the shadow: top, base, half width, distance of legs from the middle (0: one shaft).
LANDMARKS = {
    "paris": ("eiffel-tower", 0, -15, 75, 50,
              ((30, 0, 9, 59), (57, 30, 8, 44), (61, 55, 30, 0), (115, 61, 7, 26), (119, 113, 17, 0),
               (170, 115, 8, 0), (230, 170, 5, 0), (300, 230, 4, 0), (330, 300, 1, 0))),
    "shanghai": ("oriental-pearl", -547, 542, 62, 9,
                 ((9, 0, 26, 0), (40, 0, 3, 44), (82, 40, 3, 22), (280, 0, 9, 0), (118, 76, 19, 0), (291, 253, 17, 0),
                  (350, 291, 4, 0), (400, 350, 2, 0), (468, 400, 1, 0))),
}
OUT = Path(__file__).resolve().parents[2] / "public" / "data"

ROADS = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 2, "tertiary": 3, "unclassified": 4, "residential": 4,
         "living_street": 4, "pedestrian": 5, "service": 5}
WOODED = {"park", "garden", "forest", "wood", "cemetery", "scrub", "nature_reserve", "botanical_garden"}
GRASS = {"grass", "meadow", "recreation_ground", "village_green", "pitch", "golf_course", "grassland", "grave_yard", "playground"}


KINDS = {"residential": 1, "apartments": 1, "house": 1, "terrace": 1, "dormitory": 1, "detached": 1, "semidetached_house": 1,
         "commercial": 2, "office": 2, "hotel": 2, "retail": 2,
         "tower": 3, "monument": 3, "obelisk": 3, "bridge_structure": 3,
         "religious": 4, "church": 4, "cathedral": 4, "temple": 4, "chapel": 4, "education": 4, "civic": 4, "government": 4, "public": 4}
ROOFS = {"pyramidal": 1, "gabled": 2, "hipped": 3, "dome": 4, "onion": 4, "round": 2, "gambrel": 2, "mansard": 5, "half_hipped": 3}


def place_landmark(name, data):
    """Swaps a landmark's mapped blocks for stand-ins (use 5) that only cast its shadow."""
    if name not in LANDMARKS:
        return
    model, east, north, radius, lowest, stand_ins = LANDMARKS[name]

    def mapped(building):
        x = y = east_sum = north_sum = 0
        ring = building[5][0]
        for i in range(0, len(ring), 2):
            x, y = x + ring[i], y + ring[i + 1]
            east_sum, north_sum = east_sum + x, north_sum + y
        count = len(ring) / 2 / UNIT
        return building[0] * UNIT >= lowest and math.hypot(east_sum / count - east, north_sum / count - north) < radius

    buildings = [b for b in data["buildings"] if not mapped(b)]
    print(name, "landmark replaces", len(data["buildings"]) - len(buildings), "buildings", flush=True)
    for top, base, half, leg in stand_ins:
        for sx, sy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if leg else ((0, 0),):
            size = round(half * 2 / UNIT)
            corner = [round((east + sx * leg - half) / UNIT), round((north + sy * leg - half) / UNIT)]
            buildings.append([round(top / UNIT), round(base / UNIT), 5, 0, 0, [corner + [size, 0, 0, size, -size, 0]]])
    data["buildings"] = buildings
    data["landmark"] = {"name": model, "at": [east, north]}


def download(kind, bounds):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "out.geojson"
        for attempt in range(10):
            done = subprocess.run(["overturemaps", "download", "--bbox=" + bounds, "-f", "geojson", "--type=" + kind, "-o", str(path)], capture_output=True, text=True)
            if done.returncode == 0:
                return json.loads(path.read_text(encoding="utf-8"))["features"]
            print("  retry:", kind, done.stderr[-300:], flush=True)
            time.sleep(min(120, 20 * (attempt + 1)))
    raise SystemExit("Overture unavailable: " + kind)


def build(name, lat0, lon0):
    half = LAUNCH_HALF if name in LAUNCH_SITES else HALF
    FRAME = box(-half, -half, half, half)
    phi = math.radians(lat0)
    e2, a = 0.00669437999014, 6378137.0
    w = math.sqrt(1 - e2 * math.sin(phi) ** 2)
    north, east = a * (1 - e2) / w ** 3 * math.pi / 180, a / w * math.cos(phi) * math.pi / 180
    pad = 100
    bounds = f"{lon0-(half+pad)/east:.6f},{lat0-(half+pad)/north:.6f},{lon0+(half+pad)/east:.6f},{lat0+(half+pad)/north:.6f}"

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
    roads, rails, water, wooded, grass, trees, raised, segments, tracks = [], [], [], [], [], [], [], [], []
    for tags, shape in features("segment"):
        flags = {value for rule in tags.get("road_flags") or tags.get("rail_flags") or [] for value in rule.get("values") or []}
        if "is_tunnel" in flags or "is_indoor" in flags or any((rule.get("value") or 0) < 0 for rule in tags.get("level_rules") or []):
            continue
        kind = ROADS.get(tags.get("class"))
        if tags.get("subtype") == "rail" and tags.get("class") in ("standard_gauge", "narrow_gauge", "light_rail"):
            tracks.append(shape)
            rails += [pack(part.simplify(0.7).coords) for part in lines(shape.intersection(FRAME))]
        elif tags.get("subtype") == "road" and kind is not None and tags.get("subclass") not in ("parking_aisle", "drive_through"):
            if "is_link" in flags:
                kind = 4
            if name in VIADUCTS and kind < 5 and shape.geom_type == "LineString":
                segments.append((tags, shape, kind, "is_link" in flags))
            else:
                roads += [[kind, 0, pack(part.simplify(0.7).coords)] for part in lines(shape.intersection(FRAME))]
    spans = unary_union([LineString([(x - math.sin(math.radians(turn)) * long, y - math.cos(math.radians(turn)) * long), (x + math.sin(math.radians(turn)) * long, y + math.cos(math.radians(turn)) * long)]).buffer(45, cap_style=2)
                         for x, y, turn, long in LANDMARK_BRIDGES.get(name, [])]) if name in LANDMARK_BRIDGES else None
    for (tags, _, kind, _), pieces in zip(segments, raise_roads(segments, tracks, spans)):
        for points, heights in pieces:
            if heights is None:
                roads += [[kind, 0, pack(part.simplify(0.7).coords)] for part in lines(LineString(points).intersection(FRAME))]
            elif all(max(abs(x), abs(y)) < half for x, y in points):
                line, ups = [], []
                for point, up in zip(points, heights):
                    q = (round(point[0] / UNIT), round(point[1] / UNIT))
                    if not line or q != line[-1]:
                        line.append(q)
                        ups.append(round(up / UNIT, 1))
                if len(line) > 1:
                    raised.append([kind, 0, pack([(x * UNIT, y * UNIT) for x, y in line]), ups])
    for tags, shape in features("water"):
        # The lake at the foot of the Burj Khalifa is mapped as a drain.
        if (tags.get("level") or 0) < 0 or tags.get("class") in ("swimming_pool", "drain", "ditch") and not (areal(shape) and shape.area > 20_000 and tags["class"] != "swimming_pool"):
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

    # Buildings, and the parts that some are mapped in: a tower on its podium,
    # the four feet of the Eiffel Tower. A building with parts shows only those,
    # unless they cover less than half of it.
    def solids(layer):
        out = []
        for tags, shape in features(layer):
            if tags.get("is_underground") or not areal(shape) or shape.is_empty or not within(name, shape.centroid):
                continue
            out.append((tags, make_valid(shape)))
        return out

    whole, parts = solids("building"), solids("building_part")
    tree = STRtree([shape for _, shape in parts]) if parts else None
    chosen = []
    for tags, shape in whole:
        inside = [int(i) for i in tree.query(shape)] if tree is not None and tags.get("has_parts") else []
        inside = [i for i in inside if shape.buffer(1).contains(parts[i][1].representative_point())]
        for i in inside:
            parts[i][0]["class"] = parts[i][0].get("class") or tags.get("class")
            parts[i][0]["subtype"] = parts[i][0].get("subtype") or tags.get("subtype")
        if sum(parts[i][1].area for i in inside) < shape.area / 2:
            chosen.append((tags, shape))
        chosen += [parts[i] for i in inside]

    known = lambda tags: tags.get("height") or (tags["num_floors"] * 3.3 if tags.get("num_floors") else None)
    measured = [(shape.centroid, known(tags)) for tags, shape in whole if known(tags) and shape.area > 60]
    near = STRtree([point for point, _ in measured]) if measured else None
    buildings = []
    for tags, shape in chosen:
        height, low = known(tags), tags.get("min_height") or (tags.get("min_floor") or 0) * 3.3
        if not height:
            # Not recorded: like its neighbours (their median), low when small.
            around = sorted(measured[int(i)][1] for i in near.query(shape.centroid.buffer(180))) if near is not None else []
            height = low + (4.0 if shape.area < 45 else min(30.0, around[len(around) // 2]) if len(around) > 4 else 8.0)
        kind = KINDS.get(tags.get("class")) or KINDS.get(tags.get("subtype")) or 0
        roof = ROOFS.get(tags.get("roof_shape"), 0)
        rise = tags.get("roof_height") or 0
        for p in polygons(shape, 12):
            r = rings(p, 0.5)
            if height - low >= 1 and r and len(r[0]) >= 6:
                buildings.append([round(min(height, 900) / UNIT), round(low / UNIT), kind, roof, round(min(rise, height - low) / UNIT), [q for q in r if len(q) >= 6]])

    # Some parts are recorded twice.
    buildings = list({json.dumps(b): b for b in buildings}.values())

    trees.sort()
    flat, last = [], (0, 0)
    for x, y in trees:
        flat += [x - last[0], y - last[1]]
        last = (x, y)

    data = {
        "source": "© OpenStreetMap contributors, Overture Maps Foundation; ODbL 1.0", "built": time.strftime("%Y-%m-%d", time.gmtime()),
        "latitude": lat0, "longitude": lon0, "half": half, "unit": UNIT,
        "water": [r for p in polygons(water, 60 if half == HALF else 400) if (r := rings(p, 0.8 if half == HALF else 2.5))],
        "wooded": [r for p in polygons(wooded, 60 if half == HALF else 1500) if (r := rings(p, 1 if half == HALF else 4))],
        "grass": [r for p in polygons(grass, 60 if half == HALF else 1500) if (r := rings(p, 1 if half == HALF else 4))],
        "roads": sorted(roads, key=lambda r: -r[0]), "rails": rails, **({"raised": raised} if raised else {}), "trees": flat, "buildings": buildings,
    }
    launch = name in LAUNCH_SITES
    path = OUT / ("launch-sites" if launch else "cities") / f"{name}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    place_landmark(name, data)
    if launch:
        data["ground"] = LAUNCH_SITES[name][2]
        data["buildings"] = buildings = [b for b in buildings if math.hypot(b[5][0][0], b[5][0][1]) * UNIT > PAD_CLEARING]
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    share = (water.area if water is not None else 0) / FRAME.area
    print(name, {k: len(v) for k, v in data.items() if isinstance(v, list)}, "tall", sum(b[0] * UNIT >= 60 for b in buildings), f"water {share:.0%}", f"{path.stat().st_size // 1024} KB", flush=True)
    if launch:
        return  # A pad in the desert has few roads and no neighbours.
    if len(roads) < 100 or len(buildings) < 500 or not 0 <= share < 0.8:
        raise SystemExit(f"{name}: implausible result")


for site in sys.argv[1:] or [*SITES, *LAUNCH_SITES]:
    build(site, *(SITES.get(site) or LAUNCH_SITES[site][:2]))
