"""The road strips of every level as the client lays them out, and which of another level's a level shares its pavement with.

Kinds: 0 a street with a gutter, 1 a roundabout, 2 a bridge."""
import json
import subprocess
from collections import defaultdict
from dataclasses import dataclass
from functools import cached_property
from heapq import heapify, heappop, heappush
from pathlib import Path

import numpy as np
import shapely

from kerb_flares import flares
from portal import PORTALS

KERB_M = .7
FAR_M = 60.
# Two roads side by side make one surface up to this height between them.
FLAT_M, BESIDE_M = .35, 3.
# From here on one passes over the other, STEEP more for each metre between them.
ROOF_M, STEEP, SEEN_M = 4.2, .3, 12.
# A road that runs on from this level may start beside a much lower one: there only a lap parts them.
LAP_M, LEAD_M = .3, 12.
# Closer than two kerbs and an island nose, roads at different heights get a thin wall between them.
CLEAR_M, WALL_M, WALL_STEP_M = 2.8, .4, .5
# The wall goes on beside the first metres of the island.
WALL_GAP_M = 3.4
# A wall this near the lower street has no room for its kerb.
BLEND_M = .3
BESIDE_COS = .77


@dataclass(frozen=True)
class Strips:
    level: np.ndarray
    ends: np.ndarray
    count: np.ndarray
    kind: np.ndarray
    at: np.ndarray
    # How much farther out than the edge of the asphalt the kerb runs, on the left and on the right.
    flare: np.ndarray

    @staticmethod
    def export(out: Path) -> 'Strips':
        subprocess.run(['node', Path(__file__).with_name('kerb-strips.cjs'), out], check=True)
        at = np.fromfile(out.with_suffix('.bin')).reshape(-1, 6)
        np.save(out.with_suffix('.npy'), np.zeros((len(at), 2)))
        np.save(out.with_suffix('.npy'), flares(Strips.load(out)))
        return Strips.load(out)

    @staticmethod
    def load(out: Path) -> 'Strips':
        spans = np.array(json.loads(out.with_suffix('.json').read_text()), dtype=np.int64)
        at = np.fromfile(out.with_suffix('.bin')).reshape(-1, 6)
        return Strips(spans[:, 0], spans[:, 1:3], spans[:, 3], spans[:, 4], at, np.load(out.with_suffix('.npy')))

    def within(self, x0: float, x1: float) -> 'Strips':
        """The street samples that reach into this stretch of x."""
        ends = self.at[np.stack([self.first, self.last]), 0]
        keep = (ends.max(axis=0) > x0) & (ends.min(axis=0) < x1)
        some = np.repeat(keep, self.count)
        return Strips(self.level[keep], self.ends[keep], self.count[keep], self.kind[keep], self.at[some], self.flare[some])

    @cached_property
    def first(self) -> np.ndarray:
        return np.cumsum(self.count) - self.count

    @cached_property
    def last(self) -> np.ndarray:
        return self.first + self.count - 1

    @cached_property
    def run(self) -> np.ndarray:
        """Metres from the start of its street sample to each section."""
        total = np.cumsum(np.hypot(*np.diff(self.at[:, [0, 2]], axis=0, prepend=0).T))
        return total - np.repeat(total[self.first], self.count)

    @cached_property
    def quad(self) -> np.ndarray:
        """The first section of every piece between two sections."""
        keep = np.ones(len(self.at), bool)
        keep[self.last] = False
        return np.flatnonzero(keep)

    @cached_property
    def owner(self) -> np.ndarray:
        return np.repeat(np.arange(len(self.count)), self.count)[self.quad]

    @cached_property
    def shapes(self) -> np.ndarray:
        """The asphalt of every piece."""
        return self.quads(np.arange(len(self.quad)))

    @cached_property
    def tree(self) -> shapely.STRtree:
        return shapely.STRtree(self.shapes)

    @cached_property
    def box(self) -> tuple[float, float, float, float]:
        x, z = self.at[:, 0], self.at[:, 2]
        return x.min(), z.min(), x.max(), z.max()

    def stops(self, pick: np.ndarray) -> np.ndarray:
        """A gutter's width past the end of every dead end, so that its kerb crosses beyond the asphalt."""
        node, arms = np.unique(self.ends, return_counts=True)
        alone = np.setdiff1d(node[arms == 1], list(PORTALS))
        found = []
        for k, end in zip(*np.nonzero(np.isin(self.ends[pick], alone))):
            x, _, z, tx, tz, r = self.at[(self.last if end else self.first)[pick[k]]]
            reach = KERB_M if end else -KERB_M
            found.append(shapely.linestrings([[x, z], [x + tx * reach, z + tz * reach]]).buffer(r + KERB_M, cap_style='flat'))
        return np.array(found, dtype=object)

    def edges(self, sections: np.ndarray, grow: float | np.ndarray = 0.) -> tuple[np.ndarray, np.ndarray]:
        x, _, z, tx, tz, r = self.at[sections].T
        # The kerb opens out where the street does. The asphalt itself does not.
        left, right = r + grow + self.flare[sections].T * (np.asarray(grow) != 0)
        return np.stack([x + tz * left, z - tx * left], -1), np.stack([x - tz * right, z + tx * right], -1)

    def quads(self, pick: np.ndarray, grow: float | np.ndarray = 0.) -> np.ndarray:
        (l0, r0), (l1, r1) = self.edges(self.quad[pick], grow), self.edges(self.quad[pick] + 1, grow)
        return drawn(shapely.polygons(np.stack([l0, l1, r1, r0, l0], 1)))

    def roads(self, pick: np.ndarray, grow: float = 0.) -> np.ndarray:
        """One polygon per street sample: far cheaper to unite than its quads."""
        size = self.count[pick]
        index = np.repeat(self.first[pick], size) + ranges(size)
        left, right = self.edges(index, grow)
        ring = np.repeat(np.arange(len(pick)), size)
        order = np.lexsort((np.concatenate([ranges(size), 2 * size.repeat(size) - ranges(size)]), np.concatenate([ring, ring])))
        polygons = shapely.polygons(shapely.linearrings(np.concatenate([left, right])[order], indices=np.concatenate([ring, ring])[order]))
        folded = np.flatnonzero(~shapely.is_valid(polygons))
        for k in folded:
            own = np.flatnonzero(self.owner == pick[k])
            polygons[k] = shapely.union_all(self.quads(own, grow))
        return shapely.simplify(polygons, .003)

    @cached_property
    def discs(self) -> dict[tuple[int, int], tuple[float, float, float, float]]:
        """The asphalt the client puts around each junction: node and level to x, y, z and radius."""
        arms = defaultdict(list)
        for k in range(len(self.count)):
            for node, section in zip(self.ends[k], (self.first[k], self.last[k])):
                arms[self.level[k], node].append(section)
        found = {}
        for key, sections in arms.items():
            if len(sections) > 2:
                found[key] = (*self.at[sections[0], :3], np.sort(self.at[sections, 5])[-2])
        return found

    def around(self, quads: np.ndarray, grow: float = 0.) -> tuple[np.ndarray, np.ndarray]:
        """The junction discs these pieces run up to, and their levels."""
        owner, section = self.owner[quads], self.quad[quads]
        ends = [(owner[at == section], side) for side, at in enumerate((self.first[owner], self.last[owner] - 1))]
        keys = sorted({(int(self.level[k]), int(self.ends[k, side])) for own, side in ends for k in own} & self.discs.keys())
        x, _, z, r = np.array([self.discs[key] for key in keys]).reshape(-1, 4).T
        return shapely.buffer(shapely.points(x, z), r + grow, quad_segs=12), np.array([level for level, _ in keys], dtype=np.int64)

    def between(self, a: np.ndarray, b: np.ndarray, shapes: tuple[np.ndarray, np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
        """The gap between two pieces and how much higher the first one is where they are closest."""
        gap = shapely.distance(*shapes)
        at = shapely.get_coordinates(shapely.shortest_line(*shapes)).reshape(-1, 2, 2)
        lap = np.flatnonzero(gap == 0)
        middle = shapely.centroid(shapely.intersection(shapes[0][lap], shapes[1][lap]))
        # Two that barely touch can have no common ground: they keep the point where they meet.
        some = ~shapely.is_empty(middle)
        at[lap[some]] = shapely.get_coordinates(middle[some])[:, None]
        return gap, self.height(a, at[:, 0]) - self.height(b, at[:, 1])

    def shared(self, level: int) -> np.ndarray:
        """Pieces of other levels that lie in one surface with this one, or lead on from it: their kerbs are laid out together."""
        home = self.level[self.owner]
        own, others = np.flatnonzero(home == level), np.flatnonzero(home != level)
        mine, theirs = self.quads(own), self.quads(others)
        piece, near = shapely.STRtree(mine).query(theirs, predicate='dwithin', distance=SEEN_M)
        gap, rise = self.between(others[piece], own[near], (theirs[piece], mine[near]))
        apart, flat = np.zeros(len(others), bool), np.zeros(len(others), bool)
        flat[piece[(np.abs(rise) < FLAT_M) & (gap < BESIDE_M)]] = True
        lead = self.driven(self.ends[self.level == level], level)[others]
        over = np.abs(rise) >= ROOF_M + STEEP * np.maximum(gap - CLEAR_M, 0)
        apart[piece[over & ((gap < LAP_M) | (lead[piece] >= LEAD_M))]] = True
        beyond = self.driven(self.ends[np.unique(self.owner[others[flat]])], level)[others]
        return others[(flat | np.isfinite(lead) | np.isfinite(beyond)) & ~apart]

    def rims(self, pieces: np.ndarray) -> np.ndarray:
        """The ground of a thin wall beyond the gutter on the left and on the right of each piece."""
        quad = self.quad[pieces]
        (a, b), (c, d) = ([self.edges(quad + k, grow) for k in (0, 1)] for grow in (KERB_M, KERB_M + WALL_M))
        return np.stack([shapely.make_valid(shapely.polygons(np.stack([a[k], b[k], d[k], c[k], a[k]], 1))) for k in (0, 1)])

    def walls(self, pieces: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Thin ground along the edge of each road that stands above another beside it, and its height there.

        Every level finds the same walls, whichever of the two roads is among its own pieces."""
        shapes, tree = self.shapes, self.tree
        mine = np.zeros(len(shapes), bool)
        mine[pieces] = True
        some = np.flatnonzero(mine)
        near = shapely.box(*(shapely.bounds(shapes[some]) + np.array([-1, -1, 1, 1]) * WALL_GAP_M).T)
        index, other = tree.query(near)
        a, b = np.concatenate([[some[index], other], [other, some[index]]], axis=1)
        low, high = np.sort(self.at[np.stack([self.quad, self.quad + 1]), 1], axis=0)
        a, b = np.divmod(np.unique((a * len(shapes) + b)[high[a] - low[b] >= WALL_STEP_M]), len(shapes))
        gap, rise = self.between(a, b, (shapes[a], shapes[b]))
        # A road of this level over another of the same one has no kerb but this wall, however high it is.
        above = (gap < WALL_GAP_M) & (rise >= WALL_STEP_M) & ((rise < ROOF_M) | mine[a] & mine[b])
        # Where streets of one level meet at a corner their heights meet too. Only side by side do they need a wall.
        along = np.abs((self.at[self.quad[a], 3:5] * self.at[self.quad[b], 3:5]).sum(1))
        above &= (along > BESIDE_COS) | (self.level[self.owner[a]] != self.level[self.owner[b]])
        a, b = a[above], b[above]
        upper, place = np.unique(a, return_inverse=True)
        rims = self.rims(upper)
        away = shapely.distance(rims[:, place], shapes[b])
        # Both edges over the same road: the upper one crosses it, and no wall stands across lanes.
        beside = away.max(axis=0) > .01
        place, side = np.divmod(np.unique((place * 2 + away.argmin(axis=0))[beside]), 2)
        found, piece = rims[side, place], upper[place]
        # Where a third road runs level with the upper one their pavement goes on without a wall. A higher one hides it, but
        # not the deck of another level far above.
        # The client blends the streets of one level into one surface wherever no kerb fits between them.
        n, other = tree.query(found, predicate='dwithin', distance=CLEAR_M - KERB_M)
        middle = shapely.get_coordinates(shapely.centroid(found))[n]
        rise = self.height(piece[n], middle) - self.height(other, middle)
        blended = (rise >= WALL_STEP_M) & (self.level[self.owner[piece[n]]] == self.level[self.owner[other]])
        hidden = (rise <= -WALL_STEP_M) & ((rise > -ROOF_M) | mine[other])
        grow = np.select([hidden | (np.abs(rise) < WALL_STEP_M), blended], [CLEAR_M - KERB_M, BLEND_M], np.nan)
        taken = (piece[n] != other) & np.isfinite(grow)
        n, cover = n[taken], self.quads(other[taken], grow[taken])
        for k in np.unique(n):
            found[k] = shapely.difference(found[k], shapely.union_all(cover[n == k]))
        solid = shapely.area(found) > .01
        found = found[solid]
        return found, self.height(piece[solid], shapely.get_coordinates(shapely.centroid(found)).reshape(-1, 2))

    def height(self, quads: np.ndarray, xy: np.ndarray) -> np.ndarray:
        """The street height of each of these pieces beside its point."""
        a, b = self.at[self.quad[quads]], self.at[self.quad[quads] + 1]
        start = ((xy - a[:, [0, 2]]) * a[:, [3, 4]]).sum(1)
        end = ((xy - b[:, [0, 2]]) * b[:, [3, 4]]).sum(1)
        t = np.clip(start / np.where(np.abs(start - end) < 1e-6, 1., start - end), 0, 1)
        return a[:, 1] + (b[:, 1] - a[:, 1]) * t

    def driven(self, starts: np.ndarray, level: int) -> np.ndarray:
        """How far each piece of the other levels is by road from the nearest of these nodes, up to FAR_M."""
        arms = defaultdict(list)
        for k in np.flatnonzero(self.level != level):
            for n in self.ends[k].tolist():
                arms[n].append(int(k))
        best = {n: 0. for n in set(starts.ravel().tolist()) & arms.keys()}
        queue = [(0., n) for n in best]
        heapify(queue)
        while queue:
            run, n = heappop(queue)
            if run > best[n]:
                continue
            for k in arms[n]:
                far, m = run + self.run[self.last[k]], int(self.ends[k].sum() - n)
                if far < min(FAR_M, best.get(m, FAR_M)):
                    best[m] = far
                    heappush(queue, (far, m))
        a, b = np.array([best.get(n, np.inf) for n in self.ends.ravel().tolist()]).reshape(-1, 2)[self.owner].T
        middle = (self.run[self.quad] + self.run[self.quad + 1]) / 2
        found = np.minimum(a + middle, b + self.run[self.last[self.owner]] - middle)
        return np.where((self.level[self.owner] == level) | (found > FAR_M), np.inf, found)

    def portals(self, reach: float = 40.) -> list[tuple[np.ndarray, np.ndarray]]:
        """Centre line ends (x, y, z, tx, tz, r) of a road that leaves the pack: its kerbs run on into the next place."""
        found = []
        for k, end in zip(*np.nonzero(np.isin(self.ends, list(PORTALS)))):
            here = self.at[self.last[k] if end else self.first[k]].copy()
            far = here.copy()
            far[[0, 2]] += here[[3, 4]] * (reach if end else -reach)
            found.append((here, far))
        return found


def ranges(size: np.ndarray) -> np.ndarray:
    return np.arange(size.sum()) - np.repeat(np.cumsum(size) - size, size)


def drawn(polygons: np.ndarray) -> np.ndarray:
    """A tight bend folds the inner corner of a piece over itself: only the wedge on the outside faces up."""
    folded = np.flatnonzero(~shapely.is_valid(polygons))
    whole, index = shapely.get_parts(shapely.make_valid(polygons[folded]), return_index=True)
    order = np.lexsort((shapely.area(whole), index))
    last = np.flatnonzero(np.diff(index[order], append=-1))
    polygons[folded[index[order][last]]] = whole[order][last]
    return polygons
