from collections import defaultdict
from math import dist, floor, hypot

from curved_links import curved_links
from parallel_streets import simplify_forks
from through_streets import align_switchbacks, join_blocks, trim_branches
from link_geometry import dot, project, unit
from network import APPROACH, PORTAL, Edge, Point, inside


def cells(a: Point, b: Point, pad: float):
    for x in range(floor((min(a[0], b[0])-pad)/60), floor((max(a[0], b[0])+pad)/60)+1):
        for y in range(floor((min(a[1], b[1])-pad)/60), floor((max(a[1], b[1])+pad)/60)+1):
            yield x, y


def protected(tags: dict) -> bool:
    return any(tags.get(k) for k in ('waterway', 'leisure', 'railway', 'barrier')) or tags.get('natural') == 'water' or tags.get('place') == 'square'


def street_links(edges: list[Edge], ways: dict, points: dict[int, Point], levels: dict[int, float], barriers: set[int], terrain) -> list[Edge]:
    graph = defaultdict(list)
    grid = defaultdict(list)
    for edge in edges:
        graph[edge.a].append(edge.b)
        graph[edge.b].append(edge.a)
        for cell in cells(points[edge.a], points[edge.b], 0):
            grid[cell].append(edge)

    def nearby(a, b, pad):
        return {e for cell in cells(a,b,pad) for e in grid[cell]}

    # Keep the divided portal, circulation islands and opposing carriageways.
    keep = set()
    for e in edges:
        if not e.one_way:
            continue
        tags = ways[e.way]['tags']
        a, b = points[e.a], points[e.b]
        if tags.get('junction') == 'roundabout' or tags['highway'].endswith('_link') or min(hypot(*a), hypot(*b)) < 175:
            keep.add(e.way)
            continue
        mid = ((a[0]+b[0])/2, (a[1]+b[1])/2)
        for other in nearby(mid,mid,24):
            if not other.one_way or e.way == other.way or not tags.get('name') or tags['name'] != ways[other.way]['tags'].get('name'):
                continue
            u, v = points[other.a], points[other.b]
            if dot(unit(a,b),unit(u,v)) < -.92 and dist(mid,project(mid,u,v)) < 24:
                keep.update((e.way,other.way))

    for wid, way in ways.items():
        if not protected(way['tags']):
            continue
        for a, b in zip(way['nodes'], way['nodes'][1:]):
            for cell in cells(points[a],points[b],0):
                grid[cell].append(Edge(0,a,b,False))
    for n in barriers & points.keys():
        for cell in cells(points[n],points[n],0):
            grid[cell].append(Edge(0,n,n,False))

    def clear(a, b):
        obstacles = nearby(a,b,15)
        count = int(dist(a,b)/3)+1
        for k in range(count+1):
            p = (a[0]+(b[0]-a[0])*k/count, a[1]+(b[1]-a[1])*k/count)
            if not inside(p):
                return False
            for e in obstacles:
                u, v = points[e.a], points[e.b]
                margin = 9 if e.way == 0 else min(15, .65*dist(p,a), .8*dist(p,b))
                if dist(p,project(p,u,v)) < margin:
                    return False
        return True

    junctions = [points[n] for n in graph if len(graph[n]) > 2]
    options = []
    for n, adj in graph.items():
        if len(adj) != 1 or n == PORTAL:
            continue
        a = points[n]
        heading = unit(points[adj[0]],a)
        if hypot(*a) < 190:
            continue
        for e in nearby(a,a,115):
            if not e.way or e.way in keep or e.way == APPROACH or n in (e.a,e.b):
                continue
            tags = ways[e.way]['tags']
            if tags.get('bridge') or tags.get('tunnel') or tags.get('layer','0') != '0':
                continue
            u, v = points[e.a], points[e.b]
            b = project(a,u,v)
            target = min((e.a,e.b), key=lambda m: dist(b,points[m]))
            if dist(b,points[target]) < 6:
                b = points[target]
                if len(graph[target]) != 2:
                    continue
            else:
                target = None
            length = dist(a,b)
            if not 18 <= length <= 115:
                continue
            direction = unit(a,b)
            forward = dot(heading,direction)
            skew = abs(dot(unit(u,v),direction))
            if forward < -.08 or skew > .48:
                continue
            if target and any(abs(dot(unit(b,points[m]),direction)) > .55 for m in graph[target]):
                continue
            h = levels[e.a] + (levels[e.b]-levels[e.a])*dist(b,u)/dist(u,v)
            grade = abs(h-levels[n])/length
            if grade > .12 or any(dist(b,j)<22 for j in junctions):
                continue
            score = length + 28*(1-forward) + 30*skew + 180*grade
            options.append((score,n,e,b,target))

    split = {}
    links = []
    used = set()
    for _, n, e, b, target in sorted(options):
        if n in used or e in split or not clear(points[n],b):
            continue
        if any(dist(b,points[l.b]) < 25 for l in links):
            continue
        if not target:
            target = max(points)+1
            points[target] = b
            split[e] = target
        link = Edge(-1-len(links),n,target,False)
        links.append(link)
        used.add(n)
        for cell in cells(points[n],b,0):
            grid[cell].append(link)

    junction_count = len(links)
    ends = [n for n, adj in graph.items() if len(adj) == 1 and n not in used and hypot(*points[n]) > 190]
    pairs = []
    for index, n in enumerate(ends):
        a = points[n]
        for m in ends[index+1:]:
            b = points[m]
            length = dist(a,b)
            if not 18 <= length <= 115 or abs(levels[n]-levels[m]) > .12*length:
                continue
            first = dot(unit(points[graph[n][0]],a),unit(a,b))
            last = dot(unit(points[graph[m][0]],b),unit(b,a))
            if min(first,last) < .05 or first+last < .9:
                continue
            pairs.append((length + 30*(2-first-last),n,m))
    for _, n, m in sorted(pairs):
        if n in used or m in used or not clear(points[n],points[m]):
            continue
        link = Edge(-1-len(links),n,m,False)
        links.append(link)
        used.update((n,m))
        for cell in cells(points[n],points[m],0):
            grid[cell].append(link)

    result = []
    for e in edges:
        edge = e._replace(one_way=e.way in keep)
        if e in split:
            result.extend((edge._replace(b=split[e]),edge._replace(a=split[e])))
        else:
            result.append(edge)
    print(f'{junction_count} T junctions, {len(links)-junction_count} paired links, {len(keep)} one-way roads retained')
    def register(link):
        for cell in cells(points[link.a],points[link.b],0):
            grid[cell].append(link)

    roads = result + links
    roads += curved_links(roads, points, levels, ways, nearby, register, terrain, -1-len(links))
    roads = join_blocks(ilse_junction(roads, points), points, ways)
    for run in (25,45,75):
        roads = trim_branches(roads, points, run)
        for cell in grid:
            grid[cell] = [e for e in grid[cell] if not e.way]
        for road in roads:
            register(road)
        roads += curved_links(roads, points, levels, ways, nearby, register, terrain, min(e.way for e in roads)-1)
    # The synthetic slip beside Emilio Ribas rejoins the same avenue via Roberto Jeffery.
    roads = [e for e in roads if not (e.way < 0 and 2376447823 in (e.a, e.b))]
    roads = simplify_forks(trim_branches(roads, points, float('inf')))
    return align_switchbacks(roads, points)


def ilse_junction(roads: list[Edge], points: dict[int, Point]) -> list[Edge]:
    # The public stub ends between the river and a private bridge. Turn back to Rua Ilse Kolierists.
    tip, base = 8604864829, 7809707569
    street = next(e for e in roads if e.way == 836768468 and {e.a,e.b} == {8604864830,7809707567})
    left, right = points[8604864830], points[7809707567]
    junction = max(points)+1
    points[junction] = (left[0]*.30+right[0]*.70, left[1]*.30+right[1]*.70)
    x,y = points[junction]
    dx,dy = unit(left,right)
    points[tip] = (x+dy*10,y-dx*10)
    if not 12 < dist(points[base],points[tip]) < 23 or not inside(points[junction]):
        raise ValueError('Recheck Rua Ilse Kolierists alignment')
    roads.remove(street)
    roads.extend((street._replace(b=junction), street._replace(a=junction),
                  Edge(min(e.way for e in roads)-1,tip,junction,False)))
    return roads
