from collections import defaultdict

import numpy as np

from network import PORTAL, Edge
from osm_tags import layer

OFF_GRADE_M, CLEAR_TERRAIN_M, RAMP_ID = 1.5, .5, 10 ** 12


def promote_ramps(edges: list[Edge], ways: dict, xyz: dict, changed: set[int], ground, natural) -> tuple[list[Edge], int]:
    """Move the stretches of ordinary road that grade separation sank or raised off the ground into a layer.

    OSM maps most tunnel and viaduct approaches as plain road. Left in the ground pack, a ramp six metres down
    overlaps the street above it at the wrong height. In a layer it gets the cutting walls or the deck of its
    structure, and the ground pack keeps one height everywhere. Returns the edges and the number promoted."""
    level = {e.way: layer(ways[e.way]['tags']) if e.way in ways else 0 for e in edges}
    nodes = sorted({n for e in edges for n in (e.a, e.b) if n in changed})
    if not nodes:
        return edges, 0
    x, y, z = (np.array([xyz[n][k] for n in nodes]) / 100 for k in range(3))
    off = dict(zip(nodes, y - ground(None, x, z)))
    above = dict(zip(nodes, y - natural(None, x, z)))
    adjacent = defaultdict(list)
    for e in edges:
        adjacent[e.a].append(e)
        adjacent[e.b].append(e)
    result, promoted = [], 0
    for e in edges:
        ends = (off.get(e.a), off.get(e.b))
        # A raised stretch still under the natural ground stays on it; in a layer the terrain would pierce its deck.
        buried = None not in ends and sum(ends) > 0 and min(above[e.a], above[e.b]) < CLEAR_TERRAIN_M
        if level[e.way] or None in ends or PORTAL in (e.a, e.b) or max(map(abs, ends)) <= OFF_GRADE_M or buried:
            result.append(e)
            continue
        target = structure_level(e, adjacent, level, changed) or (1 if sum(ends) > 0 else -1)
        if (target > 0) != (sum(ends) > 0):
            target = 1 if sum(ends) > 0 else -1
        wid = (RAMP_ID + abs(e.way)) * 10 + target + 5
        if wid not in ways:
            tags = {k: v for k, v in ways[e.way]['tags'].items() if k not in ('bridge', 'tunnel', 'layer')}
            ways[wid] = {**ways[e.way], 'id': wid, 'tags': {**tags, 'layer': str(target)}}
        result.append(Edge(wid, e.a, e.b, e.one_way))
        promoted += 1
    return result, promoted


def structure_level(start: Edge, adjacent: dict, level: dict, changed: set[int]) -> int:
    """Level of the bridge or tunnel this ramp leads to, walking the sunk or raised road."""
    seen, queue = {start.a, start.b}, [start.a, start.b]
    while queue:
        n = queue.pop()
        for e in adjacent[n]:
            if level[e.way]:
                return level[e.way]
            m = e.b if e.a == n else e.a
            if m in changed and m not in seen:
                seen.add(m)
                queue.append(m)
    return 0
