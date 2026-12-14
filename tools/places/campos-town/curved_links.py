from math import ceil, dist, hypot
from typing import Callable

from link_geometry import dot, project, unit
from network import APPROACH, Edge, Point, inside


def curve(a: Point, b: Point, start: Point, end: Point, reach: float) -> list[Point]:
    length = dist(a,b)
    count = ceil(length / 3)
    path = [a]
    for i in range(1,count):
        t = i/count
        q = 1-t
        f = t*t*(3-2*t)
        u, v = 3*q*q*t*reach, 3*q*t*t*reach
        p = (a[0]+f*(b[0]-a[0])+u*start[0]-v*end[0], a[1]+f*(b[1]-a[1])+u*start[1]-v*end[1])
        path.append(p)
    path.append(b)
    for p, q, r in zip(path,path[1:],path[2:]):
        step = min(dist(p,q), dist(q,r))
        if step < 1 or dot(unit(p,q),unit(q,r)) < max(.976, 1-.5*(step/14)**2):
            return []
    return path


def curved_links(edges: list[Edge], points: dict[int, Point], levels: dict[int, float], ways: dict,
                 nearby: Callable, register: Callable, terrain: Callable, first_id: int) -> list[Edge]:
    graph = {}
    for e in edges:
        graph.setdefault(e.a,[]).append(e)
        graph.setdefault(e.b,[]).append(e)

    def other(n, e):
        return points[e.a if e.b == n else e.b]

    def eligible(e):
        if e.way <= 0 or e.way == APPROACH or e.one_way:
            return False
        tags = ways[e.way]['tags']
        return not (tags.get('bridge') or tags.get('tunnel') or tags.get('layer','0') != '0')

    def clear(path):
        a, b = path[0], path[-1]
        for p in path:
            if not inside(p):
                return False
            for e in nearby(p,p,16):
                u, v = points[e.a], points[e.b]
                margin = 9 if e.way == 0 else min(15, .80*dist(p,a), .80*dist(p,b))
                if dist(p,project(p,u,v)) < margin:
                    return False
        return True

    ends = [n for n, adj in graph.items() if len(adj)==1 and hypot(*points[n])>190 and eligible(adj[0])]
    junctions = [points[n] for n, adj in graph.items() if len(adj)>2]
    choices = []
    for n in ends:
        a = points[n]
        start = unit(other(n,graph[n][0]),a)
        candidates = {k for e in nearby(a,a,165) if e.way>0 for k in (e.a,e.b)}
        for m in candidates:
            if m not in graph or m not in levels or len(graph[m])>2 or not all(map(eligible,graph[m])):
                continue
            b = points[m]
            length = dist(a,b)
            if not 28 <= length <= 165 or abs(levels[n]-levels[m]) > .125*length or hypot(*b)<190:
                continue
            axis = unit(a,b)
            if dot(start,axis)<-.38:
                continue
            paired = len(graph[m])==1
            end = unit(b,other(m,graph[m][0]))
            if not paired:
                back = unit(other(m,graph[m][1]),b)
                if dot(end,back)<.94 or any(dist(b,j)<23 for j in junctions):
                    continue
                dx, dy = end[0]+back[0],end[1]+back[1]
                sign = 1 if dy*axis[0]-dx*axis[1]>0 else -1
                end = (sign*dy/hypot(dx,dy),-sign*dx/hypot(dx,dy))
            if dot(end,axis)<(.05 if paired else .55):
                continue
            score = length + 22*(2-dot(start,axis)-dot(end,axis)) - 40*paired
            choices.append((score,n,m,start,end,paired))

    used = set()
    links = []
    next_node = max(points)+1
    count = pairs = 0
    for _, n, m, start, end, paired in sorted(choices):
        if n in used or m in used or any(dist(points[m],p)<23 for p in junctions):
            continue
        length = dist(points[n],points[m])
        for factor in (.38,.55,.28):
            path = curve(points[n],points[m],start,end,length*factor)
            if not path or not clear(path):
                continue
            heights = terrain(path)
            if any(abs(h-levels[n]-(levels[m]-levels[n])*i/(len(path)-1))>5 for i,h in enumerate(heights)):
                continue
            last = n
            for p in path[1:]:
                node = m if p == path[-1] else next_node
                if node != m:
                    points[node] = p
                    next_node += 1
                link = Edge(first_id-count,last,node,False)
                links.append(link)
                register(link)
                last = node
            count += 1
            pairs += paired
            used.update((n,m))
            junctions.append(points[m])
            break
    print(f'{count-pairs} curved T junctions, {pairs} paired curves')
    return links
