import argparse
import bisect
import gzip
import hashlib
import heapq
import io
import json
import math
import re
import shutil
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
CACHE = ROOT / "tools/places/.cache"
OVERPASS_CACHE = CACHE / "sp070/overpass.json"
DEM_CACHE = CACHE / "terrarium/14"
OUT = ROOT / "public/assets/places/sp070/v3"

USER_AGENT = "game3d-places-build/1"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
DEM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/{x}/{y}.png"
DEM_ZOOM = 14
QUERY = ('[out:json][timeout:180][bbox:-23.60,-46.60,-22.95,-45.50];'
         '(way[highway~"^(motorway|trunk)$"][ref~"SP-070"];node[barrier=toll_booth];node[amenity=fuel];);'
         '(._;>;);out body;')
RETRY_WAITS = (10, 30, 90, 270)

A_AXIS = 6378137.0
FLAT = 1 / 298.257222101
K0 = 0.9996
LON0 = -45.0
FALSE_E = 500000.0
FALSE_N = 10000000.0

CUT_START_M = 44000.0
CUT_END_M = 59000.0
KM_OFFSET = 10.9
STEP_M = 10
Z_START = -1980
LEAD_IN_M = 360
TILE_W, TILE_H = 480, 360
PACK_HALF_M = 120
GRID_COLS, GRID_ROWS = 49, 37
PIECE_MARGIN_M = 20
SLOPE_MAX = 0.12
CITY_JOIN_M = 300.0
GZ_BUDGET = 600 * 1024
LANE_WIDTH_M = 5.94
TAPER_M_PER_LANE = 60
EDGE_INSET_M = 0.3
RAIL_OFFSET_M = 0.7
CLEARANCE_MIN_M = 3.0
CLEARANCE_TARGET_M = 4.0
SPREAD_SLOPE = 0.04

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


def build_graph(elements):
    nodes = {}
    for el in elements:
        if el["type"] == "node" and "lat" in el:
            e, n = utm_forward(el["lat"], el["lon"])
            nodes[el["id"]] = (float(e), float(n))
    ways, graph = {}, {}
    for el in sorted((x for x in elements if x["type"] == "way"), key=lambda x: x["id"]):
        tags = el.get("tags", {})
        if tags.get("highway") not in ("motorway", "trunk"):
            continue
        if "SP-070" not in [r.strip() for r in tags.get("ref", "").split(";")]:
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


def lanes_by_index(sections, count):
    """Mirrors laneTapers in road-taper.ts: each lane-count change ramps over TAPER_M_PER_LANE per lane, centred on the change."""
    changes = []
    for k in range(1, len(sections)):
        a, b = sections[k - 1], sections[k]
        if a["lanes"] != b["lanes"]:
            at = b["fromIndex"]
            changes.append([(at - 0.5) * STEP_M, a["lanes"], b["lanes"], TAPER_M_PER_LANE * abs(b["lanes"] - a["lanes"]) / 2])
    for k, change in enumerate(changes):
        room = min((change[0] - changes[k - 1][0]) / 2 if k else math.inf,
                   (changes[k + 1][0] - change[0]) / 2 if k + 1 < len(changes) else math.inf)
        change[3] = min(change[3], room)
    out = np.zeros(count)
    run = 0
    for i in range(count):
        if run + 1 < len(sections) and i >= sections[run + 1]["fromIndex"]:
            run += 1
        out[i] = sections[run]["lanes"]
        for mid, lo, hi, half in changes:
            if abs(i * STEP_M - mid) < half:
                out[i] = lo + (hi - lo) * (i * STEP_M - (mid - half)) / (2 * half)
                break
    return np.maximum.reduce([np.roll(out, d) for d in (-1, 0, 1)])


def rail_radius(lanes):
    return lanes * LANE_WIDTH_M / 2 + EDGE_INSET_M + RAIL_OFFSET_M


