"""Build the interpreted Carvalho Pinto and Floriano Rodrigues Pinheiro link."""
import argparse
import gzip
import hashlib
import json
import math
import sys
import urllib.parse
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from shared.road import (CACHE, DEM_CACHE, DEM_URL, ROOT, Dem, build_graph, check, dijkstra,
                         dump, ensure, latlon_to_pixel, longest_chain, project, resample, section_row, smooth_profile,
                         utm_forward, utm_inverse, validate_overpass, validate_png)

OUT = ROOT / "public/assets/places/taubate/v1"
SURVEY = CACHE / "taubate/overpass.json"
HIGHWAY = CACHE / "sp070/overpass.json"
QUERY = ('[out:json][timeout:90][bbox:-23.10,-45.70,-22.76,-45.42];'
         '(way[highway][ref~"SP-123|117/060"];node[amenity=fuel];node[highway=services];'
         'node[barrier=toll_booth];);(._;>;);out body;')
URL = "https://overpass.private.coffee/api/interpreter"
parser = argparse.ArgumentParser()
parser.add_argument('--fetch', action='store_true')
args = parser.parse_args()
highway_query = json.loads((OUT.parents[1]/'sp070/v3/manifest.json').read_bytes())['sources']['query']
ensure(HIGHWAY, args.fetch, URL + "?" + urllib.parse.urlencode({"data": highway_query}), None, validate_overpass)
ensure(SURVEY, args.fetch, URL + "?" + urllib.parse.urlencode({"data": QUERY}), None, validate_overpass)

GAP = SURVEY.with_name("878768892.json")
ensure(GAP, args.fetch, "https://api.openstreetmap.org/api/0.6/way/878768892/full.json", None, validate_overpass)

tags = {}
counters = dict(noLanes=set(), ways=set())


def highway():
    nodes, ways, graph = build_graph(json.loads(HIGHWAY.read_bytes())['elements'])
    tags.update(ways)
    axes = []
    for sign, booth in [(1, 1670109469), (-1, 1670109452)]:
        chain = longest_chain(graph, nodes, sign)
        km = chain['cum'][chain['path'].index(booth)]
        if sign == 1:
            check(abs(km - 103170) < 150, "Caçapava chainage")
            start, end = 59000, km + 16400
            cuts = [np.array([np.interp(s, chain['cum'], row) for row in chain['poly'].T]) for s in (start,end)]
        else:
            start, end = [project(p, chain['poly'], chain['cum'])[0] for p in cuts]
            check(start > km > end, "paired westbound cuts")
        axes.append((chain['poly'], chain['cum'], start, end, km, booth, chain['edges']))
    return axes


def approach():
    elements = json.loads(SURVEY.read_bytes())['elements']
    gap = json.loads(GAP.read_bytes())["elements"]
    for item in gap:
        if item["type"] == "way":
            assert item["nodes"][0] == 8175290395 and item["nodes"][-1] == 2638164336
            item["tags"]["ref"] = "SP-123"
    elements.extend(gap)
    nodes, ways, graph = build_graph(elements, "SP-123", ("motorway","trunk","primary","secondary","motorway_link"))
    tags.update(ways)
    axes = []
    for target, reverse in [((438743.666,7471156.638),True), ((438735.476,7471150.379),False)]:
        source = min(nodes, key=lambda n: math.dist(nodes[n], target))
        directed = graph
        if reverse:
            directed = {}
            for a, links in graph.items():
                for b, edge in links.items():
                    directed.setdefault(b,{})[a] = edge
        dist, parent = dijkstra(directed, source)
        path = [min(dist, key=lambda n: nodes[n][1])]
        check(24500 < dist[path[0]] < 26500, f"SP-123 approach {dist[path[0]]:.1f} m")
        while path[-1] != source:
            path.append(parent[path[-1]])
        edges = [directed[b][a] for a,b in zip(path,path[1:])]
        axes.append((np.array([nodes[n] for n in path]), np.r_[0,np.cumsum([e[0] for e in edges])],edges))
    return axes


def sample(poly, cum, stations):
    return np.column_stack([np.interp(stations, cum, row) for row in poly.T])


roads, approaches = highway(), approach()
surveys = []
profiles = []
for (poly,cum,start,end,km,booth,edges), (p,s,links) in zip(roads,approaches):
    surveys.append(np.vstack((sample(poly,cum,np.linspace(start,end,1101)),sample(p,s,np.linspace(0,s[-1],701))[1:])))
    idx = np.searchsorted(cum, np.linspace(start,end,1101), side='right')-1
    aid = np.searchsorted(s, np.linspace(0,s[-1],701)[1:], side='right')-1
    selected = [edges[i] for i in idx] + [links[min(i,len(links)-1)] for i in aid]
    profiles.append([section_row(tags[way], direction, counters, way) for _,way,direction in selected])
