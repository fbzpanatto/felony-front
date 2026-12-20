import math
from collections import defaultdict

from network import APPROACH, PERIMETER, Edge, Point, inside


def tangent_arc(a: Point, b: Point, c: Point, target_radius: float | None = None, perimeter=PERIMETER) -> list[Point]:
    incoming, outgoing = math.dist(a, b), math.dist(b, c)
    if min(incoming, outgoing) < .5:
        return []
    ux, uy = (b[0] - a[0]) / incoming, (b[1] - a[1]) / incoming
    vx, vy = (c[0] - b[0]) / outgoing, (c[1] - b[1]) / outgoing
    turn = math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    if abs(turn) < math.radians(14):
        return []
    trim = min(.46 * incoming, .46 * outgoing, 16., 4.5 / math.tan(abs(turn) / 4))
    if target_radius is not None:
        if target_radius * math.tan(abs(turn) / 2) >= min(incoming, outgoing):
            raise ValueError("Insufficient tangent length")
        trim = target_radius * math.tan(abs(turn) / 2)
    radius = trim / math.tan(turn / 2)
    x, y = b[0] - trim * ux, b[1] - trim * uy
    count = 2 * math.ceil(abs(turn) / math.radians(28))
    if abs(radius * turn) / count < .1:
        return []
    arc = []
    for step in range(count + 1):
        angle = turn * step / count
        along, across = radius * math.sin(angle), radius * (1 - math.cos(angle))
        point = x + along * ux - across * uy, y + along * uy + across * ux
        if not inside(point, perimeter):
            return []
        arc.append(point)
    return arc


def round_bends(edges: list[Edge], points: dict[int, Point], fixed: frozenset[int] = frozenset(), perimeter=PERIMETER) -> list[Edge]:
    neighbors = defaultdict(list)
    protected = set(fixed)
    for way, a, b, _ in edges:
        neighbors[a].append(b)
        neighbors[b].append(a)
        if way in (APPROACH, 229002366, 258848034):
            protected.update((a, b))

    halves = {}
    updates = {}
    sample = -1
    for node, adjacent in neighbors.items():
        if len(adjacent) != 2 or node in protected:
            continue
        a, c = adjacent
        arc = tangent_arc(points[a], points[node], points[c], perimeter=perimeter)
        if not arc:
            continue
        middle = len(arc) // 2
        ids = []
        for index, point in enumerate(arc):
            if index == middle:
                updates[node] = point
                continue
            updates[sample] = point
            ids.append(sample)
            sample -= 1
        halves[node, a] = ids[:middle][::-1]
        halves[node, c] = ids[middle:]

    points.update(updates)
    result = []
    for way, a, b, one_way in edges:
        path = [a, *halves.get((a, b), ()), *reversed(halves.get((b, a), ())), b]
        result.extend(Edge(way, start, end, one_way) for start, end in zip(path, path[1:]))
    return result
