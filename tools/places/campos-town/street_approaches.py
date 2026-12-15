from network import Edge

XYZ = tuple[int, int, int]
TURNAROUND = 976608477
BAUMGART_LINK = Edge(976608478, 9037365111, 2377098527, False)


def open_return(roads: list[Edge], xyz: dict[int, XYZ]) -> None:
    """Reuse retired sample IDs so the tile seams retain their identities."""
    samples = [e.a for e in roads if e.way == TURNAROUND and e.a < 0]
    roads[:] = [e for e in roads if e.way != TURNAROUND]
    path = [BAUMGART_LINK.a, *samples[:21], BAUMGART_LINK.b]
    x, y, z = xyz[BAUMGART_LINK.a]
    u, v, w = xyz[BAUMGART_LINK.b]
    for i, node in enumerate(path[1:-1], 1):
        t = i / (len(path)-1)
        f = t*t*(3-2*t)
        xyz[node] = (round(x+(u-x)*f + 8200*t*(1-t)**2),
                     round(y+(v-y)*f), round(z+(w-z)*t - 6800*t*(1-t)**2))
    roads.extend(BAUMGART_LINK._replace(a=a, b=b) for a, b in zip(path, path[1:]))


def approaches(roads: list[Edge], xyz: dict[int, XYZ]) -> None:
    adjacent: dict[int, list[int]] = {}
    for e in roads:
        adjacent.setdefault(e.a, []).append(e.b)
        adjacent.setdefault(e.b, []).append(e.a)
    baumgart_bend(adjacent, xyz)
    andrade_street(adjacent, xyz)
    grade_junctions(adjacent, xyz)


def chain(adjacent: dict[int, list[int]], start: int, first: int, end: int) -> list[int]:
    path = [start, first]
    while path[-1] != end:
        if len(path) > 32 or len(adjacent[path[-1]]) != 2:
            raise ValueError(f'Recheck street approach at {start}')
        path.append(next(n for n in adjacent[path[-1]] if n != path[-2]))
    return path


def baumgart_bend(adjacent: dict[int, list[int]], xyz: dict[int, XYZ]) -> None:
    """Round the road axis itself so both lane markings and traffic follow the turn."""
    start = 3775545166
    first = max(adjacent[start], key=lambda n: xyz[n][0])
    path = chain(adjacent, start, first, 14444237721)
    start, end = xyz[path[0]], xyz[path[-1]]
    control = (406066, 5220, -79580)
    for i, node in enumerate(path[1:-1], 1):
        t = i / (len(path)-1)
        def component(k: int) -> int:
            return round((1-t)**2*start[k] + 2*t*(1-t)*control[k] + t*t*end[k])
        xyz[node] = component(0), component(1), component(2)


def andrade_street(adjacent: dict[int, list[int]], xyz: dict[int, XYZ]) -> None:
    north, south = 3875769784, 3875770141
    xyz[north] = 114700, 5012, -209700

    def curve(path: list[int], a: XYZ, b: XYZ) -> None:
        start, end = xyz[path[0]], xyz[path[-1]]
        for i, node in enumerate(path[1:-1], 1):
            t = i / (len(path)-1)
            def component(k: int) -> int:
                return round((1-t)**3*start[k] + 3*t*(1-t)**2*a[k] + 3*t*t*(1-t)*b[k] + t**3*end[k])
            xyz[node] = component(0), component(1), component(2)

    east = max(adjacent[north], key=lambda n: xyz[n][0] - xyz[n][2])
    west = min(adjacent[north], key=lambda n: xyz[n][0])
    link = max(adjacent[north], key=lambda n: xyz[n][2])
    curve(chain(adjacent, north, link, south), (114550,5012,-207800), (114050,5213,-205800))
    curve(chain(adjacent, north, west, 2786772098), (114750,5012,-210800), (114250,5005,-211700))
    curve(chain(adjacent, north, east, 7809384743), (115660,5012,-209620), (116630,5005,-209570))
    left = min(adjacent[south], key=lambda n: xyz[n][0])
    right = max(adjacent[south], key=lambda n: xyz[n][0])
    curve(chain(adjacent, south, left, 3875769790), (112710,5213,-204410), (112310,5220,-205080))
    curve(chain(adjacent, south, right, 7809421457), (114100,5213,-203565), (114850,5210,-202850))
    bend = 3875769790
    first = min(adjacent[bend], key=lambda n: xyz[n][0])
    curve(chain(adjacent, bend, first, 14444237214), (109630,5290,-205660), (109180,5250,-204890))


def grade_junctions(adjacent: dict[int, list[int]], xyz: dict[int, XYZ]) -> None:
    """Keep overlapping approaches level, then ease back into the surveyed grades."""
    def grade(node: int, direction: int, levels: list[int]) -> None:
        prev = None
        for level in levels:
            x, _, z = xyz[node]
            xyz[node] = x, level, z
            if prev is None:
                prev, node = node, direction
            else:
                prev, node = node, next(n for n in adjacent[node] if n != prev)

    for arm in adjacent[BAUMGART_LINK.b]:
        x, _, z = xyz[arm]
        if z < -91000:
            grade(BAUMGART_LINK.b, arm, [3710,3710,3699,3663,3615,3560,3509])
        elif x < xyz[BAUMGART_LINK.b][0]:
            grade(BAUMGART_LINK.b, arm, [3710,3709,3632,3530])
        else:
            grade(BAUMGART_LINK.b, arm, [3710,3711,3799])

    cruz = 593904382
    for arm in adjacent[cruz]:
        x, _, z = xyz[arm]
        if x < 172500:
            grade(cruz, arm, [716,716,674,596])
        elif z < xyz[cruz][2]:
            grade(cruz, arm, [716,716,725])
        else:
            grade(cruz, arm, [716,716,725,732,737,743])