print("OSM lane fallbacks:",len(counters['noLanes']),"of",len(counters['ways']),"ways")
center = np.mean(surveys, axis=0)
lat, lon = utm_inverse(*center.T)
check(np.max(abs(np.array(utm_forward(lat,lon)) - center.T)) < .001, 'UTM round trip')
px, py = latlon_to_pixel(lat,lon)
wanted = {(int(x//256),int(y//256)) for u,v in zip(px,py) for x in [u-85,u+85] for y in [v-85,v+85]}
paths = {(x,y):DEM_CACHE/str(x)/f'{y}.png' for x,y in sorted(wanted)}
print('DEM tiles',len(paths),flush=True)
for (x,y),path in paths.items():
    ensure(path,args.fetch,DEM_URL.format(x=x,y=y),None,validate_png)
xs,ys = zip(*wanted)
dem = Dem((min(xs),max(xs),min(ys),max(ys)),paths)


def blur(values, width):
    weights = np.exp(-.5*(np.arange(-3*width,3*width+1)/width)**2)
    return np.convolve(np.pad(values,3*width,mode='edge'),weights/weights.sum(),mode='valid')


def ramp(v):
    t = np.clip(v,0,1)
    return t*t*(3-2*t)


def distances(xy):
    return np.r_[0,np.cumsum(np.linalg.norm(np.diff(xy,axis=0),axis=1))]


# Preserve the survey's lateral movement, fitting the two fixed world portals.
k = np.arange(1801)
z = np.interp(k,[0,1100,1800],[-15825.28,-25920,-32220])
offset = np.zeros(len(k))
for a,b in [(0,1100),(1100,1800)]:
    delta = center[b]-center[a]
    normal = np.array([delta[1],-delta[0]])/np.linalg.norm(delta)
    lateral = (center[a:b+1]-center[a]) @ normal
    offset[a:b+1] = blur(lateral,13)-blur(lateral,75)
envelope = ramp(k/85)*ramp((abs(k-1100)-18)/70)*ramp((1750-k)/90)
base = 2944.805 - .074*abs(z-z[0])*(1-ramp(k/90)) + 1315*ramp(k/1020)+670.195*ramp((k-1120)/600)
lo,hi = 0.,5.
for _ in range(40):
    scale = (lo+hi)/2
    axis = np.column_stack((base+scale*envelope*offset,z))
    if distances(axis)[-1] < 17790:
        lo = scale
    else:
        hi = scale
station = distances(axis)
check(abs(station[-1]-17790)<1, '17.79 km plus summit approach seam')
tangent = np.gradient(axis,axis=0)
right = np.column_stack((-tangent[:,1],tangent[:,0]))/np.linalg.norm(tangent,axis=1)[:,None]
spread = 11.78 + 4*ramp((k-5)/45) + 4*ramp((90-abs(k-1100))/60)
spread -= (15.78-6.5)*ramp((k-1140)/80) + (6.5-3.27)*ramp((k-1690)/60)
raw = dem.sample(lat,lon)
structures = []
for i,(outbound,inbound) in enumerate(zip(*profiles)):
    structure = outbound['structure'] if outbound['structure'] == inbound['structure'] else 'road'
    if not structures or structures[-1]['structure'] != structure:
        structures.append(dict(fromIndex=i,structure=structure))
heights = np.array(smooth_profile(raw,station,structures))
heights -= np.interp(k,[0,1800],[heights[0]+45.445,heights[-1]])
heights = blur(heights,12)
booth_index = round((roads[0][4]-59000)/(roads[0][3]-59000)*1100)
for at,flat,blend in [(0,0,65),(booth_index,6,36),(1100,20,55),(1800,10,60)]:
    target = {0:-45.445,1800:0}.get(at,heights[at])
    heights = target+(heights-target)*ramp((abs(k-at)-flat)/blend)
for _ in range(4):
    for seq in [range(1,1801),range(1799,-1,-1)]:
        for i in seq:
            y = heights[i-seq.step]
            heights[i] = max(y-.44,min(y+.44,heights[i]))
    heights = blur(heights,3)
check(abs(heights[0]+45.445)<1 and abs(heights[-1])<1,'profile endpoints')
heights += (-45.445-heights[0])*(1-ramp(k/50))-heights[-1]*ramp((k-1750)/50)
axes, marks, pois, pieces, tiles = {}, {}, [], {}, set()
for sign,c in [(1,'e'),(-1,'w')]:
    xy = axis + sign*right*spread[:,None]
    xy[0] = [2956.55,-15826.18] if sign==1 else [2933.06,-15824.38]
    y = heights + sign*1.105*(1-ramp(k/45))
    order = slice(None,None,sign)
    cum = distances(xy[order])
    stations, coords = resample(xy[order],cum)
    coord = np.interp(stations,cum,k[order])
    xyz = np.column_stack((coords[:,0],np.interp(coord,k,y),coords[:,1])).round(2)
    grade = max(abs(np.diff(xyz[:,1]))/np.linalg.norm(np.diff(coords,axis=0),axis=1))
    check(grade<.06,f'{c} grade {grade:.4f}')
    check((np.diff(coords[:,1])*sign<0).all(),'monotone northing')
    rows = []
    profile = profiles[0 if sign==1 else 1]
    for i,index in enumerate(coord):
        lanes = 3 if c=='e' and index<16 else 2 if index<1140 else 1
        speed = 110 if index<1050 else 70 if index<1190 else 80
        source = profile[round(index)]
        structure = source['structure']
        if rows and (lanes,speed,structure)==(rows[-1]['lanes'],rows[-1]['maxspeed'],rows[-1]['structure']):
            continue
        rows.append(dict(fromIndex=i,lanes=lanes,travelLanes=lanes,structure=structure,maxspeed=speed))
    axes[c] = dict(count=len(stations),lengthM=round(stations[-1],3),stepM=10,sections=rows)
    pieces[c] = np.rint(100*xyz).astype(int)
    at = lambda index: round(float(np.interp(index,k,cum[order])),3)
    marks[c] = sorted([[at(index),km,'approx'] for index,km in [(0,69.9),(booth_index,114),(1100,130.4),(1101,0),(1800,24.8)]])
    x,h,zp = xyz[np.argmin(abs(coord-booth_index))]
    pois.append(dict(c=c,kind='toll',osm=roads[0 if sign==1 else 1][5],stationM=at(booth_index),
                     chainKm=114,x=x,y=h,z=zp,plaza='cacapava-'+c))
    for x,zp in coords:
        for dx in [-125,125]:
            for dz in [-125,125]:
                tiles.add((round((x+dx)/480),round((zp+dz)/360)))
check(np.min(np.diff(axis[:,1])*-1)>0 and np.min(spread)>3,'right-hand traffic')
tiles = sorted((i,j) for i,j in tiles if j>=-89)
check(all(j<-4 for _,j in tiles),'outside city')
meta = []
seen = {c:set() for c in pieces}
seams = {}
OUT.mkdir(parents=True,exist_ok=True)
for i,j in tiles:
    x0,z0 = 480*i-240,360*j-180
    x,zp = np.meshgrid(x0+np.arange(49)*10,z0+np.arange(37)*10)
    u = np.interp(-zp.ravel(),-axis[:,1],k)
    lateral = np.clip(x.ravel()-np.interp(u,k,axis[:,0]),-600,600)
    lookup = sample(center,k,u)
    dx,dy = np.gradient(center,axis=0).T
    angle = np.interp(u,k,np.unwrap(np.arctan2(dx,dy)))
    relief = dem.sample(*utm_inverse(lookup[:,0]+lateral*np.cos(angle),lookup[:,1]-lateral*np.sin(angle)))
    ground = np.interp(u,k,heights)+(relief-np.interp(u,k,raw))*.65
    h = np.rint(10*ground).astype(int).tolist()
    for key,v in zip(zip(x.ravel(),zp.ravel()),h):
        assert seams.setdefault(key,v)==v
    chunks = []
    for c,pts in pieces.items():
        ids = np.where((abs(pts[:,0]-48000*i)<=26000)&(abs(pts[:,2]-36000*j)<=20000))[0]
        if not ids.size:
            continue
        a,b = int(ids[0]),int(ids[-1])+1
        seen[c].update(range(a,b))
        chunks.append(dict(c=c,k0=a,p=pts[a:b].flatten().tolist()))
    body = dump(dict(minX=x0,minZ=z0,h=h,axes=chunks))
    (OUT/f't_{i}_{j}.json').write_bytes(body)
    meta.append(dict(i=i,j=j,bytes=len(body),gz=len(gzip.compress(body,9,mtime=0))))
check(all(len(seen[c])==len(pieces[c]) for c in pieces),'station coverage')
sizes = [t['gz'] for t in meta]
check(sum(sizes)<600*1024,f'{len(meta)} tiles gzip {min(sizes)}..{max(sizes)} B total {sum(sizes)} B')
digest = lambda path:hashlib.sha256(path.read_bytes()).hexdigest()
manifest = dict(place='taubate',version=1,tiles=meta,axes=axes,kmMarks=marks,pois=pois,
    terrain=dict(cols=49,rows=37,stepM=10,unit='dm'),
    transform=dict(epsg=31983,altitudeOffsetM=677.79,placement='survey lateral residual fitted to world portals',
                   scale=round(scale,8),junction=axis[1100].round(3).tolist(),portal=axis[-1].tolist()),
    credits=["© OpenStreetMap contributors (ODbL)","Mapzen Terrain Tiles / AWS Open Data (Terrarium)",
             "DER-SP (CC BY 4.0)","Ecovias Leste Paulista (Caçapava km 114)"],
    sources=dict(query=QUERY,laneFallbackWays=sorted(counters['noLanes']),osmSha256={p.name if p!=HIGHWAY else 'sp070':digest(p) for p in [SURVEY,GAP,HIGHWAY]},
                 demZoom=14,demSha256=hashlib.sha256(b''.join(p.read_bytes() for p in paths.values())).hexdigest(),
                 approachWays=[sorted({e[1] for e in links}) for _,_,links in approaches]))
print('junction',axis[1100],'distance',station[1100])

# Use the existing one-way circulation at the town entrance to close the atlas.
town = OUT.parents[1]/'campos-town/v1/t_0_0.json'
town_rows = json.loads(town.read_bytes())['roads']
loop = []
node = 0
for way in [229002388,229002366,837084846,837084847,258848030,266394060,266394062,229002360,266394061,266394063,258848034,-229002388]:
    segments = [(a,b,p,q) if way>0 else (b,a,q,p) for w,a,b,*xyz in town_rows
                for p,q in [(xyz[:3],xyz[3:])] if w==abs(way)]
    assert any(a==node for a,b,p,q in segments)
    while any(a==node for a,b,p,q in segments):
        edge = next(e for e in segments if e[0]==node)
        segments.remove(edge)
        _,node,p,q = edge
        if not loop:
            loop.append(p)
        loop.append(q)
check(node==0,'town entrance circulation')
# Fit the coach swept path around the outer island between the two approach tangents.
start = loop.index([685,298,-9772])
end = loop.index([-863,298,-9792])
check(all(y == 300 for _,y,_ in loop[start+1:end]), 'Campos return grade')
controls = np.array([
    (685, -9772), (830, -10570), (1024, -11413), (1303, -12232),
    (1454, -12994), (1238, -13685), (715, -14197), (-101, -14466),
    (-967, -14846), (-1856, -14917), (-2574, -14501), (-2922, -13793),
    (-2833, -13032), (-2367, -12435), (-1678, -12162), (-1214, -11772),
    (-941, -11198), (-908, -10486), (-863, -9792),
])
turn = []
for a,b,c,d in zip(controls, controls[1:], controls[2:], controls[3:]):
    for t in (0, .25, .5, .75):
        x,z = ((1-t)**3*a + (3*t**3-6*t*t+4)*b + (-3*t**3+3*t*t+3*t+1)*c + t**3*d) / 6
        turn.append([round(x),300,round(z)])
manifest['townLoopCm'] = loop[:start+1] + turn + loop[end-1:]
manifest['sources']['townEntranceSha256'] = digest(town)
(OUT/'manifest.json').write_bytes(dump(manifest))
mountain = ROOT/'src/app/services/challenges/mountain'
serra = OUT.parents[1]/'sp123/v1'
serra.mkdir(parents=True,exist_ok=True)
files = ['sp123.geojson.json','sp123-up.geojson.json','sp123-terrain.json','campos-pilot.json']
for name in files:
    (serra/name).write_bytes((mountain/name).read_bytes())
(serra/'manifest.json').write_bytes(dump(dict(place='sp123',version=1,credits=manifest['credits'][:3],
    sources={name:digest(serra/name) for name in files})))

# Only the low-resolution corridor belongs in the world descriptor.
def simplify(points):
    delta = points[-1]-points[0]
    t = np.clip((points-points[0])@delta/(delta@delta),0,1)
    error = np.linalg.norm(points-points[0]-t[:,None]*delta,axis=1)
    split = int(np.argmax(error))
    if error[split]<20:
        return [points[0]]
    return simplify(points[:split+1])+simplify(points[split:])

survey = np.array(json.loads((serra/files[0]).read_bytes())['geometry']['coordinates'])
mount = (survey[::-1,:2]-survey[0,:2])*[1,-1]+[3840,-45360]
line = simplify(np.vstack((axis,mount)))[1:]+[mount[-1]]
rows = [f'{{ x: {round(x)}, z: {round(z)} }}' for x,z in line]
(ROOT/'src/app/models/campos-axis.ts').write_text(
    '// Generated by tools/places/taubate/build.py.\nexport const CAMPOS_AXIS = [\n'+
    ''.join('  '+', '.join(rows[i:i+4])+',\n' for i in range(0,len(rows),4))+'] as const;\n')
