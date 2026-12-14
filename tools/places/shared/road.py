import bisect
import heapq
import io
import json
import math
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
CACHE = ROOT / "tools/places/.cache"
DEM_CACHE = CACHE / "terrarium/14"
USER_AGENT = "game3d-places-build/1"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
DEM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/{x}/{y}.png"
DEM_ZOOM = 14
RETRY_WAITS = (10, 30, 90, 270)

A_AXIS = 6378137.0
FLAT = 1 / 298.257222101
K0 = 0.9996
LON0 = -45.0
FALSE_E = 500000.0
FALSE_N = 10000000.0

STEP_M = 10
SLOPE_MAX = 0.12
_n = FLAT / (2 - FLAT)
ALPHA = [
    _n / 2 - 2 * _n**2 / 3 + 5 * _n**3 / 16 + 41 * _n**4 / 180 - 127 * _n**5 / 288 + 7891 * _n**6 / 37800,
    13 * _n**2 / 48 - 3 * _n**3 / 5 + 557 * _n**4 / 1440 + 281 * _n**5 / 630 - 1983433 * _n**6 / 1935360,
    61 * _n**3 / 240 - 103 * _n**4 / 140 + 15061 * _n**5 / 26880 + 167603 * _n**6 / 181440,
    49561 * _n**4 / 161280 - 179 * _n**5 / 168 + 6601661 * _n**6 / 7257600,
    34729 * _n**5 / 80640 - 3418889 * _n**6 / 1995840,
    212378941 * _n**6 / 319334400,
]
BETA = [
    _n / 2 - 2 * _n**2 / 3 + 37 * _n**3 / 96 - _n**4 / 360 - 81 * _n**5 / 512 + 96199 * _n**6 / 604800,
    _n**2 / 48 + _n**3 / 15 - 437 * _n**4 / 1440 + 46 * _n**5 / 105 - 1118711 * _n**6 / 3870720,
    17 * _n**3 / 480 - 37 * _n**4 / 840 - 209 * _n**5 / 4480 + 5569 * _n**6 / 90720,
    4397 * _n**4 / 161280 - 11 * _n**5 / 504 - 830251 * _n**6 / 7257600,
    4583 * _n**5 / 161280 - 108847 * _n**6 / 3991680,
    20648693 * _n**6 / 638668800,
]
DELTA = [
    2 * _n - 2 * _n**2 / 3 - 2 * _n**3 + 116 * _n**4 / 45 + 26 * _n**5 / 45 - 2854 * _n**6 / 675,
    7 * _n**2 / 3 - 8 * _n**3 / 5 - 227 * _n**4 / 45 + 2704 * _n**5 / 315 + 2323 * _n**6 / 945,
    56 * _n**3 / 15 - 136 * _n**4 / 35 - 1262 * _n**5 / 105 + 73814 * _n**6 / 2835,
    4279 * _n**4 / 630 - 332 * _n**5 / 35 - 399572 * _n**6 / 14175,
    4174 * _n**5 / 315 - 144838 * _n**6 / 6237,
    601676 * _n**6 / 22275,
]
RADIUS = A_AXIS / (1 + _n) * (1 + _n**2 / 4 + _n**4 / 64 + _n**6 / 256)


def utm_forward(lat, lon):
    phi = np.radians(np.asarray(lat, dtype=float))
    dlam = np.radians(np.asarray(lon, dtype=float) - LON0)
    q = 2 * math.sqrt(_n) / (1 + _n)
    sphi = np.sin(phi)
    t = np.sinh(np.arctanh(sphi) - q * np.arctanh(q * sphi))
    xi = np.arctan2(t, np.cos(dlam))
    eta = np.arctanh(np.sin(dlam) / np.sqrt(1 + t * t))
    xi_s, eta_s = xi.copy(), eta.copy()
    for j, a in enumerate(ALPHA, 1):
        xi_s = xi_s + a * np.sin(2 * j * xi) * np.cosh(2 * j * eta)
        eta_s = eta_s + a * np.cos(2 * j * xi) * np.sinh(2 * j * eta)
    return FALSE_E + K0 * RADIUS * eta_s, FALSE_N + K0 * RADIUS * xi_s


