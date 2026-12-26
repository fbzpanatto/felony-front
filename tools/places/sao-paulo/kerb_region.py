"""Fair kerb lines: the land between the streets, smoothed block by block.

A street is drawn up to the kerb, so the pavement grows where the land shrinks. Rounding a block corner or an island nose
paves a little more, and no kerb ever moves into the lanes."""
import numpy as np
import shapely

ARC = 10
NOSE_M, OUTER_M = .7, 3.3
JOG_R, JOG_M = 25., 1.2
BUMP_R, BUMP_M, CUSP_R = 4.5, .3, 1.2
RETURNS_M, RETURN_REACH_M = (1.2, 2., 3., 4.2, 6., 8., 11.), 8.2
ISLAND_M2, WALL_M2 = 12., 2.4
WEDGE_M, WALL_HALF_M = 9., .2
STUB_HALF_M, STUB_M = .35, 1.5
EXACT_M, FINE_M, ROUGH_M = .01, .004, .02
CRUMB_M2 = .03
HAIR_M, TAIL_M, SHORE_M = .02, .7, .1


def offset(g: np.ndarray, r: float) -> np.ndarray:
    # The vertices of a bend each leave a small arc: unsimplified, the way back takes sixty times longer.
    halfway = shapely.simplify(shapely.buffer(g, r, quad_segs=ARC), ROUGH_M)
    return shapely.simplify(shapely.buffer(halfway, -r, quad_segs=ARC), FINE_M)


opened = lambda g, r: offset(g, -r)
closed = lambda g, r: offset(g, r)


def parts(g: np.ndarray, least: float = CRUMB_M2) -> np.ndarray:
    found = shapely.get_parts(np.atleast_1d(g))
    return found[(shapely.get_type_id(found) == 3) & (shapely.area(found) > least)]


def corners(whole: np.ndarray, part: np.ndarray, fits) -> np.ndarray:
    """What `part` lacks of `whole`, corner by corner: the hair-thin remains along a kerb would join them all into one."""
    cores = parts(shapely.difference(whole, shapely.buffer(part, HAIR_M, quad_segs=2)))
    cores = cores[fits(cores)] if len(cores) else cores
    rest = parts(shapely.difference(whole, part), 0)
    core, piece = shapely.STRtree(rest).query(cores, predicate='intersects') if len(rest) and len(cores) else np.zeros((2, 0), dtype=np.int64)
    return parts(shapely.intersection(rest[piece], shapely.buffer(cores[core], TAIL_M, quad_segs=2)), 0) if len(core) else cores[:0]


def thin(depth: float):
    """Nowhere thicker than `depth`."""
    return lambda pieces: shapely.is_empty(shapely.buffer(pieces, -depth / 2, quad_segs=4))


def extent(g: np.ndarray) -> np.ndarray:
    corners = shapely.get_coordinates(shapely.oriented_envelope(g)).reshape(-1, 5, 2)
    return np.hypot(*(corners[:, 1:3] - corners[:, :2]).transpose(2, 0, 1)).max(axis=1)


def without(land: np.ndarray, pieces: np.ndarray) -> np.ndarray:
    """The land with the pieces paved over; each block only meets its own pieces."""
    return change(land, pieces, shapely.difference)


def change(land: np.ndarray, pieces: np.ndarray, apply) -> np.ndarray:
    pieces = parts(pieces) if len(pieces) else pieces
    if not len(pieces):
        return land
    block, piece = shapely.STRtree(pieces).query(land, predicate='intersects')
    if not len(block):
        return land
    order = np.argsort(block, kind='stable')
    block, piece = block[order], piece[order]
    first = np.flatnonzero(np.diff(block, prepend=-1))
    merged = shapely.multipolygons(pieces[piece], indices=np.repeat(np.arange(len(first)), np.diff([*first, len(block)])))
    land = land.copy()
    land[block[first]] = apply(land[block[first]], shapely.buffer(shapely.make_valid(merged), .003, quad_segs=1))
    return land


def returns(land: np.ndarray) -> np.ndarray:
    """What rounding each corner paves, with the widest radius that keeps the return short."""
    def cut(r: float) -> np.ndarray:
        rest = opened(land, r)
        found = corners(land, rest, lambda pieces: extent(pieces) <= RETURN_REACH_M * (1.2 if r > 4 else 1))
        return found[(necks(found, rest) < 2) & ~pinched(found, rest)]
    widest, *others = map(cut, sorted(RETURNS_M, reverse=True))
    for pieces in others:
        taken = np.unique(shapely.STRtree(widest).query(pieces, predicate='intersects')[0])
        widest = np.concatenate([widest, np.delete(pieces, taken)])
    return widest