def nearest_on_polyline(points, poly):
    a, b = poly[:-1], poly[1:]
    seg = b - a
    sq = np.maximum((seg**2).sum(axis=1), 1e-9)
    dist = np.empty(len(points))
    index = np.empty(len(points), dtype=int)
    foot = np.empty_like(points)
    for k, p in enumerate(points):
        t = np.clip(((p - a) * seg).sum(axis=1) / sq, 0, 1)
        f = a + seg * t[:, None]
        d = np.hypot(*(f - p).T)
        m = int(np.argmin(d))
        dist[k], index[k], foot[k] = d[m], m, f[m]
    return dist, index, foot


def left_normals(xy):
    t = np.gradient(xy, axis=0)
    t /= np.hypot(*t.T)[:, None]
    return np.column_stack([-t[:, 1], t[:, 0]])


def relax(offsets):
    out = offsets.copy()
    drop = SPREAD_SLOPE * STEP_M
    for k in range(1, len(out)):
        out[k] = max(out[k], out[k - 1] - drop)
    for k in range(len(out) - 2, -1, -1):
        out[k] = max(out[k], out[k + 1] - drop)
    return np.where(out < 0.01, 0.0, out)


def clearance_to(a_xy, a_lanes, b_xy, b_lanes):
    dist, index, _ = nearest_on_polyline(a_xy, b_xy)
    partner = np.maximum(b_lanes[index], b_lanes[np.minimum(index + 1, len(b_lanes) - 1)])
    return dist - rail_radius(a_lanes) - rail_radius(partner), index


