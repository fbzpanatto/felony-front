import math
from collections import defaultdict

from level_spacing import half_width
from network import Edge

# A street leaves the one it meets at an angle; a ramp that runs out beside it has its own walls and slope.
CROSS, STEP_M, RAMP, STEEP, RAMP_MIN_M, ROOM_M, CREST_M = .8, .15, .05, .08, 15., 8., 25.


def level_mouths(edges: list[Edge], ways: dict, xyz: dict) -> int:
    """Keep a side street level with the wider street it meets until it is clear of that street's pavement.

    One surface is drawn there, so a slope that starts at the shared node folds the asphalt and its kerb returns.
    The street takes up its own profile again past the kerb. Returns the mouths changed."""
    at = defaultdict(list)
    for e in edges:
        at[e.a].append(e)
        at[e.b].append(e)
    half = {e: half_width(ways[e.way]['tags'] if e.way in ways else {}, e.one_way) for e in edges}
    flat = lambda n: (xyz[n][0] / 100, xyz[n][2] / 100)
    changed = 0
    for hub, arms in at.items():
        if len(arms) < 3:
            continue
        out = {e: run(hub, e, at, flat) for e in arms}
        x, z = flat(hub)
        aim = {e: heading(flat(hub), flat(out[e][0][0])) for e in arms}
        for side in arms:
            wide = [e for e in arms if half[e] > half[side] + .1 and abs(aim[e][0] * aim[side][0] + aim[e][1] * aim[side][1]) < CROSS]
            if not wide:
                continue
            reach = max(half[e] for e in wide)
            inside, past = [], []
            for n, d in out[side]:
                u, w = flat(n)
                # The wider street's own arm on this side of the node carries the height.
                arm = max(wide, key=lambda e: (u - x) * aim[e][0] + (w - z) * aim[e][1])
                along = max(0., (u - x) * aim[arm][0] + (w - z) * aim[arm][1])
                if not past and math.hypot(u - x, w - z) ** 2 - along ** 2 < reach ** 2:
                    inside.append((n, d, height(hub, out[arm], along, xyz)))
                else:
                    past.append((n, d))
            if not inside or not past:
                continue
            (edge, start, level), far = inside[-1], past[-1][0]
            off = level - xyz[edge][1]
            room = past[-1][1] - start - max((half[e] for e in at[far] if len(at[far]) > 2), default=0.)
            length = min(room, max(RAMP_MIN_M, 1.5 * abs(off) / 100 / RAMP))
            if room < ROOM_M or 1.5 * abs(off) / 100 / length > STEEP or max(abs(y - xyz[n][1]) for n, _, y in inside) < STEP_M * 100:
                continue
            # Past the kerb the street takes up its own grade over CREST_M, not all at one node.
            crest = min(CREST_M, room)
            bend = (xyz[past[0][0]][1] - xyz[edge][1]) / (past[0][1] - start) - (level - xyz[hub][1]) / start
            for n, _, y in inside:
                xyz[n] = (xyz[n][0], round(y), xyz[n][2])
            for n, d in past[:-1]:
                t, s = min(1., (d - start) / length), min(1., (d - start) / crest)
                y = xyz[n][1] + off * (1 - t * t * (3 - 2 * t)) - bend * crest * s * (1 - s) ** 2
                xyz[n] = (xyz[n][0], round(y), xyz[n][2])
            changed += 1
    return changed


def heading(a: tuple[float, float], b: tuple[float, float]) -> tuple[float, float]:
    length = math.dist(a, b) or 1.
    return (b[0] - a[0]) / length, (b[1] - a[1]) / length


def run(hub: int, first: Edge, at: dict, flat) -> list[tuple[int, float]]:
    """The samples of an arm from its junction to the next one, with their distance along it."""
    found, node, edge, far = [], hub, first, 0.
    while True:
        after = edge.b if node == edge.a else edge.a
        far += math.dist(flat(node), flat(after))
        node = after
        found.append((node, far))
        if len(at[node]) != 2 or node == hub:
            return found
        edge = at[node][0] if at[node][1] == edge else at[node][1]


def height(hub: int, arm: list[tuple[int, float]], along: float, xyz: dict) -> float:
    before, y = 0., xyz[hub][1]
    for n, d in arm:
        if d >= along:
            return y + (xyz[n][1] - y) * (along - before) / max(d - before, 1e-9)
        before, y = d, xyz[n][1]
    return y
