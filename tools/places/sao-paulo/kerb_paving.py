"""The asphalt no street strip covers: corner returns, island noses, slits between carriageways and wide junctions."""
import numpy as np
import shapely

from kerb_region import parts
from kerb_strips import KERB_M

LAP_M, SLIVER_M, CRUMB_M2, EXACT_M, CELL_M, STRIDE_M, SPECK_M2 = .08, .02, .04, .05, .5, 5., .001


def gaps(land: np.ndarray, asphalt: np.ndarray, cells: np.ndarray) -> list[np.ndarray]:
    """Per cell, the road surface inside the gutters that the strips leave open, lapped a little over its neighbours."""
    ground, strips = shapely.STRtree(land), shapely.STRtree(asphalt)

    def one(cell: shapely.Geometry) -> np.ndarray:
        around = shapely.box(*(np.array(shapely.bounds(cell)) + [-3, -3, 3, 3]))
        near = asphalt[strips.query(around, predicate='intersects')]
        if not len(near):
            return np.array([], dtype=object)
        shapely.prepare(around)
        blocks = shapely.intersection(land[ground.query(around, predicate='intersects')], around)
        inside = shapely.difference(cell, shapely.union_all(near))
        for block in np.array_split(blocks, max(1, len(blocks) // 8)):
            inside = shapely.difference(inside, shapely.union_all(shapely.buffer(block, KERB_M + .05, quad_segs=6)))
        bare = shapely.buffer(shapely.buffer(inside, -SLIVER_M, quad_segs=1, join_style='mitre'), SLIVER_M + LAP_M, quad_segs=1, join_style='mitre')
        return parts(shapely.simplify(bare, EXACT_M), CRUMB_M2)

    return [one(cell) for cell in cells]


def split(openings: np.ndarray, mine) -> tuple[np.ndarray, np.ndarray]:
    """The part of each opening that lies nearest to this level's own streets, and the opening it comes from.

    Two levels judge the same cells of one lattice, so their parts meet without a gap."""
    index, cells = lattice(openings, CELL_M)
    own = mine(shapely.get_coordinates(shapely.centroid(cells)))
    total, kept = np.bincount(index, minlength=len(openings)), np.bincount(index[own], minlength=len(openings))
    whole, shared = np.flatnonzero(kept == total), np.flatnonzero((kept > 0) & (kept < total))
    cut = [shapely.intersection(openings[k], shapely.buffer(shapely.union_all(cells[own & (index == k)]), LAP_M / 2, join_style='mitre')) for k in shared]
    pieces, source = shapely.get_parts(np.array([*openings[whole], *cut], dtype=object), return_index=True)
    fit = (shapely.get_type_id(pieces) == 3) & (shapely.area(pieces) > CRUMB_M2)
    return pieces[fit], np.concatenate([whole, shared])[source[fit]]


def lattice(openings: np.ndarray, size: float) -> tuple[np.ndarray, np.ndarray]:
    """The cells of one lattice that each opening touches: the opening and the cell."""
    x0, z0, x1, z1 = np.floor(shapely.bounds(openings) / size).astype(np.int64).reshape(-1, 4).T
    wide, deep = x1 - x0 + 1, z1 - z0 + 1
    index = np.repeat(np.arange(len(openings)), wide * deep)
    step = np.arange(len(index)) - np.repeat(np.cumsum(wide * deep) - wide * deep, wide * deep)
    x, z = (x0[index] + step % wide[index]) * size, (z0[index] + step // wide[index]) * size
    cells = shapely.box(x, z, x + size, z + size)
    shapely.prepare(openings)
    inside = np.flatnonzero(shapely.intersects(openings[index], cells))
    return index[inside], cells[inside]


def diced(openings: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The openings cut at a lattice, and the one each piece comes from.

    The game's triangles run from corner to corner: along a straight side a long one would cut through a rise in the street."""
    index, cells = lattice(openings, STRIDE_M)
    pieces, source = shapely.get_parts(shapely.intersection(openings[index], cells), return_index=True)
    fit = (shapely.get_type_id(pieces) == 3) & (shapely.area(pieces) > SPECK_M2)
    return pieces[fit], index[source[fit]]
