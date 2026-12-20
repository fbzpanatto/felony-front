from grade_separation import overlaps
from level_spacing import half_width
from network import Edge
from osm_tags import layer
from ramp_levels import RAMP_ID

SHARE_DY_M, GROUND_DY_M, BESIDE_DY_M, SHARE_ID, PASSES = 1.5, .8, .5, 2 * 10 ** 12, 3


def share_levels(edges: list[Edge], ways: dict, xyz: dict) -> tuple[list[Edge], int]:
    """Put roads on different levels that lie over each other at nearly the same height on one level.

    Parallel decks a few metres apart in reality (Glicério) and structure ends beside their street overlap at game lane
    widths and cannot separate sideways or stack. On two levels each draws its own kerbs and rails through the other's
    lanes; on one level they share pavement. Ground never moves: a structure at grade joins it. Between two structures
    the lower level joins the higher. Returns the edges and the number moved."""
    tags = lambda e: ways[e.way]['tags'] if e.way in ways else {}
    reach = lambda e: half_width(tags(e), tags(e).get('oneway') == 'yes') * 100
    moved = 0
    for _ in range(PASSES):
        level = {e: layer(tags(e)) for e in edges}
        y = lambda e, k: (xyz[e.a][1] + k * (xyz[e.b][1] - xyz[e.a][1])) / 100
        target = {}
        # Two decks side by side may share a level; a deck joins the ground pack only where it really lies on the
        # street, or the ground pack holds two pavements at different heights and the wheels jump between them.
        lying = overlaps(edges, level.__getitem__, xyz, reach)
        for pair in lying | overlaps(edges, level.__getitem__, xyz, reach, touching=True):
            top, t, bottom, o = pair
            a, b = level[top], level[bottom]
            if abs(y(top, t) - y(bottom, o)) >= (SHARE_DY_M if a and b else GROUND_DY_M if pair in lying else BESIDE_DY_M):
                continue
            mover, to = (top, 0) if not b else (bottom, 0) if not a else (top, b) if abs(a) < abs(b) else (bottom, a)
            # A sunk or raised stretch the builder made never drags an OSM bridge or tunnel to the other side of the ground.
            if a * b < 0 and (top.way >= RAMP_ID) != (bottom.way >= RAMP_ID):
                mover, to = (top, b) if top.way >= RAMP_ID else (bottom, a)
            if mover not in target:
                target[mover] = to
        if not target:
            break
        result = []
        for e in edges:
            if e not in target:
                result.append(e)
                continue
            to = target[e]
            wid = (SHARE_ID + abs(e.way)) * 10 + to + 5
            if wid not in ways:
                plain = {k: v for k, v in tags(e).items() if k not in ('bridge', 'tunnel', 'layer')}
                ways[wid] = {**ways.get(e.way, {}), 'id': wid, 'tags': {**plain, **({'layer': str(to)} if to else {})}}
            result.append(Edge(wid, e.a, e.b, e.one_way))
            moved += 1
        edges = result
    return edges, moved