def utm_inverse(e, n):
    xi = (np.asarray(n, dtype=float) - FALSE_N) / (K0 * RADIUS)
    eta = (np.asarray(e, dtype=float) - FALSE_E) / (K0 * RADIUS)
    xi0, eta0 = xi.copy(), eta.copy()
    for j, b in enumerate(BETA, 1):
        xi0 = xi0 - b * np.sin(2 * j * xi) * np.cosh(2 * j * eta)
        eta0 = eta0 - b * np.cos(2 * j * xi) * np.sinh(2 * j * eta)
    chi = np.arcsin(np.sin(xi0) / np.cosh(eta0))
    phi = chi.copy()
    for j, d in enumerate(DELTA, 1):
        phi = phi + d * np.sin(2 * j * chi)
    lam = np.arctan2(np.sinh(eta0), np.cos(xi0))
    return np.degrees(phi), LON0 + np.degrees(lam)


def download(url, data, validate):
    request = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
    for attempt in range(len(RETRY_WAITS) + 1):
        try:
            with urllib.request.urlopen(request, timeout=240) as response:
                body = response.read()
            validate(body)
            return body
        except urllib.error.HTTPError as err:
            if err.code not in (429, 502, 503, 504):
                raise
            reason = f"HTTP {err.code}"
        except (urllib.error.URLError, OSError, ValueError) as err:
            reason = type(err).__name__
        if attempt == len(RETRY_WAITS):
            sys.exit(f"download failed after retries: {url} ({reason})")
        print(f"retry {url} ({reason}) in {RETRY_WAITS[attempt]} s", flush=True)
        time.sleep(RETRY_WAITS[attempt])


def validate_overpass(body):
    if "elements" not in json.loads(body):
        raise ValueError("no elements")


def validate_png(body):
    Image.open(io.BytesIO(body)).load()


def ensure(path, fetch, url, data, validate):
    if path.exists():
        return
    if not fetch:
        sys.exit(f"cache miss (run with --fetch): {path.relative_to(ROOT)}")
    body = download(url, data, validate)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)


def parse_lanes(value):
    match = re.match(r"\s*(\d+)", value or "")
    return int(match.group(1)) if match else None


def parse_speed(value):
    match = re.match(r"\s*(\d+)\s*(km/h)?\s*$", value or "")
    return int(match.group(1)) if match else None


def way_is_oneway(tags):
    flag = tags.get("oneway")
    if flag is None:
        return tags.get("highway") == "motorway"
    return flag in ("yes", "true", "1", "-1")


def build_graph(elements, ref="SP-070", classes=("motorway", "trunk")):
    nodes = {}
    for el in elements:
        if el["type"] == "node" and "lat" in el:
            e, n = utm_forward(el["lat"], el["lon"])
            nodes[el["id"]] = (float(e), float(n))
    ways, graph = {}, {}
    for el in sorted((x for x in elements if x["type"] == "way"), key=lambda x: x["id"]):
        tags = el.get("tags", {})
        if tags.get("highway") not in classes:
            continue
        if ref not in [r.strip() for r in tags.get("ref", "").split(";")]:
            continue
        ways[el["id"]] = tags
        reversed_way = tags.get("oneway") == "-1"
        oneway = way_is_oneway(tags)
        for a, b in zip(el["nodes"], el["nodes"][1:]):
            if a not in nodes or b not in nodes:
                continue
            length = math.dist(nodes[a], nodes[b])
            if not reversed_way:
                graph.setdefault(a, {}).setdefault(b, (length, el["id"], 1))
            if reversed_way or not oneway:
                graph.setdefault(b, {}).setdefault(a, (length, el["id"], -1))
    return nodes, ways, graph


