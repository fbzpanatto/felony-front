from collections import Counter, defaultdict, deque
from math import dist

from link_geometry import project
from network import PORTAL, Edge, Point


def join_blocks(roads: list[Edge], points: dict[int, Point], ways: dict) -> list[Edge]:
    degree = Counter(n for e in roads for n in (e.a,e.b))
    araponga, side, canario = 2734763785, 12992601091, 3875784639
    bicudo, orsi = 952015667, 952015332
    if any(degree[n] != 1 for n in (araponga,side,bicudo,orsi)) or degree[canario] != 2:
        raise ValueError('Recheck Araponga and Capivari survey junctions')

    # Carry Araponga across the block, with the side street entering it at a T.
    x,y = points[araponga]
    points[side] = x+38, y+20
    # Stay on the street side of Praça Monteiro Lobato.
    x,y = points[952015663]
    points[bicudo], points[orsi] = (x-38,y+22), (x-17,y+57)
    square = ways[233921327]['nodes']
    for node in (bicudo,orsi):
        p = points[node]
        if any(dist(p,project(p,points[a],points[b])) < 13 for a,b in zip(square,square[1:])):
            raise ValueError('Capivari link overlaps the square')
    wid = min(e.way for e in roads)-1
    return roads + [Edge(wid,araponga,side,False), Edge(wid,side,canario,False), Edge(wid-1,bicudo,orsi,False)]


def trim_branches(roads: list[Edge], points: dict[int, Point], run: float) -> list[Edge]:
    graph = defaultdict(set)
    for e in roads:
        graph[e.a].add(e.b)
        graph[e.b].add(e.a)
    queue = deque((node,0.) for node,legs in graph.items() if len(legs)==1)
    while queue:
        node, length = queue.popleft()
        if node == PORTAL or length >= run or len(graph[node]) != 1:
            continue
        other = graph[node].pop()
        graph[other].remove(node)
        if len(graph[other]) == 1:
            queue.append((other,length+dist(points[node],points[other])))
    return [e for e in roads if e.b in graph[e.a]]


def align_switchbacks(roads: list[Edge], points: dict[int, Point]) -> list[Edge]:
    # These former forks share pavement well past the surveyed junction.
    degree = Counter(n for e in roads for n in (e.a,e.b))
    for apex, offsets in (
        (3882446229, ((3882446229,-18,-1), (8385930796,-12,-3), (8385930798,-9,-8),
                      (8385930799,-10,-14), (3882446235,-15,-18), (8385930797,-21,-20),
                      (3882446236,-26,-22))),
        (4027181430, ((4027181430,2,-23), (9037696338,-4,-16), (9037696339,-11,-22))),
        (3875768648, ((7809453045,-13,11), (3992406396,-8,3), (3875768648,0,0),
                      (593904390,8,3), (593904389,14,11), (593904388,21,28))),
    ):
        if any(degree[n] != 2 for n,_,_ in offsets):
            raise ValueError(f'Recheck switchback at {apex}')
        x,y = points[apex]
        for n,dx,dy in offsets:
            points[n] = x+dx,y+dy
    return roads


def irineu_junction(roads: list[Edge], points: dict[int, Point]) -> None:
    # Keep the sampled node IDs while opening the hairpin into Alameda Dezenove.
    junction = 4027191287
    adjacent: dict[int, list[int]] = defaultdict(list)
    for edge in roads:
        adjacent[edge.a].append(edge.b)
        adjacent[edge.b].append(edge.a)
    if len(adjacent[junction]) != 3:
        raise ValueError('Recheck Irineu junction')
    target = (2790., 2795.)
    arms = {
        7919450329: ((2780., 2835.), (2785., 2830.)),
        2753154289: ((2764.7, 2790.), (2777.5, 2792.)),
        7908046533: ((2815., 2802.), (2802., 2798.)),
    }
    for first in adjacent[junction]:
        chain = [junction, first]
        while chain[-1] not in arms:
            neighbors = adjacent[chain[-1]]
            if len(neighbors) != 2 or len(chain) > 40:
                raise ValueError('Recheck Irineu approaches')
            chain.append(next(n for n in neighbors if n != chain[-2]))
        start = points[chain[-1]]
        a, b = arms[chain[-1]]
        for index, node in enumerate(reversed(chain)):
            t = index / (len(chain)-1)
            def component(k: int) -> float:
                return (1-t)**3*start[k] + 3*t*(1-t)**2*a[k] + 3*t*t*(1-t)*b[k] + t**3*target[k]
            points[node] = component(0), component(1)


def adhemar_access(roads: list[Edge], xyz: dict[int, tuple[int, int, int]]) -> None:
    """Use a single avenue entrance and a separate four-way neighborhood crossing."""
    avenue, bend, crossing = 2377098415, 2377098422, 2734763734
    treze, pinho, beija = 229073109, 268120286, 268120251
    legs = {(e.way, e.a): i for i, e in enumerate(roads) if e.way in (treze, pinho, beija)}
    west = legs[treze, bend]
    roads[west] = roads[west]._replace(a=crossing)
    neck = legs[pinho, bend]
    if roads[neck].b != crossing:
        raise ValueError('Recheck Pinho access')
    # Move one Beija Flor sample to the longer avenue approach.
    south = legs[beija, crossing]
    extra = roads[south].b
    following = legs[beija, extra]
    roads[neck] = roads[neck]._replace(way=treze, b=extra)
    roads[south] = roads[neck]._replace(a=extra, b=crossing)
    roads[following] = roads[following]._replace(a=crossing)
    next_node = {(e.way, e.a): e.b for e in roads if e.way in (treze, pinho, beija)}

    def align(way: int, node: int, samples: list[tuple[int, int]]) -> None:
        for x, z in samples:
            node = next_node[way, node]
            xyz[node] = x, xyz[node][1], z

    align(treze, avenue, [(62979,-123120), (62739,-122170), (62499,-121220), (62259,-120270)])
    align(treze, crossing, [(61660,-120290), (61080,-120120), (60610,-119840)])
    align(pinho, crossing, [(63150,-120190), (64010,-120180), (64800,-120030), (65480,-119680),
                           (66020,-119180), (66420,-118640)])
    align(beija, crossing, [(62330,-119820), (62350,-119330), (62280,-118830)])
