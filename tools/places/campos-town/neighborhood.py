from collections import defaultdict
from math import cos, dist, radians, sin

from network import Edge
from street_approaches import XYZ


def neighborhood_crossings(roads: list[Edge], xyz: dict[int, XYZ]) -> list[Edge]:
    adjacent = defaultdict(list)
    for edge in roads:
        adjacent[edge.a].append(edge)
        adjacent[edge.b].append(edge)

    changes: dict[Edge, list[Edge]] = {}
    sample = -1_000_000

    def approach(center: int, start: int, way: int, angle: float, reach: int, outgoing: bool | None = None) -> None:
        nonlocal sample
        node = start
        edge, = (e for e in adjacent[start] if e.way == way and (outgoing is None or (e.a == start) == outgoing))
        assert not edge.one_way
        first = edge
        path = []
        onward = None
        while True:
            path.append(edge)
            node = edge.b if edge.a == node else edge.a
            if len(adjacent[node]) != 2:
                onward = None
                break
            onward, = (e for e in adjacent[node] if e != edge)
            if dist(xyz[node], xyz[start]) >= reach*100:
                break
            edge = onward

        x, y, z = xyz[center]
        u, v, w = xyz[node]
        tx, _, tz = xyz[onward.b if onward.a == node else onward.a] if onward else (2*u-x, v, 2*w-z)
        run = dist((x,z), (u,w))
        length = run * .48
        ax, az = length*cos(radians(angle)), length*sin(radians(angle))
        scale = length / dist((u,w), (tx,tz))
        bx, bz = (u-tx)*scale, (w-tz)*scale
        count = round(run/245)
        chain = [center]
        for i in range(1,count):
            t = i/count
            blend = t*t*(3-2*t)
            a, b = 3*t*(1-t)**2, 3*t*t*(1-t)
            sample -= 1
            xyz[sample] = (round(x+(u-x)*blend+ax*a+bx*b), round(y+(v-y)*t),
                           round(z+(w-z)*blend+az*a+bz*b))
            chain.append(sample)
        chain.append(node)
        if first.b == start:
            chain.reverse()
        for e in path:
            changes[e] = []
        changes[first] = [Edge(way,a,b,False) for a,b in zip(chain,chain[1:])]

    # Replace the paired slip roads and small central rings with single shared junctions.
    machado = 2377098171
    xyz[machado] = 458100, -528, -337550
    approach(machado,8386082900,266697612,-157,26)
    approach(machado,8386082898,266699468,16,26)
    approach(machado,8386082899,266699476,-71,26)
    approach(machado,8386082901,741094856,112,26)

    cesar = 2377098339
    xyz[cesar] = 246800, 2365, -154500
    approach(cesar,2377098324,229073111,-180,40)
    approach(cesar,2377098323,266580597,-97,29)
    approach(cesar,2377098325,229073125,20,49)
    approach(cesar,cesar,229073094,89,1)

    azaleas = 2724396335
    xyz[azaleas] = 408550, 875, -262600
    link, = (e for e in adjacent[azaleas] if e.way == 266955330 and e.a == azaleas)
    while True:
        changes[link] = []
        if link.b == 2377098193:
            break
        link, = (e for e in adjacent[link.b] if e.a == link.b and e.way == link.way)
    approach(azaleas,2377098193,266955333,-121,31)
    approach(azaleas,2377098193,741151078,159,31)
    approach(azaleas,azaleas,266955330,78,44,outgoing=False)
    approach(azaleas,azaleas,266955343,-38,49)

    oswaldo = 2734830540
    approach(oswaldo,oswaldo,268126061,-64,47,outgoing=False)
    approach(oswaldo,oswaldo,268126061,103,55,outgoing=True)
    approach(oswaldo,oswaldo,268126065,33,46)
    approach(oswaldo,oswaldo,268126067,-152,56)

    gaiola = 2376435104
    approach(gaiola,gaiola,266394053,-41,35)
    approach(gaiola,gaiola,740050949,-139,39)

    return [leg for edge in roads for leg in changes.get(edge,[edge])]


def monte_rosa(roads: list[Edge], xyz: dict[int, XYZ]) -> None:
    # Keep both surveyed legs and distribute the descent over the full scenic bend.
    onward = {e.a: e.b for e in roads if e.way == 855889122}
    onward.update({e.b: e.a for e in roads if e.way == 373906058})
    path = [7979942241]
    while path[-1] != 7981156357:
        path.append(onward[path[-1]])

    x,y,z = xyz[path[0]]
    u,v,w = xyz[path[-1]]
    points = [(x,z)]
    lengths = [0.]
    for (a,b), (c,d), (e,f) in [
        ((251400,-7990),(252500,-6100),(254000,-6100)),
        ((255270,-6100),(256300,-7130),(256300,-8400)),
        ((256300,-10100),(253000,-12000),(252000,-14300)),
        ((251400,-15680),(250700,-16350),(u,w)),
    ]:
        for k in range(1,51):
            t = k/50
            s = 1-t
            point = (s**3*x+3*s*s*t*a+3*s*t*t*c+t**3*e, s**3*z+3*s*s*t*b+3*s*t*t*d+t**3*f)
            lengths.append(lengths[-1]+dist(points[-1],point))
            points.append(point)
        x,z = e,f

    j = 1
    for i,node in enumerate(path[1:-1],1):
        t = i/(len(path)-1)
        run = t*lengths[-1]
        while lengths[j] < run:
            j += 1
        alpha = (run-lengths[j-1])/(lengths[j]-lengths[j-1])
        x,z = (round(a+(b-a)*alpha) for a,b in zip(points[j-1],points[j]))
        xyz[node] = x, round(y+(v-y)*t), z