def dijkstra(graph, source):
    dist = {source: 0.0}
    parent = {}
    queue = [(0.0, source)]
    while queue:
        d, node = heapq.heappop(queue)
        if d != dist[node]:
            continue
        for dest in sorted(graph.get(node, {})):
            trial = d + graph[node][dest][0]
            if trial < dist.get(dest, math.inf):
                dist[dest] = trial
                parent[dest] = node
                heapq.heappush(queue, (trial, dest))
    return dist, parent


def longest_chain(graph, nodes, sign, candidates=40):
    starts = sorted((n for n in graph if graph[n]), key=lambda n: (sign * nodes[n][0], n))[:candidates]
    best = None
    for start in starts:
        dist, parent = dijkstra(graph, start)
        end = max(dist, key=lambda n: (sign * nodes[n][0], -n))
        extent = sign * (nodes[end][0] - nodes[start][0])
        if best is None or extent > best[0]:
            best = (extent, start, end, parent)
    _, start, end, parent = best
    path = [end]
    while path[-1] != start:
        path.append(parent[path[-1]])
    path.reverse()
    edges = [graph[a][b] for a, b in zip(path, path[1:])]
    poly = np.array([nodes[n] for n in path])
    cum = np.concatenate([[0.0], np.cumsum([e[0] for e in edges])])
    return dict(path=path, poly=poly, cum=cum, edges=edges)


def point_at(poly, cum, s):
    return np.array([np.interp(s, cum, poly[:, 0]), np.interp(s, cum, poly[:, 1])])


def project(pt, poly, cum):
    a, b = poly[:-1], poly[1:]
    seg = b - a
    sq = (seg**2).sum(axis=1)
    t = np.clip(((pt - a) * seg).sum(axis=1) / np.where(sq == 0, 1, sq), 0, 1)
    foot = a + seg * t[:, None]
    d = np.hypot(*(foot - pt).T)
    k = int(np.argmin(d))
    return float(cum[k] + t[k] * math.sqrt(sq[k])), float(d[k])


def subpath(poly, cum, s0, s1):
    inner = (cum > s0) & (cum < s1)
    pts = np.vstack([point_at(poly, cum, s0), poly[inner], point_at(poly, cum, s1)])
    return pts, np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])


def resample(poly, cum):
    length = float(cum[-1])
    stations = list(range(0, int(length), STEP_M))
    if length - stations[-1] < STEP_M / 2:
        stations.pop()
    stations = [float(s) for s in stations] + [length]
    xs = np.interp(stations, cum, poly[:, 0])
    ys = np.interp(stations, cum, poly[:, 1])
    return stations, np.column_stack([xs, ys])