def necks(pieces: np.ndarray, rest: np.ndarray) -> np.ndarray:
    """In how many places each piece meets the rest: a corner in one, a strait between two wider parts in two."""
    rest = parts(rest)
    if not len(pieces) or not len(rest):
        return np.zeros(len(pieces))
    piece, part = shapely.STRtree(rest).query(shapely.buffer(pieces, HAIR_M, quad_segs=1), predicate='intersects')
    shores = shapely.buffer(shapely.intersection(shapely.buffer(pieces[piece], SHORE_M, quad_segs=1), rest[part]), SHORE_M, quad_segs=1)
    return np.bincount(piece, shapely.get_num_geometries(shores), len(pieces))


def pinched(pieces: np.ndarray, rest: np.ndarray) -> np.ndarray:
    """Which pieces lie along a straight kerb where the land is a little too narrow for the circle: no corner, and the rest
    comes up to them in a cusp instead of an arc."""
    rest, found = parts(rest), np.zeros(len(pieces), bool)
    if not len(pieces) or not len(rest):
        return found
    tree = shapely.STRtree(rest)
    piece, part = tree.query(pieces, predicate='dwithin', distance=HAIR_M)
    shore = shapely.intersection(shapely.boundary(pieces[piece]), shapely.buffer(rest[part], HAIR_M * 1.5, quad_segs=1))
    for k, line in zip(piece, shore):
        at = shapely.get_coordinates(line)
        if len(at) > 1:
            a, b = np.unravel_index(np.hypot(*(at[:, None] - at).transpose(2, 0, 1)).argmax(), (len(at), len(at)))
            middle = shapely.points((at[a] + at[b]) / 2)
            found[k] |= not len(tree.query(middle, predicate='dwithin', distance=SHORE_M))
    return found


def filled(land: np.ndarray) -> np.ndarray:
    """The land without dents only a hand deep."""
    return change(land, corners(closed(land, BUMP_R), land, thin(BUMP_M)), shapely.union)


def trimmed(land: np.ndarray) -> np.ndarray:
    """The land without bumps only a hand deep and without the last steps of a wall that ends beside a nose."""
    land = without(land, corners(land, opened(land, BUMP_R), thin(BUMP_M)))
    return without(land, corners(land, opened(land, STUB_HALF_M), lambda pieces: extent(pieces) < STUB_M))


def smooth(land: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Blocks with rounded corners and noses, without slits, dents or bumps, and the tips and the corners paved to get there."""
    raw, land = land, opened(land, NOSE_M)
    tips = corners(raw, land, lambda pieces: np.ones(len(pieces), bool))
    land = parts(land)
    land = without(land, corners(land, opened(land, JOG_R), thin(JOG_M)))
    land = change(land, shapely.difference(closed(land, OUTER_M), land), shapely.union)
    land = filled(land)
    rounded = returns(land)
    land = without(land, rounded)
    # Two returns that meet leave a spike of road between them.
    land = change(land, shapely.difference(closed(land, CUSP_R), land), shapely.union)
    land = parts(shapely.simplify(opened(parts(land), NOSE_M), EXACT_M))
    return land[shapely.area(land) > ISLAND_M2], tips, rounded


def walled(land: np.ndarray, tips: np.ndarray, rounded: np.ndarray, walls: np.ndarray) -> np.ndarray:
    """The land with the thin walls between roads at different heights. The island they run into tapers down to them."""
    if not len(walls):
        return land
    walls = shapely.union_all(shapely.buffer(walls, .01, quad_segs=1))
    around = shapely.simplify(shapely.buffer(walls, WEDGE_M, quad_segs=4), .1)
    tips = tips[shapely.dwithin(tips, walls, .05)]
    # Behind the tip next to a wall the corner of the block was rounded off too. Half a corner would leave a jog.
    corners = rounded[shapely.dwithin(rounded, shapely.union_all([walls, *tips]), .05)]
    # A crack between two pieces of road is no island.
    tips = opened(shapely.intersection(tips, around), WALL_HALF_M)
    solid = shapely.union_all([walls, *tips, *corners])
    joined = np.unique(shapely.STRtree(land).query(solid, predicate='dwithin', distance=CUSP_R))
    whole = parts(closed(shapely.union_all([*land[joined], solid]), CUSP_R / 2))
    whole = parts(shapely.simplify(trimmed(filled(whole)), EXACT_M))
    return np.concatenate([np.delete(land, joined), whole[shapely.area(whole) > WALL_M2]])
