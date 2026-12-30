"""Which stretches of a city's roads stand above the ground, and how high.

A bridge counts when it, or one it runs on into, passes over another road or a
railway; a bridge over a stream stays level with the street. From its ends the
road slopes down along the network until it is on the ground."""
import heapq, math
from collections import defaultdict
from shapely import STRtree
from shapely.geometry import LineString, Point

STOREY_M, SLOPE, STEEPEST, STEP_M = 6.4, 0.042, 0.11, 12


def level_at(tags, t):
    for rule in tags.get("level_rules") or []:
        low, high = rule.get("between") or (0, 1)
        if low <= t <= high:
            return rule.get("value") or 0
    return 0


def bridge_at(tags, t):
    for rule in tags.get("road_flags") or []:
        low, high = rule.get("between") or (0, 1)
        if low <= t <= high and "is_bridge" in (rule.get("values") or []):
            return True
    return False


def raise_roads(segments, rails, level_places=None):
    """`segments`: (tags, LineString in metres, kind, is_link). For each a list of pieces: (points, heights or None on the ground).
    Within `level_places` everything stays on the ground: landmark bridges with a model of their own have their deck there."""
    roads = []
    for tags, line, kind, link in segments:
        long, cuts = line.length, {0.0, 1.0}
        if long < 0.5:
            roads.append(None)
            continue
        walked = 0
        coords = list(line.coords)
        for a, b in zip(coords, coords[1:]):
            walked += math.dist(a[:2], b[:2])
            cuts.add(min(1.0, walked / long))
        joints = {}
        for joint in tags.get("connectors") or []:
            at = min(1.0, max(0.0, joint.get("at") or 0))
            joints[at] = joint["connector_id"]
            cuts.add(at)
        for rule in (tags.get("road_flags") or []) + (tags.get("level_rules") or []):
            cuts.update(rule.get("between") or ())
        cuts = sorted(cuts)
        full = [cuts[0]]
        for t in cuts[1:]:
            n = max(1, math.ceil((t - full[-1]) * long / STEP_M))
            start = full[-1]
            full += [start + (t - start) * i / n for i in range(1, n)] + [t]
        ts = [full[0]]
        for t in full[1:]:
            if t - ts[-1] > 1e-7 or t in joints:
                ts.append(t)
        points = [line.interpolate(t, normalized=True).coords[0][:2] for t in ts]
        roads.append({"tags": tags, "kind": kind, "link": link, "line": line, "ts": ts, "points": points, "joints": [joints.get(t) for t in ts]})

    # Nodes: a shared connector is one node.
    nodes, place = {}, []
    def node(key, point):
        if key not in nodes:
            nodes[key] = len(place)
            place.append(point)
        return nodes[key]
    edges, meets = defaultdict(list), defaultdict(list)
    for i, road in enumerate(roads):
        if not road:
            continue
        road["nodes"] = [node(joint or (i, k), point) for k, (joint, point) in enumerate(zip(road["joints"], road["points"]))]
        for a, b in zip(road["nodes"], road["nodes"][1:]):
            d = math.dist(place[a], place[b])
            edges[a].append((b, d))
            edges[b].append((a, d))
        for n in set(road["nodes"]):
            meets[n].append(i)

    # The pieces that are bridges, joined where they run on into each other.
    spans, parent = [], {}
    def root(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for i, road in enumerate(roads):
        if not road:
            continue
        for k in range(len(road["ts"]) - 1):
            middle = (road["ts"][k] + road["ts"][k + 1]) / 2
            if bridge_at(road["tags"], middle):
                a, b = road["nodes"][k], road["nodes"][k + 1]
                spans.append((i, k, max(1, level_at(road["tags"], middle)), a, b))
                for n in (a, b):
                    parent.setdefault(n, n)
                parent[root(a)] = root(b)
    ground = [(LineString(road["points"][k:k + 2]), level_at(road["tags"], (road["ts"][k] + road["ts"][k + 1]) / 2), i, k)
              for i, road in enumerate(roads) if road for k in range(len(road["ts"]) - 1)]
    ground += [(rail, 0, -1, -1) for rail in rails]
    tree = STRtree([line for line, *_ in ground])
    number = {(i, k): s for s, (i, k, *_) in enumerate(spans)}
    over = []  # (span, the span under it or None for the ground, the road's corners there)
    for s, (i, k, level, a, b) in enumerate(spans):
        for j in tree.query(LineString([place[a], place[b]]), predicate="intersects"):
            _, other, road, piece = ground[int(j)]
            # Joined to it, not under it.
            if other >= level or road == i or road >= 0 and {a, b} & set(roads[road]["nodes"][piece:piece + 2]):
                continue
            over.append((s, number.get((road, piece)), roads[road]["nodes"][piece:piece + 2] if road >= 0 else []))

    def spread(start, step, walls=()):
        best = dict(start)
        queue = [(cost, n) for n, cost in best.items()]
        heapq.heapify(queue)
        while queue:
            cost, n = heapq.heappop(queue)
            if cost > best[n] or cost > 600 or n in walls:
                continue
            for other, d in edges[n]:
                if cost + d * step < best.get(other, math.inf):
                    best[other] = cost + d * step
                    heapq.heappush(queue, (cost + d * step, other))
        return best

    # On the ground for certain: where ordinary streets meet that are not all bridges, and what is to stay level.
    bridged = defaultdict(set)
    for i, k, _, a, b in spans:
        bridged[a].add(i)
        bridged[b].add(i)
    firm = {}
    for n, at in meets.items():
        plain = [i for i in set(at) - bridged[n] if not roads[i]["link"] and roads[i]["kind"] >= 1]
        if len(edges[n]) > 2 and any(0 < k < len(roads[i]["nodes"]) - 1 for i in plain for k in [roads[i]["nodes"].index(n)]) or len(edges[n]) > 2 and len(plain) > 1:
            firm[n] = 0.0
    if level_places is not None:
        firm.update({n: 0.0 for n, point in enumerate(place) if level_places.contains(Point(point))})
    # A bridge that has no room to rise before what it crosses stays level (over the quays of a river, say).
    rise = spread(firm, 1)
    high = {root(spans[s][3]) for s, _, _ in over if rise.get(spans[s][3], math.inf) * STEEPEST > STOREY_M * 0.8}
    storeys = {s: 1 for s, span in enumerate(spans) if root(span[3]) in high}
    for _ in range(3):
        for s, under, _ in over:
            if s in storeys and under in storeys:
                storeys[s] = min(3, max(storeys[s], storeys[under] + 1))
    for s, under, corners in over:
        if s in storeys and under not in storeys:
            firm.update({n: 0.0 for n in corners if not (n in parent and root(n) in high)})
    rise = spread(firm, 1)
    lifted = defaultdict(float)
    for s, storey in storeys.items():
        for n in spans[s][3:]:
            lifted[n] = max(lifted[n], storey * STOREY_M)
    if not lifted:
        return [[(road["points"], None)] if road else [] for road in roads]
    most = max(lifted.values())
    fall = spread({n: (most - h) / SLOPE for n, h in lifted.items() if n not in firm}, 1, firm)

    def height(n):
        h = min(most - fall.get(n, math.inf) * SLOPE, rise.get(n, math.inf) * STEEPEST)
        return h if h > 0.35 else 0.0

    out = []
    for road in roads:
        pieces = []
        if road:
            heights = [height(n) for n in road["nodes"]]
            start = 0
            aloft = lambda k: heights[k] > 0 or heights[k + 1] > 0
            for k in range(len(heights) - 1):
                if k + 2 == len(heights) or aloft(k + 1) != aloft(k):
                    pieces.append((road["points"][start:k + 2], heights[start:k + 2] if aloft(k) else None))
                    start = k + 1
        out.append(pieces)
    return out
