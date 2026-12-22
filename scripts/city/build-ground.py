#!/usr/bin/env python3
"""Ground plans for the 3D city view, from OpenStreetMap (ODbL) via Overpass.

    pip install shapely && python scripts/city/build-ground.py [city ...]

Writes public/data/cities/<id>.json: roads, railways, water, green areas and
building footprints within HALF metres of each city's model view (the
coordinates below mirror src/cityViews.ts). Coordinates are half metres east
and north of the site, each point after a ring's first as a difference.
"""
import json, math, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from shapely import make_valid
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union

SITES = {
    "beijing": (39.9087, 116.4605), "washington": (38.8895, -77.0353), "london": (51.5138, -0.0837),
    "paris": (48.8584, 2.2945), "tokyo": (35.6812, 139.7671), "new-york": (40.7075, -74.0113),
}
HALF = 3300
UNIT = 0.5
ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
AGENT = "Earth-Atlas city ground builder (https://github.com/zeye-w/Earth-Atlas)"
OUT = Path(__file__).resolve().parents[2] / "public" / "data" / "cities"
FRAME = box(-HALF, -HALF, HALF, HALF)

ROADS = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 2, "tertiary": 3, "unclassified": 4, "residential": 4,
         "living_street": 4, "motorway_link": 3, "trunk_link": 3, "primary_link": 3, "secondary_link": 4, "tertiary_link": 4,
         "pedestrian": 5, "service": 5}
GREEN = {"leisure": "park|garden|pitch|golf_course|nature_reserve", "landuse": "grass|forest|meadow|recreation_ground|cemetery|village_green",
         "natural": "wood|scrub|grassland"}
WOODED = {("leisure", "park"), ("leisure", "garden"), ("landuse", "forest"), ("landuse", "cemetery"), ("natural", "wood"), ("natural", "scrub")}


def overpass(query):
    body = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(8):
        url = ENDPOINTS[attempt % len(ENDPOINTS)]
        try:
            with urllib.request.urlopen(urllib.request.Request(url, body, {"User-Agent": AGENT}), timeout=240) as response:
                data = json.load(response)
            if "remark" in data:
                raise ValueError(data["remark"])
            return data["elements"]
        except (urllib.error.URLError, TimeoutError, ValueError, ConnectionError) as error:
            print("  retry:", url, str(error)[:150], flush=True)
            time.sleep(20 * (attempt + 1))
    raise SystemExit("Overpass unavailable")


