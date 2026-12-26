"""Kerb lines along the smoothed land: which level draws each stretch, the street height beside it and the room for a walk."""
import numpy as np
import shapely

from kerb_strips import FLAT_M, KERB_M, Strips

# How far on the road side of a kerb its own street is looked for: beside a wall the street behind it can be closer.
ROADSIDE_M = .6
SAMPLE_M, TIE_M = 5., .005
WALK_M, WALK_MIN_M, WALL_PAD_M, STOREY_M = 1.4, .2, 2.4, 4.5
HEIGHT_TOL_M, WALK_TOL_M = .15, .06
# Round a corner between two steep streets the kerb climbs from one to the other. A drop deeper than this is the end of a wall.
CLIMB, DROP_M = .5, 4.
# Between streets this far apart in height the client finds one or the other, so there the kerb's own height is final.
KEPT, KEPT_M, APART_M = 4, .04, .2
# Asphalt between two roads slopes from the edge of one to the edge of the other.
SHARED_M = 6.


def rings(land: np.ndarray, box: tuple[float, float, float, float]) -> tuple[np.ndarray, np.ndarray]:
    """Every boundary as points in order, the land always on the same side, without the frame around the city."""
    land = shapely.orient_polygons(land, exterior_cw=True)
    found = shapely.get_rings(land)
    xy, ring = shapely.get_coordinates(found, return_index=True)
    x0, z0, x1, z1 = box
    frame = (xy[:, 0] < x0 + 1) | (xy[:, 0] > x1 - 1) | (xy[:, 1] < z0 + 1) | (xy[:, 1] > z1 - 1)
    framed = np.zeros(len(found), bool)
    framed[ring[frame]] = True
    keep = ~framed[ring]
    return xy[keep], ring[keep]


