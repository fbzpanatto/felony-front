from grade_separation import overlaps
from level_spacing import half_width
from network import Edge
from osm_tags import layer
import numpy as np

from ramp_levels import OFF_GRADE_M, RAMP_ID

SHARE_DY_M, GROUND_DY_M, BESIDE_DY_M, SHARE_ID, PASSES = 1.5, .8, .5, 2 * 10 ** 12, 3


def share_levels(edges: list[Edge], ways: dict, xyz: dict, ground) -> tuple[list[Edge], int]:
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
        at = lambda e, k, c: (xyz[e.a][c] + k * (xyz[e.b][c] - xyz[e.a][c])) / 100
        y = lambda e, k: at(e, k, 1)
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
            # Between a bridge and a tunnel the shared level takes the side of the ground the pair lies on: a sunk
            # pair on the bridge level gets a deck and a lowered ground 10 m down (Abraão Ribeiro under Pacaembu).
            off = (y(top, t) + y(bottom, o)) / 2 - float(ground(None, *(np.array([at(top, t, k)]) for k in (0, 2)))[0])
            if a * b < 0 and abs(off) > OFF_GRADE_M:
                mover, to = (top, b) if (b > 0) == (off > 0) else (bottom, a)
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
            base = abs(e.way)
            # A second move restarts from the first id; nesting ids overflows the 2^53 a JSON reader keeps exact.
            while base >= SHARE_ID * 10:
                base = base // 10 - SHARE_ID
            wid = (SHARE_ID + base) * 10 + to + 5
            if wid not in ways:
                plain = {k: v for k, v in tags(e).items() if k not in ('bridge', 'tunnel', 'layer')}
                ways[wid] = {**ways.get(e.way, {}), 'id': wid, 'tags': {**plain, **({'layer': str(to)} if to else {})}}
            result.append(Edge(wid, e.a, e.b, e.one_way))
            moved += 1
        edges = result
    return edges, moved


def match_sides(edges: list[Edge], ways: dict, xyz: dict, ground) -> tuple[list[Edge], int]:
    """Move a structure lying wholly on the wrong side of the ground to a level on that side.

    The clearance solve can lift an OSM tunnel over the street it crosses or leave a bridge in a trench under a sunk
    street. On its own level the client lowers the ground to a bridge deck and lines a tunnel with walls and a roof,
    so a tunnel 11 m up floats as loose slabs and a bridge 10 m down sits in a pit. Returns the edges and the number moved."""
    tags = lambda e: ways[e.way]['tags'] if e.way in ways else {}
    nodes = sorted({n for e in edges if layer(tags(e)) for n in (e.a, e.b)})
    if not nodes:
        return edges, 0
    x, y, z = (np.array([xyz[n][k] for n in nodes]) / 100 for k in range(3))
    off = dict(zip(nodes, y - ground(None, x, z)))
    result, moved = [], 0
    for e in edges:
        lv = layer(tags(e))
        ends = (off.get(e.a, 0), off.get(e.b, 0))
        if not lv or not all((v > 0) != (lv > 0) and abs(v) > OFF_GRADE_M for v in ends):
            result.append(e)
            continue
        to = 1 if ends[0] > 0 else -1
        base = abs(e.way)
        while base >= SHARE_ID * 10:
            base = base // 10 - SHARE_ID
        wid = (SHARE_ID + base) * 10 + to + 5
        if wid not in ways:
            plain = {k: v for k, v in tags(e).items() if k not in ('bridge', 'tunnel', 'layer')}
            ways[wid] = {**ways.get(e.way, {}), 'id': wid, 'tags': {**plain, 'layer': str(to)}}
        result.append(Edge(wid, e.a, e.b, e.one_way))
        moved += 1
    return result, moved