def spread_carriageways(e_xy, w_xy, e_lanes, w_lanes):
    """Pushes each carriageway away from the other so rail-to-rail clearance is at least CLEARANCE_TARGET_M."""
    n_e, n_w = left_normals(e_xy), left_normals(w_xy)
    _, _, foot_e = nearest_on_polyline(e_xy, w_xy)
    _, _, foot_w = nearest_on_polyline(w_xy, e_xy)
    sign_e = np.where(((e_xy - foot_e) * n_e).sum(axis=1) >= 0, 1.0, -1.0)
    sign_w = np.where(((w_xy - foot_w) * n_w).sum(axis=1) >= 0, 1.0, -1.0)
    off_e, off_w = np.zeros(len(e_xy)), np.zeros(len(w_xy))
    cur_e, cur_w = e_xy, w_xy
    for _ in range(60):
        gap_e, _ = clearance_to(cur_e, e_lanes, cur_w, w_lanes)
        gap_w, _ = clearance_to(cur_w, w_lanes, cur_e, e_lanes)
        short_e = np.maximum(0, CLEARANCE_TARGET_M - gap_e)
        short_w = np.maximum(0, CLEARANCE_TARGET_M - gap_w)
        if max(short_e.max(), short_w.max()) < CLEARANCE_TARGET_M - CLEARANCE_MIN_M - 0.5:
            break
        off_e = relax(off_e + short_e / 2)
        off_w = relax(off_w + short_w / 2)
        cur_e = e_xy + (sign_e * off_e)[:, None] * n_e
        cur_w = w_xy + (sign_w * off_w)[:, None] * n_w
    return cur_e, cur_w, off_e, off_w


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


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()

    e0, n0 = utm_forward(0.0, -45.0)
    check(abs(e0 - 500000) < 1e-6 and abs(n0 - 10000000) < 1e-6, "UTM (0,-45) -> (500000,10000000)")
    e1, n1 = utm_forward(-23.2, -46.1)
    lat_back, lon_back = utm_inverse(e1, n1)
    e2, n2 = utm_forward(lat_back, lon_back)
    check(math.hypot(e2 - e1, n2 - n1) < 1e-3, "UTM round trip < 1 mm")

    ensure(OVERPASS_CACHE, args.fetch, OVERPASS_URL, urllib.parse.urlencode({"data": QUERY}).encode(), validate_overpass)
    overpass_bytes = OVERPASS_CACHE.read_bytes()
    elements = json.loads(overpass_bytes)["elements"]

    nodes, ways, graph = build_graph(elements)
    east = longest_chain(graph, nodes, 1)
    west = longest_chain(graph, nodes, -1)
    print(f"chains: east {east['cum'][-1] / 1000:.2f} km, west {west['cum'][-1] / 1000:.2f} km", flush=True)

    cut_a = point_at(east["poly"], east["cum"], CUT_START_M)
    cut_b = point_at(east["poly"], east["cum"], CUT_END_M)
    e_poly, e_cum = subpath(east["poly"], east["cum"], CUT_START_M, CUT_END_M)
    wa, da = project(cut_b, west["poly"], west["cum"])
    wb, db = project(cut_a, west["poly"], west["cum"])
    check(wa < wb and max(da, db) < 200, f"westbound cuts ordered ({wa:.0f}..{wb:.0f} m), offsets {da:.0f}/{db:.0f} m")
    w_poly, w_cum = subpath(west["poly"], west["cum"], wa, wb)
    e_stations, e_xy = resample(e_poly, e_cum)
    w_stations, w_xy = resample(w_poly, w_cum)
    spread_counters = dict(noLanes=set(), ways=set())
    e_lanes = lanes_by_index(build_sections(e_stations, east, CUT_START_M, ways, spread_counters), len(e_stations))
    w_lanes = lanes_by_index(build_sections(w_stations, west, wa, ways, spread_counters), len(w_stations))
    e_xy, w_xy, e_off, w_off = spread_carriageways(e_xy, w_xy, e_lanes, w_lanes)
    check(e_off[0] == 0 and w_off[-1] == 0, "city-join ends are not moved by the spread")
    slope = max(np.abs(np.diff(o)).max() / STEP_M for o in (e_off, w_off))
    check(slope <= 0.05, f"spread offset slope {slope:.4f} <= 0.05 (1 m per 20 m)")
    gap_e, _ = clearance_to(e_xy, e_lanes, w_xy, w_lanes)
    gap_w, _ = clearance_to(w_xy, w_lanes, e_xy, e_lanes)
    min_gap = min(gap_e.min(), gap_w.min())
    check(min_gap >= CLEARANCE_MIN_M - 1e-6, f"rail-to-rail clearance {min_gap:.2f} m >= {CLEARANCE_MIN_M} everywhere")
    e_stations, e_xy = resample(e_xy, np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(e_xy, axis=0).T))]))
    w_stations, w_xy = resample(w_xy, np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(w_xy, axis=0).T))]))
    print(f"spread: max offset e {e_off.max():.2f} m, w {w_off.max():.2f} m (extra separation up to {e_off.max() + w_off.max():.2f} m)", flush=True)
    check(14900 < e_stations[-1] < 15100 and 14900 < w_stations[-1] < 15100,
          f"axis lengths {e_stations[-1]:.1f} / {w_stations[-1]:.1f} m")

    origin = (cut_a + point_at(w_poly, w_cum, w_cum[-1])) / 2
    heading = e_xy[20] - e_xy[0]
    ce, cn = heading / np.hypot(*heading)

    def to_world(xy):
        dx, dy = xy[:, 0] - origin[0], xy[:, 1] - origin[1]
        return dx * cn - dy * ce, Z_START - (dx * ce + dy * cn)

    def to_utm(x, z):
        n = Z_START - z
        return origin[0] + x * cn + n * ce, origin[1] - x * ce + n * cn

    ex, ez = to_world(e_xy)
    wx, wz = to_world(w_xy)
    check(abs(ex[0]) < 60 and abs(ez[0] - Z_START) < 60, f"eastbound station 0 at ({ex[0]:.1f}, {ez[0]:.1f}), expected (0, {Z_START})")
    near = [int(np.argmin(np.hypot(wx - ex[k], wz - ez[k]))) for k in range(0, 101, 10)]
    check(all(wx[m] < ex[k] for m, k in zip(near, range(0, 101, 10))), "westbound on the -x side of eastbound near the start")

    pack = set()
    for xs, zs in ((ex, ez), (wx, wz)):
        for x, z in zip(xs, zs):
            for i in range(math.floor((x - PACK_HALF_M + TILE_W / 2) / TILE_W), math.floor((x + PACK_HALF_M + TILE_W / 2) / TILE_W) + 1):
                for j in range(math.floor((z - PACK_HALF_M + TILE_H / 2) / TILE_H), math.floor((z + PACK_HALF_M + TILE_H / 2) / TILE_H) + 1):
                    pack.add((i, j))
    pack = sorted(pack)
    check(not any(abs(i) <= 4 and abs(j) <= 4 for i, j in pack), f"no packed tile inside |i|,|j|<=4 ({len(pack)} tiles)")

    corners_x, corners_z = [], []
    for i, j in pack:
        for di in (-1.5, 1.5):
            for dj in (-1.5, 1.5):
                corners_x.append(TILE_W * (i + di))
                corners_z.append(TILE_H * (j + dj))
    cu, cv = to_utm(np.array(corners_x), np.array(corners_z))
    clat, clon = utm_inverse(cu, cv)
    px0, py0 = latlon_to_pixel(clat.max(), clon.min())
    px1, py1 = latlon_to_pixel(clat.min(), clon.max())
    tile_range = (int(px0 // 256), int(px1 // 256), int(py0 // 256), int(py1 // 256))
    wanted = {(x, y): DEM_CACHE / str(x) / f"{y}.png"
              for x in range(tile_range[0], tile_range[1] + 1) for y in range(tile_range[2], tile_range[3] + 1)}
    for (x, y), path in sorted(wanted.items()):
        ensure(path, args.fetch, DEM_URL.format(x=x, y=y), None, validate_png)
    dem_hash = hashlib.sha256()
    for path in sorted(wanted.values(), key=lambda p: p.as_posix()):
        dem_hash.update(path.read_bytes())
    dem = Dem(tile_range, wanted)

    counters = dict(noLanes=set(), ways=set())
    e_sections = build_sections(e_stations, east, CUT_START_M, ways, counters)
    w_sections = build_sections(w_stations, west, wa, ways, counters)

    def profile_for(xy, stations, sections):
        lat, lon = utm_inverse(xy[:, 0], xy[:, 1])
        return smooth_profile([float(v) for v in dem.sample(lat, lon)], stations, sections)

    e_h = profile_for(e_xy, e_stations, e_sections)
    w_h = profile_for(w_xy, w_stations, w_sections)
    h0 = e_h[0]
    e_y = [h - h0 for h in e_h]
    w_y = [h - h0 for h in w_h]
    ramp_from = w_stations[-1] - CITY_JOIN_M
    far_gap = (w_y[0], e_y[-1])
    w_y = [y - w_y[-1] * max(0.0, s - ramp_from) / CITY_JOIN_M for y, s in zip(w_y, w_stations)]
    check(abs(e_y[0]) < 0.01 and abs(w_y[-1]) < 0.01, f"city-end heights meet the lead-in (e {e_y[0]:.3f}, w {w_y[-1]:.3f} m)")
    grade = max(abs(b - a) / (t - s) for ys, st in ((e_y, e_stations), (w_y, w_stations))
                for a, b, s, t in zip(ys, ys[1:], st, st[1:]))
    check(grade <= SLOPE_MAX, f"max grade after the city-end join {grade:.4f} <= {SLOPE_MAX}")
    print(f"far end report: eastbound end y {far_gap[1]:.2f} m, westbound start y {far_gap[0]:.2f} m", flush=True)

    seen = set()
    for i, j in pack:
        for r in range(GRID_ROWS):
            for c in range(GRID_COLS):
                seen.add((TILE_W * i - TILE_W // 2 + STEP_M * c, TILE_H * j - TILE_H // 2 + STEP_M * r))
    seen = sorted(seen)
    gx = np.array([p[0] for p in seen], dtype=float)
    gz = np.array([p[1] for p in seen], dtype=float)
    glat, glon = utm_inverse(*to_utm(gx, gz))
    ground = {p: int(v) for p, v in zip(seen, np.rint((dem.sample(glat, glon) - h0) * 10))}

    axes = {"e": (ex, e_y, ez), "w": (wx, w_y, wz)}
    files = {}
    tile_grids = {}
    for i, j in pack:
        min_x, min_z = TILE_W * i - TILE_W // 2, TILE_H * j - TILE_H // 2
        grid = [ground[(min_x + STEP_M * c, min_z + STEP_M * r)] for r in range(GRID_ROWS) for c in range(GRID_COLS)]
        tile_grids[(i, j)] = grid
        pieces = []
        for letter in ("e", "w"):
            xs, ys, zs = axes[letter]
            inside = [k for k in range(len(xs))
                      if min_x - PIECE_MARGIN_M <= xs[k] <= min_x + TILE_W + PIECE_MARGIN_M
                      and min_z - PIECE_MARGIN_M <= zs[k] <= min_z + TILE_H + PIECE_MARGIN_M]
            keep = sorted({k2 for k in inside for k2 in (k - 1, k, k + 1) if 0 <= k2 < len(xs)})
            for group in consecutive_runs(keep):
                flat = []
                for k in group:
                    flat += [int(round(xs[k] * 100)), int(round(ys[k] * 100)), int(round(zs[k] * 100))]
                pieces.append({"c": letter, "k0": group[0], "p": flat})
        files[(i, j)] = dump({"i": i, "j": j, "minX": min_x, "minZ": min_z, "h": grid, "axes": pieces})

    seam_ok = True
    for (i, j), grid in tile_grids.items():
        right = tile_grids.get((i + 1, j))
        if right and any(grid[r * GRID_COLS + GRID_COLS - 1] != right[r * GRID_COLS] for r in range(GRID_ROWS)):
            seam_ok = False
        below = tile_grids.get((i, j + 1))
        if below and grid[(GRID_ROWS - 1) * GRID_COLS:] != below[:GRID_COLS]:
            seam_ok = False
    check(seam_ok, "seam terrain samples identical")
    packed = set(pack)
    check(all((math.floor((x + TILE_W / 2) / TILE_W), math.floor((z + TILE_H / 2) / TILE_H)) in packed
              for xs, zs in ((ex, ez), (wx, wz)) for x, z in zip(xs, zs)), "every station inside a packed tile")

    def km_marks(stations, km_values):
        marks = []
        lo, hi = min(km_values), max(km_values)
        for km in range(math.ceil(lo), math.floor(hi) + 1):
            for k in range(len(stations) - 1):
                a, b = km_values[k], km_values[k + 1]
                if min(a, b) <= km <= max(a, b) and a != b:
                    marks.append([r3(stations[k] + (km - a) / (b - a) * (stations[k + 1] - stations[k])), km, "approx"])
                    break
        return marks

    e_km = [(CUT_START_M + s) / 1000 + KM_OFFSET for s in e_stations]
    w_km = [project(p, east["poly"], east["cum"])[0] / 1000 + KM_OFFSET for p in w_xy]

    axis_polys = {"e": (e_xy, e_stations, ex, e_y, ez), "w": (w_xy, w_stations, wx, w_y, wz)}
    pois = []
    toll_chains, fuel_chains = [], []
    chain_nodes = set(east["path"]) | set(west["path"])
    for el in sorted((x for x in elements if x["type"] == "node" and "lat" in x), key=lambda x: x["id"]):
        tags = el.get("tags", {})
        kind = "toll" if tags.get("barrier") == "toll_booth" else "fuel" if tags.get("amenity") == "fuel" else None
        if kind is None or (kind == "toll" and el["id"] not in chain_nodes):
            continue
        pt = np.array(nodes[el["id"]])
        best = min(((letter, *project(pt, axis_polys[letter][0], np.array(axis_polys[letter][1]))) for letter in ("e", "w")),
                   key=lambda t: t[2])
        letter, station, dist = best
        if dist > 300:
            continue
        chain = project(pt, east["poly"], east["cum"])[0] / 1000
        (toll_chains if kind == "toll" else fuel_chains).append(chain)
        _, stations, xs, ys, zs = axis_polys[letter]
        pois.append(dict(kind=kind, osm=el["id"], c=letter, stationM=r3(station),
                         x=r3(np.interp(station, stations, xs)), y=r3(np.interp(station, stations, ys)),
                         z=r3(np.interp(station, stations, zs)), chainKm=r3(chain)))
    tolls = [p for p in pois if p["kind"] == "toll"]
    check(sorted(p["c"] for p in tolls) == ["e", "w"] and all(abs(p["chainKm"] - 46.1) <= 0.3 for p in tolls),
          f"one toll booth per axis on the chain path at chain 46.1+-0.3: {[(p['osm'], p['c'], round(p['chainKm'], 2)) for p in tolls]}")
    check(any(abs(c - 55.3) <= 0.3 for c in fuel_chains), f"fuel at chain 55.3+-0.3 within 300 m (fuel chains {[round(c, 2) for c in fuel_chains]})")

    tiles_meta = []
    gz_sizes = []
    for (i, j), body in sorted(files.items()):
        gz = len(gzip.compress(body, 9, mtime=0))
        gz_sizes.append(gz)
        tiles_meta.append(dict(i=i, j=j, bytes=len(body), gz=gz))
    total_gz, total_raw = sum(gz_sizes), sum(t["bytes"] for t in tiles_meta)
    check(total_gz <= GZ_BUDGET, f"total gzip {total_gz} B <= {GZ_BUDGET}")
    print(f"tiles {len(files)}; gz min/median/max {min(gz_sizes)}/{int(statistics.median(gz_sizes))}/{max(gz_sizes)}; "
          f"total gz {total_gz}, total raw {total_raw}", flush=True)

    manifest = dict(
        version=3, place="sp070",
        credits=["© OpenStreetMap contributors (ODbL)", "Mapzen Terrain Tiles / AWS Open Data (Terrarium)"],
        sources=dict(overpassSha256=hashlib.sha256(overpass_bytes).hexdigest(), demSha256=dem_hash.hexdigest(),
                     demZoom=DEM_ZOOM, query=QUERY),
        transform=dict(epsg=31983, utmOrigin=[r3(origin[0]), r3(origin[1])], heading=[round(float(ce), 6), round(float(cn), 6)],
                       headingMode="start", zStart=Z_START, leadInM=LEAD_IN_M, altitudeOffsetM=r3(h0)),
        axes=dict(e=dict(stepM=STEP_M, count=len(e_stations), lengthM=r3(e_stations[-1]), sections=e_sections),
                  w=dict(stepM=STEP_M, count=len(w_stations), lengthM=r3(w_stations[-1]), sections=w_sections)),
        kmMarks=dict(e=km_marks(e_stations, e_km), w=km_marks(w_stations, w_km)),
        pois=pois,
        terrain=dict(stepM=STEP_M, unit="dm", cols=GRID_COLS, rows=GRID_ROWS),
        tiles=tiles_meta)

    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    for (i, j), body in files.items():
        (OUT / f"t_{i}_{j}.json").write_bytes(body)
    (OUT / "manifest.json").write_bytes(dump(manifest))
    print(f"lanes fallback (no lanes tag): {len(counters['noLanes'])} of {len(counters['ways'])} ways; pois {len(pois)}; h0 {h0:.2f} m", flush=True)


def consecutive_runs(indices):
    group = []
    for k in indices:
        if group and k != group[-1] + 1:
            yield group
            group = []
        group.append(k)
    if group:
        yield group


if __name__ == "__main__":
    main()
