"""PyQGIS: export the directional SP-123 carriageway and its elevation raster in SIRGAS 2000 / UTM 23S."""
import argparse
import bisect
import heapq
import json
import math
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

from qgis.core import (QgsApplication, QgsCoordinateReferenceSystem, QgsCoordinateTransform,
                       QgsFeature, QgsGeometry, QgsPointXY, QgsProject, QgsRasterLayer, QgsVectorLayer)

parser = argparse.ArgumentParser()
parser.add_argument("osm", type=Path)
parser.add_argument("der", type=Path)
parser.add_argument("dem", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--uphill", action="store_true")
args = parser.parse_args()
app = QgsApplication([], False)
app.initQgis()
project = QgsProject.instance()
utm = QgsCoordinateReferenceSystem("EPSG:31983")
project.setCrs(utm)
der = QgsVectorLayer(str(args.der), "DER-SP", "ogr")
dem = QgsRasterLayer(str(args.dem), "Terrain Tiles")
assert der.isValid() and dem.isValid()
project.addMapLayers([der, dem])
to_utm = QgsCoordinateTransform(QgsCoordinateReferenceSystem("EPSG:4326"), utm, project)
to_dem = QgsCoordinateTransform(utm, dem.crs(), project)
der_utm = QgsCoordinateTransform(der.crs(), utm, project)


def anchor(km):
    for f in der.getFeatures():
        if f["Rodovia"] == "SP 123" and f["KmInicial"] < km <= f["KmFinal"]:
            g = f.geometry()
            g.transform(der_utm)
            fraction = (km - f["KmInicial"]) / (f["KmFinal"] - f["KmInicial"])
            return g.interpolate(g.length() * fraction).asPoint()
    raise ValueError(f"Missing DER station {km}")


osm = ET.parse(args.osm)
nodes = {e.get("id"): QgsPointXY(float(e.get("lon")), float(e.get("lat"))) for e in osm.findall("node")}
layer = QgsVectorLayer("LineString?crs=EPSG:31983&field=way:string", "OpenStreetMap SP-123", "memory")
project.addMapLayer(layer)
orthophoto_nodes = json.loads(Path(__file__).with_name("orthophoto-nodes.json").read_text())
points = {}
ways = {}
edges = []
graph = defaultdict(list)
for way in osm.findall("way"):
    tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
    if not tags.get("highway") or "SP-123" not in tags.get("ref", "").split(";"):
        continue
    wid = way.get("id")
    ways[wid] = tags
    ids = [n.get("ref") for n in way.findall("nd")]
    for n in ids:
        if n not in points:
            point = to_utm.transform(nodes[n])
            if n in orthophoto_nodes:
                east, north, new_east, new_north = orthophoto_nodes[n]
                # A newer OSM survey must be checked against the imagery again.
                if point.distance(QgsPointXY(east, north)) < 0.01:
                    point = QgsPointXY(new_east, new_north)
            points[n] = point
    f = QgsFeature(layer.fields())
    f.setAttributes([wid])
    f.setGeometry(QgsGeometry.fromPolylineXY([points[n] for n in ids]))
    layer.dataProvider().addFeatures([f])
    for a, b in zip(ids, ids[1:]):
        length = points[a].distance(points[b])
        if length == 0:
            continue
        direction = tags.get("oneway", "yes" if tags.get("junction") == "roundabout" else "no")
        if direction != "-1":
            graph[a].append((b, length, wid, 1))
        if direction != "yes":
            graph[b].append((a, length, wid, -1))
        edges.append((a, b, wid))


def clip(km, key):
    ref = anchor(km)
    def project_edge(edge):
        a, b, _ = edge
        return QgsGeometry.fromPolylineXY([points[a], points[b]]).nearestPoint(QgsGeometry.fromPointXY(ref)).asPoint()
    forward = anchor(km - 0.02)
    def permitted(edge):
        a, b, wid = edge
        aligned = ((points[b].x()-points[a].x()) * (forward.x()-ref.x())
                   + (points[b].y()-points[a].y()) * (forward.y()-ref.y())) > 0
        start, end = (a, b) if aligned != args.uphill else (b, a)
        return any(dest == end and w == wid for dest, _, w, _ in graph[start])
    a, b, wid = edge = min(filter(permitted, edges), key=lambda e: ref.distance(project_edge(e)))
    p = points[key] = project_edge(edge)
    for start, end in [(a, b), (b, a)]:
        for dest, _, w, direction in graph[start][:]:
            if dest == end and w == wid:
                graph[start].append((key, points[start].distance(p), wid, direction))
                graph[key].append((end, p.distance(points[end]), wid, direction))
    print("DER", km, "offset to OSM (m)", round(ref.distance(p), 2))
    return key


start_km, end_km = (25.6, 46) if args.uphill else (46, 25.6)
start, finish = clip(start_km, "start"), clip(end_km, "finish")
queue = [(0, start)]
cost = {start: 0}
parents = {}
while queue:
    distance, n = heapq.heappop(queue)
    if n == finish:
        break
    if distance != cost[n]:
        continue
    for dest, length, wid, direction in graph[n]:
        trial = distance + length
        if trial < cost.get(dest, math.inf):
            cost[dest] = trial
            parents[dest] = (n, wid, direction)
            heapq.heappush(queue, (trial, dest))
path = []
n = finish
while n != start:
    prev, wid, direction = parents[n]
    path.append((points[n], wid, direction))
    n = prev
path.reverse()
line = QgsGeometry.fromPolylineXY([points[start]] + [p for p, _, _ in path])
length = line.length()
assert 19500 < length < 21800, length
ends = []
s = 0
last = points[start]
for p, _, _ in path:
    s += p.distance(last)
    ends.append(s)
    last = p
stations = list(range(0, int(length), 10))
if length - stations[-1] < 5:
    stations.pop()
stations.append(length)
centers = [line.interpolate(s).asPoint() for s in stations]


def terrain(p):
    y, ok = dem.dataProvider().sample(to_dem.transform(p), 1)
    if not ok or not math.isfinite(y):
        raise ValueError(f"Missing elevation at {p}")
    return y


raw = [terrain(p) for p in centers]
profile = raw.copy()
runs = []
for i, s in enumerate(stations):
    _, wid, direction = path[min(bisect.bisect_right(ends, s), len(path)-1)]
    t = ways[wid]
    one = t.get("oneway") in ("yes", "-1") or t.get("junction") == "roundabout"
    lanes = int(t.get("lanes", 1 if one else 2))
    travel_key = "lanes:forward" if direction == 1 else "lanes:backward"
    other_key = "lanes:backward" if direction == 1 else "lanes:forward"
    travel = lanes if one else int(t.get(travel_key, lanes - int(t.get(other_key, lanes - 1))))
    structure = "bridge" if t.get("bridge") == "yes" else "tunnel" if t.get("tunnel") == "yes" else "road"
    row = dict(way=wid, lanes=lanes, travelLanes=travel, structure=structure,
               inferredCount="lanes" not in t, inferredDirection=not one and lanes > 2 and travel_key not in t and other_key not in t)
    if not runs or row != {k:v for k,v in runs[-1].items() if k != "fromIndex"}:
        runs.append(dict(fromIndex=i, **row))

# Interpolate the deck/bore from its approaches, then smooth the DEM along the alignment.
structures = []
for i, run in enumerate(runs):
    if run["structure"] == "road":
        continue
    begin = run["fromIndex"]
    end = runs[i+1]["fromIndex"] if i+1 < len(runs) else len(raw)-1
    if structures and structures[-1][1] == begin and structures[-1][2] == run["structure"]:
        structures[-1][1] = end
    else:
        structures.append([begin, end, run["structure"]])
for begin, end, _ in structures:
    a, b = max(0, begin-2), min(len(raw)-1, end+2)
    for i in range(a+1, b):
        profile[i] = raw[a] + (raw[b]-raw[a]) * (stations[i]-stations[a]) / (stations[b]-stations[a])
# Limit DEM spikes at cuts/embankments; this bound is a reconstruction assumption.
lower, upper = profile.copy(), profile.copy()
for indices in [range(1, len(profile)), range(len(profile)-2, -1, -1)]:
    for i in indices:
        j = i - indices.step
        delta = 0.12 * abs(stations[i] - stations[j])
        lower[i] = min(lower[i], lower[j] + delta)
        upper[i] = max(upper[i], upper[j] - delta)
profile = [(lo+hi)/2 for lo,hi in zip(lower,upper)]
weights = [math.exp(-0.5*(k/2.8)**2) for k in range(-8, 9)]
heights = [sum(w * profile[min(len(raw)-1, max(0, i+k-8))] for k,w in enumerate(weights))/sum(weights)
           for i in range(len(raw))]
start_error, end_error = raw[0]-heights[0], raw[-1]-heights[-1]
heights = [h + start_error + (end_error-start_error)*s/length for h,s in zip(heights,stations)]
coords = [[round(p.x(), 3), round(p.y(), 3), round(h, 3)] for p,h in zip(centers, heights)]
# Calibrate the displayed km at the official DER segment boundaries on this carriageway.
marks = [(0, start_km), (length, end_km)]
for f in der.getFeatures():
    km = f["KmFinal"]
    if f["Rodovia"] == "SP 123" and 25.6 < km < 46:
        marks.append((round(line.lineLocatePoint(QgsGeometry.fromPointXY(anchor(km))), 2), km))
marks.sort()
feature = dict(type="Feature", crs={"type":"name","properties":{"name":"EPSG:31983"}},
               geometry=dict(type="LineString", coordinates=coords),
               properties=dict(startKm=start_km, endKm=end_km, kilometerMarks=marks, axisMeters=round(length, 2), stepMeters=10, sections=runs,
                               axisXY=[[round(p.x(), 3), round(p.y(), 3)] for p in line.asPolyline()],
                               sources=["DER-SP Sistema Rodoviário Estadual (CC BY 4.0)", "© OpenStreetMap contributors (ODbL)", "Mapzen Terrain Tiles (Terrarium)", "IGC-SP Ortofotos 2023/2024 (DataGEO ORTOFOTOS_SP_2023_2024)"]))
args.output.mkdir(parents=True, exist_ok=True)
def save(name, obj):
    (args.output/name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":"))+"\n")
save("sp123-up.geojson.json" if args.uphill else "sp123.geojson.json", feature)
if args.uphill:
    raise SystemExit(0)
bounds = line.boundingBox()
step = 40
x0 = math.floor((bounds.xMinimum()-320)/step)*step
y0 = math.floor((bounds.yMinimum()-320)/step)*step
cols = math.ceil((bounds.xMaximum()+320-x0)/step)+1
rows = math.ceil((bounds.yMaximum()+320-y0)/step)+1
save("sp123-terrain.json", dict(x=x0, y=y0, step=step, cols=cols, rows=rows,
     heights=[round(terrain(QgsPointXY(x0+i*step,y0+j*step))) for j in range(rows) for i in range(cols)]))
print("QGIS export", len(coords), "stations", round(length,1), "m", coords[0], coords[-1], "structures", structures)
