"""venv/bin/python kerb_outline.py : lays the kerbs of the São Paulo pack around the union of its streets, level by level.

Run it after build.py. It needs shapely 2.1 (see the LiDAR notes in lugar-real for the venv) and node, for the strips the client draws."""
import gzip
import json
import sys
import tempfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path

import numpy as np
import shapely

PLACES = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(PLACES / 'campos-town'), str(PLACES)]

import kerb_lines as lines  # noqa: E402
from kerb_ends import Line, joined  # noqa: E402
from kerb_paving import diced, gaps, split  # noqa: E402
from kerb_region import smooth, walled  # noqa: E402
from kerb_strips import KERB_M, Strips  # noqa: E402
from portal import CUT_X  # noqa: E402
from shared.road import dump  # noqa: E402

PACK = PLACES.parents[1] / 'public/assets/places/sao-paulo/v1'
W, D = 480, 360
# Nothing the smoothing does reaches this far, so each column of tiles is laid out on its own.
MARGIN_M, WORKERS = 150, 4
GUTTER_M = KERB_M + .3


@dataclass(frozen=True)
class Opening:
    xy: np.ndarray
    near: np.ndarray
    kept: np.ndarray


class Level:
    """The kerbs and the open paving of one level."""

    def __init__(self, strips: Strips, level: int):
        self.strips, self.level = strips, level
        own = np.flatnonzero(strips.level == level)
        self.shared = strips.shared(level)
        quad_level = strips.level[strips.owner]
        self.own = np.flatnonzero(quad_level == level)
        foreign = [strips.quads(self.shared, KERB_M), strips.around(self.shared, KERB_M)[0]]
        ends = [shapely.linestrings([a[[0, 2]], b[[0, 2]]]).buffer(a[5] + KERB_M, cap_style='flat') for a, b in strips.portals()] if level == 0 else []
        road = shapely.simplify(shapely.union_all(np.concatenate([strips.roads(own, KERB_M), strips.stops(own), strips.around(self.own, KERB_M)[0], *foreign, ends])), .01)
        x0, z0, x1, z1 = strips.box
        self.box = x0 - MARGIN_M, z0 - MARGIN_M, x1 + MARGIN_M, z1 + MARGIN_M
        self.walls, self.rims = strips.walls(np.concatenate([self.own, self.shared]))
        raw = shapely.get_parts(shapely.difference(shapely.box(*self.box), road))
        self.land = walled(*smooth(raw), self.walls)
        (discs, _), (others, homes) = (strips.around(pick) for pick in (self.own, self.shared))
        self.trees = [shapely.STRtree(np.concatenate([strips.quads(pick), g])) for pick, g in ((self.own, discs), (self.shared, others))]
        self.rank = np.array([abs(l) * 2 + (l < 0) for l in np.concatenate([quad_level[self.shared], homes])])

    def mine(self, xy: np.ndarray) -> np.ndarray:
        """Whether this level draws the kerb at each point, rather than another level the road runs on into."""
        inside = xy[:, 0] <= CUT_X
        if not len(self.shared):
            return inside
        points = shapely.points(xy)
        far = np.full(len(xy), np.inf)
        index, gap = self.trees[1].query_nearest(points, max_distance=30, return_distance=True, all_matches=False)
        far[index[0]] = gap
        rank = np.full(len(xy), 99)
        rank[index[0]] = self.rank[index[1]]
        some = np.flatnonzero(np.isfinite(far))
        own = np.zeros(len(xy))
        index, gap = self.trees[0].query_nearest(points[some], return_distance=True, all_matches=False)
        own[some[index[0]]] = gap
        tied = np.abs(own - far) <= lines.TIE_M
        return inside & np.where(tied, abs(self.level) * 2 + (self.level < 0) < rank, own < far)

    def rim(self, xy: np.ndarray, near: np.ndarray) -> np.ndarray:
        """Whether each kerb point stands on a wall above another road: it gets a parapet like a bridge."""
        found = np.zeros(len(xy), bool)
        if len(self.walls):
            point, wall = shapely.STRtree(self.walls).query(shapely.points(xy), predicate='dwithin', distance=.05)
            found[point[np.abs(self.rims[wall] - near[point]) < lines.FLAT_M]] = True
        return found

    @cached_property
    def edge(self) -> tuple[np.ndarray, ...]:
        """The outline of the land as closed rings: points, ring, whether a straight line can miss them, owned segments and street heights."""
        xy, ring, added = lines.sampled(*lines.rings(self.land, self.box), (W, D))
        out = lines.normals(xy, ring)
        own = self.mine(xy - out * lines.ROADSIDE_M)
        turn = np.flatnonzero((own[1:] != own[:-1]) & (ring[1:] == ring[:-1]))
        a, b = xy[turn], xy[turn + 1]
        along = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-9)[:, None]
        roadside = np.stack([along[:, 1], -along[:, 0]], 1) * lines.ROADSIDE_M
        for _ in range(9):
            mid = (a + b) / 2
            same = (self.mine(mid - roadside) == own[turn])[:, None]
            a, b = np.where(same, mid, a), np.where(same, b, mid)
        owned = np.insert(own & np.append(own[1:], False), turn + 1, own[turn + 1])
        owned[turn + np.arange(len(turn))] = own[turn]
        xy, ring, added = np.insert(xy, turn + 1, a, axis=0), np.insert(ring, turn + 1, ring[turn]), np.insert(added, turn + 1, False)
        near, sample = lines.heights(self.strips, self.own, xy - lines.normals(xy, ring) * lines.ROADSIDE_M)
        return xy, ring, added, owned, near, sample

    @cached_property
    def climb(self) -> tuple[np.ndarray, np.ndarray]:
        """The height of the kerb at the points of the outline, and where it is final."""
        _, ring, _, _, near, _ = self.edge
        eased = lines.eased(near, self.edge[0], ring)
        return eased, lines.climbing(near, eased, ring)

    def kerbs(self) -> list[Line]:
        """Every kerb this level draws, cut at the tile seams."""
        xy, ring, added, owned, near, sample = self.edge
        out = lines.normals(xy, ring)
        walk = np.minimum(lines.walk_room(self.land, xy, out), lines.beside_walls(self.strips, self.level, xy, near))
        kind = np.where(self.rim(xy, near), 2, self.strips.kind[sample])
        near, kept = self.climb
        kind = np.where(kept, kind + lines.KEPT, kind)
        keep = lines.needed(added, ring, (near, lines.HEIGHT_TOL_M), (walk, lines.WALK_TOL_M))
        pick = np.flatnonzero(keep)
        # Added points only split an owned segment further, so ownership carries over.
        xy, ring, near, walk, kind, owned = xy[pick], ring[pick], near[pick], walk[pick], kind[pick], owned[pick]
        tile = np.round((xy[:-1] + xy[1:]) / 2 / [W, D]).astype(np.int64)
        found = []
        for index, before, after in lines.runs(ring, owned):
            home = tile[index[:-1]]
            cut = np.flatnonzero((home[1:] != home[:-1]).any(1)) + 1
            for k, l in zip([0, *cut], [*cut, len(index) - 1]):
                ghosts = index[k - 1] if k else before, index[l + 1] if l < len(index) - 1 else after
                points = np.concatenate([[ghosts[0]], index[k:l + 1], [ghosts[1]]])
                found.append(Line(tuple(home[k].tolist()), self.level, xy[points], near[points], walk[points], kind[points]))
        return found

    def beside(self, xy: np.ndarray, near: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """These street heights, or those of the kerb for points in its gutter, so that asphalt and kerb climb a corner together, and which are final."""
        points, ring, *_ = self.edge
        eased, final = self.climb
        kept, step = np.zeros(len(xy), bool), np.flatnonzero(ring[1:] == ring[:-1])
        if not len(step):
            return near, kept
        a = points[step]
        tree = shapely.STRtree(shapely.linestrings(np.stack([a, points[step + 1]], 1)))
        at, k = tree.query_nearest(shapely.points(xy), max_distance=GUTTER_M, all_matches=False)
        run = points[step[k] + 1] - a[k]
        t = np.clip(((xy[at] - a[k]) * run).sum(1) / np.maximum((run * run).sum(1), 1e-9), 0, 1)
        found = near.copy()
        found[at] = eased[step[k]] + t * (eased[step[k] + 1] - eased[step[k]])
        kept[at] = final[step[k]] | final[step[k] + 1]
        return found, kept

    def paving(self, cells: np.ndarray) -> list[list[Opening]]:
        """Per cell, the asphalt this level lays between the strips."""
        own = np.flatnonzero(self.strips.level == self.level)
        asphalt = np.concatenate([self.strips.roads(own), self.strips.quads(self.shared)])
        beside = shapely.STRtree(self.strips.quads(self.shared, KERB_M))
        quads = np.concatenate([self.own, self.shared])
        cut = gaps(self.land, asphalt, shapely.intersection(cells, shapely.box(*self.box)))
        openings, cell = np.concatenate(cut), np.repeat(np.arange(len(cut)), [len(gap) for gap in cut])
        found = [[] for _ in cells]
        if not len(openings):
            return found
        mixed = np.zeros(len(openings), bool)
        mixed[beside.query(openings, predicate='intersects')[0]] = True
        parted, source = split(openings[mixed], self.mine)
        whole, cell = np.concatenate([openings[~mixed], parted]), np.concatenate([cell[~mixed], cell[mixed][source]])
        pieces, source = diced(whole)
        xy, index = shapely.get_coordinates(pieces, return_index=True)
        near, kept = self.beside(xy, lines.heights(self.strips, quads, xy)[0])
        # Another level lays the rest of these, so both take the same height along the cut.
        cut = ~kept & (source[index] >= np.count_nonzero(~mixed))
        near[cut] = lines.shared_heights(self.strips, quads, xy[cut])
        first = np.searchsorted(index, np.arange(len(pieces) + 1))
        for k, (a, b) in enumerate(zip(first[:-1], first[1:] - 1)):
            found[cell[source[k]]].append(Opening(xy[a:b], near[a:b], kept[a:b]))
        return found


def steps(values: np.ndarray, unit: int) -> list[int]:
    whole = np.round(values * unit).astype(np.int64)
    return np.diff(whole, axis=0, prepend=whole[:1] * 0).ravel().tolist()


def packed(line: Line) -> list[list[int]]:
    moved = np.hypot(*np.diff(np.round(line.xy * 100), axis=0).T) > 1
    keep = np.append(True, moved)
    # Its ends stay where the next tile or level takes over.
    keep[[1, -2, -1]] = True
    xy, near, walk, kind = line.xy[keep], line.near[keep], line.walk[keep], line.kind[keep]
    return [steps(xy, 100), steps(near, 100), np.round(walk * 10).astype(int).tolist(), kind.tolist()]


def opened(opening: Opening) -> list[list[int]]:
    row = [steps(opening.xy, 100), steps(opening.near, 100)]
    return [*row, opening.kept.astype(int).tolist()] if opening.kept.any() else row


def column(folder: str, level: int, i: int, rows: list[int]) -> tuple[list[Line], dict[tuple[int, int], list]]:
    """What one level draws in one column of tiles, from the streets up to MARGIN_M around it."""
    strips = Strips.load(Path(folder) / 'strips').within(W * (i - .5) - MARGIN_M, W * (i + .5) + MARGIN_M)
    if not (strips.level == level).any():
        return [], {}
    drawn = Level(strips, level)
    paving = drawn.paving(np.array([shapely.box(W * i - W / 2, D * j - D / 2, W * i + W / 2, D * j + D / 2) for j in rows]))
    return [line for line in drawn.kerbs() if line.tile[0] == i], {(i, j): [opened(o) for o in openings] for j, openings in zip(rows, paving) if openings}


def outlines(tiles: list[tuple[int, int]]) -> dict[tuple[int, int], dict[str, dict]]:
    rows = defaultdict(list)
    for i, j in tiles:
        rows[i].append(j)
    found = defaultdict(lambda: defaultdict(lambda: dict(kerbs=[], paving=[])))
    kerbs = []
    with tempfile.TemporaryDirectory() as folder, ProcessPoolExecutor(WORKERS) as pool:
        levels = sorted(set(Strips.export(Path(folder) / 'strips').level.tolist()), key=abs)
        jobs = {(level, i): pool.submit(column, folder, level, i, rows[i]) for level in levels for i in rows}
        for (level, _), job in jobs.items():
            drawn, paving = job.result()
            kerbs += drawn
            for tile, openings in paving.items():
                found[tile][str(level)]['paving'] = openings
    kerbs, loose = joined(kerbs, (W, D))
    for line in kerbs:
        found[line.tile][str(line.level)]['kerbs'].append(packed(line))
    for level in levels:
        length = sum(np.hypot(*np.diff(line.xy[1:-1], axis=0).T).sum() for line in kerbs if line.level == level) / 1000
        print(f'level {level}: {length:.1f} km of kerb, {sum(len(tile[str(level)]["paving"]) for tile in found.values() if str(level) in tile)} openings paved')
    loose = loose[loose[:, 0] < CUT_X - .1]
    print(f'{len(loose)} kerb ends meet no other', *(f'{x:.1f},{z:.1f}' for x, z in loose[:24]))
    return found


def main() -> None:
    manifest = json.loads((PACK / 'manifest.json').read_text())
    tiles = [(t['i'], t['j']) for t in manifest['tiles']]
    found = outlines(tiles)
    sizes = []
    for tile, entry in zip(tiles, manifest['tiles']):
        path = PACK / f't_{tile[0]}_{tile[1]}.json'
        body = json.loads(path.read_text())
        body['outline'] = {level: outline for level, outline in sorted(found[tile].items(), key=lambda row: abs(int(row[0])))}
        data = dump(body)
        path.write_bytes(data)
        entry['gzipBytes'] = len(gzip.compress(data, mtime=0))
        sizes.append(entry['gzipBytes'])
    (PACK / 'manifest.json').write_bytes(dump(manifest))
    total = sum(sizes) + len(gzip.compress(dump(manifest), mtime=0))
    if max(sizes) > 65536 or total > 8 * 1024 * 1024:
        raise ValueError(f'download budget: {max(sizes)} bytes in one tile, {total} in all')
    print(f'{max(sizes)} gzip bytes in the largest tile, {total} in all')


if __name__ == '__main__':
    main()