def sampled(xy: np.ndarray, ring: np.ndarray, tile: tuple[float, float]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The same rings, still closed, with a point at least every SAMPLE_M and on every tile seam; tells the ones a straight line can miss."""
    step = np.flatnonzero(ring[1:] == ring[:-1])
    size = np.ones(len(xy), dtype=np.int64)
    size[step] = np.maximum(1, np.ceil(np.hypot(*(xy[step + 1] - xy[step]).T) / SAMPLE_M)).astype(np.int64)
    index = np.repeat(np.arange(len(xy)), size)
    part = np.arange(len(index)) - np.repeat(np.cumsum(size) - size, size)
    along = part / size[index]
    added = part > 0
    for axis, width in enumerate(tile):
        home = np.floor(xy[step, axis] / width + .5), np.floor(xy[step + 1, axis] / width + .5)
        for k in np.flatnonzero(home[0] != home[1]):
            seams = np.arange(min(home[0][k], home[1][k]), max(home[0][k], home[1][k])) * width + width / 2
            t = (seams - xy[step[k], axis]) / (xy[step[k] + 1, axis] - xy[step[k], axis])
            index, along, added = np.append(index, np.full(len(t), step[k])), np.append(along, t), np.append(added, np.zeros(len(t), bool))
    order = np.lexsort((along, index))
    index, along, added = index[order], along[order], added[order]
    following = np.minimum(index + 1, len(xy) - 1)
    return xy[index] + along[:, None] * (xy[following] - xy[index]), ring[index], added


def normals(xy: np.ndarray, ring: np.ndarray) -> np.ndarray:
    """Unit vectors into the land at the points of closed rings."""
    run = np.zeros_like(xy)
    step = np.flatnonzero(ring[1:] == ring[:-1])
    run[step] = xy[step + 1] - xy[step]
    first = np.flatnonzero(np.diff(ring, prepend=-1))
    last = np.append(first[1:], len(ring)) - 1
    run[last] = run[first]
    before = np.empty_like(run)
    before[1:] = run[:-1]
    before[first] = run[last - 1]
    unit = lambda v: v / np.maximum(np.hypot(*v.T), 1e-9)[:, None]
    along = unit(unit(run) + unit(before))
    return np.stack([along[:, 1], -along[:, 0]], 1)


def heights(strips: Strips, pick: np.ndarray, xy: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The street height beside each point and the street sample that gives it."""
    nearest = pick[shapely.STRtree(strips.quads(pick)).nearest(shapely.points(xy))]
    return strips.height(nearest, xy), strips.owner[nearest]


def shared_heights(strips: Strips, pick: np.ndarray, xy: np.ndarray) -> np.ndarray:
    """The street height around each point: the mean of the streets beside it, by far the most that of the nearest."""
    points, quads = shapely.points(xy), strips.quads(pick)
    point, quad = shapely.STRtree(quads).query(points, predicate='dwithin', distance=SHARED_M)
    gap, street = shapely.distance(points[point], quads[quad]), strips.owner[pick[quad]]
    order = np.lexsort((gap, street, point))
    point, quad, gap, street = point[order], quad[order], gap[order], street[order]
    first = (np.diff(point, prepend=-1) != 0) | (np.diff(street, prepend=-1) != 0)
    point, quad, weight = point[first], quad[first], (.1 + gap[first] ** 2) ** -2.
    near, _ = heights(strips, pick, xy)
    total = np.bincount(point, weight, len(xy))
    mean = np.bincount(point, weight * strips.height(pick[quad], xy[point]), len(xy)) / np.maximum(total, 1e-12)
    return np.where(total > 0, mean, near)


def eased(near: np.ndarray, xy: np.ndarray, ring: np.ndarray) -> np.ndarray:
    """The street heights along closed rings with every step from one street to the next spread over the kerb around it."""
    along = np.append(0, np.hypot(*np.diff(xy, axis=0).T))
    first = np.flatnonzero(np.diff(ring, prepend=-1))
    last = np.append(first[1:], len(ring)) - 1
    along[first] = 0
    steep = CLIMB * np.cumsum(along)
    part = np.cumsum((np.diff(ring, prepend=-1) > 0) | (np.abs(np.diff(near, prepend=near[:1])) > DROP_M)) * 1e6

    def under(values: np.ndarray) -> np.ndarray:
        """The highest line below these heights that nowhere climbs faster."""
        for _ in range(2):
            values = np.minimum.accumulate(values - steep - part) + steep + part
            values = np.minimum.accumulate((values + steep + part)[::-1])[::-1] - steep - part
            closing = np.abs(values[first] - values[last]) < DROP_M
            values[first[closing]] = values[last[closing]] = np.minimum(values[first], values[last])[closing]
        return values
    return (under(near) - under(-near)) / 2


def climbing(near: np.ndarray, height: np.ndarray, ring: np.ndarray) -> np.ndarray:
    """The points whose eased height is final: the whole of each climb between two streets that do not blend."""
    off = np.abs(height - near)
    moved = off > KEPT_M
    climb = np.cumsum((np.diff(ring, prepend=-1) != 0) | np.diff(moved, prepend=False))
    most = np.zeros(climb[-1] + 1 if len(climb) else 0)
    np.maximum.at(most, climb, off)
    return moved & (most[climb] > APART_M)


def walk_room(land: np.ndarray, xy: np.ndarray, out: np.ndarray) -> np.ndarray:
    """How wide a walk fits: up to the middle of the land, so that two walks never cross or fold."""
    points, ring = shapely.get_coordinates(shapely.get_rings(land), return_index=True)
    step = np.flatnonzero(ring[1:] == ring[:-1])
    tree = shapely.STRtree(shapely.linestrings(np.stack([points[step], points[step + 1]], 1)))
    room = np.full(len(xy), WALK_M)
    low, high = np.full(len(xy), .1), np.full(len(xy), WALK_M)
    tight = np.arange(len(xy))
    for turn in range(7):
        width = high[tight] if turn == 0 else (low[tight] + high[tight]) / 2
        centre = shapely.points(xy[tight] + out[tight] * width[:, None])
        found = np.full(len(tight), np.inf)
        index, gap = tree.query_nearest(centre, max_distance=WALK_M * 1.1, return_distance=True, all_matches=False)
        found[index[0]] = gap
        fits = found >= width - .02
        low[tight[fits]] = width[fits]
        high[tight[~fits]] = width[~fits]
        room[tight] = low[tight]
        if turn == 0:
            tight = tight[~fits]
        if not len(tight):
            break
    return np.maximum(room, WALK_MIN_M)


def beside_walls(strips: Strips, level: int, xy: np.ndarray, near: np.ndarray) -> np.ndarray:
    """The walk that fits next to a road of another level a wall away in height."""
    room = np.full(len(xy), WALK_M)
    others = np.flatnonzero(strips.level[strips.owner] != level)
    if not len(others):
        return room
    quads = strips.quads(others)
    point, quad = shapely.STRtree(quads).query(shapely.points(xy), predicate='dwithin', distance=WALK_M + WALL_PAD_M)
    rise = np.abs(strips.at[strips.quad[others[quad]], 1] - near[point])
    walled = (rise > FLAT_M) & (rise < STOREY_M)
    point, quad = point[walled], quad[walled]
    gap = shapely.distance(shapely.points(xy[point]), quads[quad])
    sunk = strips.level[strips.owner[others[quad]]] < min(level, 0)
    np.minimum.at(room, point, np.where(sunk, gap - WALL_PAD_M, (gap - KERB_M) / 2))
    return np.maximum(room, WALK_MIN_M)


def needed(added: np.ndarray, ring: np.ndarray, *profiles: tuple[np.ndarray, float]) -> np.ndarray:
    """Which points a line needs: its own, and the added ones where a profile bends between them."""
    fixed = ~added
    left = np.maximum.accumulate(np.where(fixed, np.arange(len(added)), 0))
    right = np.minimum.accumulate(np.where(fixed, np.arange(len(added)), len(added) - 1)[::-1])[::-1]
    t = (np.arange(len(added)) - left) / np.maximum(right - left, 1)
    bent = np.zeros(len(added), bool)
    for values, tolerance in profiles:
        bent |= np.abs(values[left] + t * (values[right] - values[left]) - values) > tolerance
    busy = np.zeros(len(added), bool)
    busy[left[bent]] = True
    return fixed | busy[left]


def runs(ring: np.ndarray, owned: np.ndarray) -> list[tuple[np.ndarray, int, int]]:
    """Stretches of consecutive owned segments: point indices, with the points before and after each stretch."""
    first = np.flatnonzero(np.diff(ring, prepend=-1))
    found = []
    for start, stop in zip(first, np.append(first[1:], len(ring))):
        own = owned[start:stop - 1]
        size = len(own)
        if own.all():
            found.append((np.arange(start, stop), stop - 2, start + 1))
        elif own.any():
            turn = int(np.flatnonzero(~own)[0]) + 1
            turned = np.append(np.roll(own, -turn), False)
            edge = np.flatnonzero(np.diff(turned.astype(np.int8), prepend=0))
            for a, b in zip(edge[::2], edge[1::2]):
                at = lambda k: start + (k + turn) % size
                found.append((at(np.arange(a, b + 1)), at(a - 1), at(b + 1)))
    return found