def build(name, lat0, lon0):
    phi = math.radians(lat0)
    e2, a = 0.00669437999014, 6378137.0
    w = math.sqrt(1 - e2 * math.sin(phi) ** 2)
    north, east = a * (1 - e2) / w ** 3 * math.pi / 180, a / w * math.cos(phi) * math.pi / 180
    xy = lambda p: ((p["lon"] - lon0) * east, (p["lat"] - lat0) * north)
    pad = 200
    bounds = f"{lat0-(HALF+pad)/north:.6f},{lon0-(HALF+pad)/east:.6f},{lat0+(HALF+pad)/north:.6f},{lon0+(HALF+pad)/east:.6f}"
    green = "".join(f'wr["{k}"~"^({v})$"];' for k, v in GREEN.items())
    head = f"[out:json][timeout:180][bbox:{bounds}];"
    ground = overpass(head + f'(way["highway"~"^({"|".join(ROADS)})$"];way["railway"~"^(rail|light_rail)$"];wr["natural"="water"];wr["waterway"="riverbank"];'
                      f'way["waterway"~"^(river|canal)$"];way["natural"="coastline"];{green});out geom;')
    time.sleep(5)
    built = overpass(head + '(wr["building"];wr["building:part"]["height"];);out geom;')

    def line(way):
        points = [xy(p) for p in way.get("geometry", []) if p]
        return LineString(points) if len(points) > 1 else None

    def area(item):
        if item["type"] == "way":
            points = [xy(p) for p in item.get("geometry", []) if p]
            shape = Polygon(points) if len(points) > 3 and points[0] == points[-1] else None
        else:
            rings = {"outer": [], "inner": []}
            for m in item.get("members", []):
                if m["type"] == "way" and (part := line(m)):
                    rings["inner" if m.get("role") == "inner" else "outer"].append(part)
            faces = {k: list(polygonize(unary_union(v))) if v else [] for k, v in rings.items()}
            shape = unary_union(faces["outer"]) if faces["outer"] else None
            if shape and faces["inner"]:
                shape = shape.difference(unary_union(faces["inner"]))
        return make_valid(shape) if shape is not None and not shape.is_empty else None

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

    roads, rails, water, wooded, grass, coast = [], [], [], [], [], []
    for item in ground:
        tags = item.get("tags", {})
        if "highway" in tags or "railway" in tags:
            if tags.get("tunnel") not in (None, "no") or tags.get("area") == "yes" or tags.get("indoor") == "yes":
                continue
            if tags.get("service") in ("parking_aisle", "drive-through") or not (l := line(item)):
                continue
            kind = ROADS.get(tags.get("highway"))
            clipped = l.intersection(FRAME)
            for part in getattr(clipped, "geoms", [clipped]):
                if isinstance(part, LineString) and part.length > 4:
                    if kind is None:
                        rails.append(pack(part.simplify(0.7).coords))
                    else:
                        lanes = re.match(r"\d+", tags.get("lanes", ""))
                        roads.append([kind, min(12, int(lanes.group())) if lanes else 0, pack(part.simplify(0.7).coords)])
        elif tags.get("natural") == "coastline":
            if l := line(item):
                coast.append(l)
        elif tags.get("waterway") in ("river", "canal"):
            if tags.get("tunnel") in (None, "no") and (l := line(item)):
                water.append(l.buffer(6 if tags["waterway"] == "canal" else 9, cap_style=2))
        elif tags.get("natural") == "water" or tags.get("waterway") == "riverbank":
            if tags.get("tunnel") in (None, "no") and tags.get("location") != "underground" and (s := area(item)):
                water.append(s)
        elif s := area(item):
            (wooded if any(tags.get(k) == v for k, v in WOODED) else grass).append(s)

    if coast:
        # The sea lies to the right of a coastline: cut the frame along it, and
        # keep the pieces that touch its right-hand side.
        lines = [l.intersection(FRAME) for l in coast]
        lines = [l for l in lines if not l.is_empty]
        faces = list(polygonize(unary_union([FRAME.exterior, *lines])))
        votes = [0.0] * len(faces)
        for merged in lines:
            for l in getattr(merged, "geoms", [merged]):
                if not isinstance(l, LineString):
                    continue
                for (x1, y1), (x2, y2) in zip(l.coords, l.coords[1:]):
                    d = math.hypot(x2 - x1, y2 - y1)
                    if d < 0.5:
                        continue
                    for side in (1, -1):
                        p = Point((x1 + x2) / 2 + side * (y2 - y1) / d * 0.2, (y1 + y2) / 2 - side * (x2 - x1) / d * 0.2)
                        for i, f in enumerate(faces):
                            if f.contains(p):
                                votes[i] += side * d
        water += [f for f, v in zip(faces, votes) if v > 0]

    merge = lambda shapes: unary_union(shapes).intersection(FRAME) if shapes else None
    water = merge(water)
    clear = (lambda s: s.difference(water) if s is not None and water is not None else s)
    wooded = clear(merge(wooded))
    grass = clear(merge(grass))
    if grass is not None and wooded is not None:
        grass = grass.difference(wooded)

    buildings = []
    for item in built:
        tags = item.get("tags", {})
        if tags.get("building") == "no" or tags.get("location") == "underground" or not (s := area(item)):
            continue
        number = lambda k: float(m.group()) if (m := re.match(r"\d+(\.\d+)?", tags.get(k, "").replace(",", "."))) else None
        height = number("height") or (number("building:levels") or 0) * 3.3 or 8.0
        for p in polygons(s, 20):
            c = p.centroid
            if math.hypot(c.x, c.y) <= HALF - 100 and height > 2.5 and (r := rings(Polygon(p.exterior), 0.8)) and len(r[0]) >= 6:
                buildings.append([round(min(height, 900)), r[0]])

    data = {
        "source": "© OpenStreetMap contributors, ODbL 1.0", "built": time.strftime("%Y-%m-%d", time.gmtime()),
        "latitude": lat0, "longitude": lon0, "half": HALF, "unit": UNIT,
        "water": [r for p in polygons(water, 60) if (r := rings(p, 0.8))],
        "wooded": [r for p in polygons(wooded, 60) if (r := rings(p, 1))],
        "grass": [r for p in polygons(grass, 60) if (r := rings(p, 1))],
        "roads": sorted(roads, key=lambda r: -r[0]), "rails": rails, "buildings": buildings,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.json"
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    share = (water.area if water is not None else 0) / FRAME.area
    print(name, {k: len(v) for k, v in data.items() if isinstance(v, list)}, f"water {share:.0%}", f"{path.stat().st_size // 1024} KB", flush=True)
    if len(roads) < 200 or len(buildings) < 500 or not 0 <= share < 0.8:
        raise SystemExit(f"{name}: implausible result")


for city in sys.argv[1:] or SITES:
    build(city, *SITES[city])
    time.sleep(10)