def section_row(tags, direction, counters, wid):
    oneway = way_is_oneway(tags)
    lanes = parse_lanes(tags.get("lanes"))
    if lanes is None:
        lanes = 2
        counters["noLanes"].add(wid)
    counters["ways"].add(wid)
    if oneway:
        travel = lanes
    else:
        key = "lanes:forward" if direction == 1 else "lanes:backward"
        travel = parse_lanes(tags.get(key)) or max(1, lanes // 2)
    structure = "bridge" if tags.get("bridge") not in (None, "no") else "tunnel" if tags.get("tunnel") not in (None, "no") else "road"
    return dict(lanes=lanes, travelLanes=travel, structure=structure, maxspeed=parse_speed(tags.get("maxspeed")))


def build_sections(stations, chain, offset, ways, counters):
    runs = []
    cum = chain["cum"]
    for i, s in enumerate(stations):
        k = min(max(bisect.bisect_right(cum, offset + s) - 1, 0), len(chain["edges"]) - 1)
        _, wid, direction = chain["edges"][k]
        row = section_row(ways[wid], direction, counters, wid)
        if not runs or row != {k2: v for k2, v in runs[-1].items() if k2 != "fromIndex"}:
            runs.append(dict(fromIndex=i, **row))
    return runs


def smooth_profile(raw, stations, runs):
    structures = []
    for i, run in enumerate(runs):
        if run["structure"] == "road":
            continue
        begin = run["fromIndex"]
        end = runs[i + 1]["fromIndex"] if i + 1 < len(runs) else len(raw) - 1
        if structures and structures[-1][1] == begin and structures[-1][2] == run["structure"]:
            structures[-1][1] = end
        else:
            structures.append([begin, end, run["structure"]])
    profile = list(raw)
    for begin, end, _ in structures:
        a, b = max(0, begin - 2), min(len(raw) - 1, end + 2)
        for i in range(a + 1, b):
            profile[i] = raw[a] + (raw[b] - raw[a]) * (stations[i] - stations[a]) / (stations[b] - stations[a])
    lower, upper = list(profile), list(profile)
    for indices in [range(1, len(profile)), range(len(profile) - 2, -1, -1)]:
        for i in indices:
            j = i - indices.step
            delta = SLOPE_MAX * abs(stations[i] - stations[j])
            lower[i] = min(lower[i], lower[j] + delta)
            upper[i] = max(upper[i], upper[j] - delta)
    profile = [(lo + hi) / 2 for lo, hi in zip(lower, upper)]
    weights = [math.exp(-0.5 * (k / 2.8) ** 2) for k in range(-8, 9)]
    total = sum(weights)
    heights = [sum(w * profile[min(len(raw) - 1, max(0, i + k - 8))] for k, w in enumerate(weights)) / total
               for i in range(len(raw))]
    length = stations[-1]
    start_error, end_error = raw[0] - heights[0], raw[-1] - heights[-1]
    return [h + start_error + (end_error - start_error) * s / length for h, s in zip(heights, stations)]


def latlon_to_pixel(lat, lon):
    scale = (1 << DEM_ZOOM) * 256
    gx = (np.asarray(lon, dtype=float) + 180) / 360 * scale
    gy = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * scale
    return gx, gy


class Dem:
    def __init__(self, tile_range, paths):
        self.tx0, self.tx1, self.ty0, self.ty1 = tile_range
        self.grid = np.zeros(((self.ty1 - self.ty0 + 1) * 256, (self.tx1 - self.tx0 + 1) * 256))
        for (x, y), path in paths.items():
            try:
                rgb = np.asarray(Image.open(path).convert("RGB"), dtype=float)
            except OSError as err:
                sys.exit(f"corrupt cached DEM tile {path.relative_to(ROOT)} ({type(err).__name__}); delete it and rerun with --fetch")
            self.grid[(y - self.ty0) * 256:(y - self.ty0 + 1) * 256, (x - self.tx0) * 256:(x - self.tx0 + 1) * 256] = (
                rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768)

    def sample(self, lat, lon):
        gx, gy = latlon_to_pixel(lat, lon)
        u, v = gx - 0.5 - self.tx0 * 256, gy - 0.5 - self.ty0 * 256
        iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
        if iu.min() < 0 or iv.min() < 0 or iu.max() + 1 >= self.grid.shape[1] or iv.max() + 1 >= self.grid.shape[0]:
            sys.exit("DEM sample outside the cached mosaic")
        fu, fv = u - iu, v - iv
        g = self.grid
        return (g[iv, iu] * (1 - fu) * (1 - fv) + g[iv, iu + 1] * fu * (1 - fv)
                + g[iv + 1, iu] * (1 - fu) * fv + g[iv + 1, iu + 1] * fu * fv)


def check(ok, message):
    print(("PASS " if ok else "FAIL ") + message, flush=True)
    if not ok:
        sys.exit(1)


def r3(v):
    return round(float(v), 3)


def dump(obj):
    return (json.dumps(obj, sort_keys=True, separators=(",", ":")) + "\n").encode()
