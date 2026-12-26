"""Brings together the two ends of a kerb that passes from one level to another: each level lays out its own half."""
from dataclasses import dataclass, replace

import numpy as np
import shapely

from kerb_lines import APART_M, CLIMB, DROP_M, KEPT, KEPT_M

MET_M, NEAR_M, JOIN_M, RISE_M = .09, 1., 14., .9
# Round the tip of an island between two roads the kerb climbs from one to the other.
TIP_M, TIP_RISE_M = 2., 2.
EASE_M, EASE, BRIDGE_STEP_M = 5., 8., .6
# An end that curls away from the one it is to meet is cut back this far at most, and a scrap with no neighbours goes.
CURL_COS, CURL_M, SCRAP_M = .9, 4., 10.


@dataclass(frozen=True)
class Line:
    """A kerb with one point more at each end, which only gives it its direction there."""
    tile: tuple[int, int]
    level: int
    xy: np.ndarray
    near: np.ndarray
    walk: np.ndarray
    kind: np.ndarray


def joined(lines: list[Line], tile: tuple[float, float]) -> tuple[list[Line], np.ndarray]:
    """The same kerbs with their loose ends moved together or bridged, and the ends that stay loose."""
    lines = list(lines)
    start, end = np.array([line.xy[1] for line in lines]), np.array([line.xy[-2] for line in lines])
    opened = np.flatnonzero(np.hypot(*(start - end).T) > .02)
    line, side = np.concatenate([opened, opened]), np.repeat([0, 1], len(opened))
    at = np.concatenate([start[opened], end[opened]])
    near = np.array([lines[i].near[-2 if last else 1] for i, last in zip(line, side)])
    points = shapely.points(at)
    tree = shapely.STRtree(points)
    a, b = tree.query(points, predicate='dwithin', distance=MET_M)
    met = np.zeros(len(at), bool)
    met[a[a != b]] = True

    def level(a: int, b: int) -> None:
        """Lets the end of one kerb and the start of the next meet halfway in height."""
        middle = (near[a] + near[b]) / 2
        if abs(near[a] - middle) > .01:
            lines[line[a]] = climbed(lines[line[a]], middle, 1)
            lines[line[b]] = climbed(lines[line[b]], middle, 0)
        settle(line[a], line[b])

    def settle(a: int, b: int) -> None:
        """Where the height at the end of one kerb is final, that at the start of the next is too."""
        kept = (lines[a].kind[-2] | lines[b].kind[1]) & KEPT
        lines[a].kind[-2] |= kept
        lines[b].kind[1] |= kept

    for k in np.flatnonzero((side[a] == 1) & (side[b] == 0) & (np.abs(near[a] - near[b]) < DROP_M)):
        level(a[k], b[k])
    loose = np.flatnonzero(~met)
    a, b = shapely.STRtree(points[loose]).query(points[loose], predicate='dwithin', distance=JOIN_M)
    a, b = loose[a], loose[b]
    # The end of one kerb meets the start of the next, or the land would change sides.
    gap = np.hypot(*(at[a] - at[b]).T)
    fits = (side[a] == 1) & (side[b] == 0) & (np.abs(near[a] - near[b]) < np.where(gap < TIP_M, TIP_RISE_M, RISE_M))
    a, b, gap = a[fits], b[fits], gap[fits]
    for k in np.argsort(gap):
        if met[a[k]] or met[b[k]]:
            continue
        before, after = line[a[k]], line[b[k]]
        if gap[k] <= NEAR_M:
            level(a[k], b[k])
            middle = (at[a[k]] + at[b[k]]) / 2
            lines[before] = moved(lines[before], middle, 1)
            lines[after] = moved(lines[after], middle, 0)
            ahead, behind = lines[after].xy[2], lines[before].xy[-3]
        elif before == after:
            continue
        else:
            lines[before] = turned(uncurled(turned(lines[before]), at[b[k]]))
            lines[after] = uncurled(lines[after], at[a[k]])
            link = bridge(lines[before], lines[after], tile)
            lines.append(link)
            settle(before, len(lines) - 1)
            settle(len(lines) - 1, after)
            ahead, behind = link.xy[2], link.xy[-3]
        met[[a[k], b[k]]] = True
        lines[before] = replace(lines[before], xy=np.concatenate([lines[before].xy[:-1], [ahead]]))
        lines[after] = replace(lines[after], xy=np.concatenate([[behind], lines[after].xy[1:]]))
    alone = np.bincount(line, ~met, len(lines)) == 2
    scraps = {i for i in np.flatnonzero(alone) if np.hypot(*np.diff(lines[i].xy[1:-1], axis=0).T).sum() < SCRAP_M}
    met |= np.isin(line, list(scraps))
    return [drawn for i, drawn in enumerate(lines) if i not in scraps], at[~met]


def turned(line: Line) -> Line:
    return replace(line, xy=line.xy[::-1], near=line.near[::-1], walk=line.walk[::-1], kind=line.kind[::-1])


def uncurled(line: Line, to: np.ndarray) -> Line:
    """The kerb without the first metres of its start that turn away from the point it is to meet."""
    cut, run = 1, 0.
    while cut < len(line.xy) - 3:
        step, reach = line.xy[cut + 1] - line.xy[cut], line.xy[cut] - to
        run += np.hypot(*step)
        if run > CURL_M or step @ reach > CURL_COS * np.hypot(*step) * np.hypot(*reach):
            break
        cut += 1
    keep = slice(cut - 1, None)
    return replace(line, xy=line.xy[keep], near=line.near[keep], walk=line.walk[keep], kind=line.kind[keep])


def climbed(line: Line, to: float, side: int) -> Line:
    """The kerb with the street height at one end changed, easing off along it."""
    rise = to - line.near[-2 if side else 1]
    run = np.append(0, np.cumsum(np.hypot(*np.diff(line.xy, axis=0).T)))
    left = np.clip(1 - (run[-2] - run if side else run - run[1]) * CLIMB / 2 / max(abs(rise), 1e-9), 0, 1)
    kept = (abs(rise) > APART_M) & (np.abs(left * rise) > KEPT_M)
    return replace(line, near=line.near + left * rise, kind=np.where(kept, line.kind | KEPT, line.kind))


def moved(line: Line, to: np.ndarray, side: int) -> Line:
    """The kerb with one end moved, easing off along it so that no kink shows."""
    xy = line.xy[1:-1]
    shift = to - (xy[-1] if side else xy[0])
    run = np.append(0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T)))
    reach = min(max(EASE_M, EASE * np.hypot(*shift)), run[-1])
    t = np.clip((run[-1] - run if side else run) / reach, 0, 1)
    eased = 1 - t * t * (3 - 2 * t)
    return replace(line, xy=np.concatenate([line.xy[:1], xy + eased[:, None] * shift, line.xy[-1:]]))


def bridge(before: Line, after: Line, tile: tuple[float, float]) -> Line:
    """A kerb from the end of one line to the start of the other, leaving and arriving in their directions."""
    a, b = before.xy[-2], after.xy[1]
    size = np.hypot(*(b - a))
    unit = lambda v: v / max(np.hypot(*v), 1e-9) * size
    out, into = unit(a - before.xy[-3]), unit(after.xy[2] - b)
    t = np.linspace(0, 1, max(3, int(np.ceil(size / BRIDGE_STEP_M)) + 1))[:, None]
    curve = (2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * out + (3 * t ** 2 - 2 * t ** 3) * b + (t ** 3 - t ** 2) * into
    mix = lambda p, q: np.concatenate([[p], p + t[:, 0] * (q - p), [q]])
    kind = np.full(len(t) + 2, KEPT + (before.kind[-2] % KEPT if (before.kind[-2] - after.kind[1]) % KEPT == 0 else 0))
    level = min(before.level, after.level, key=lambda l: (abs(l), l))
    home = tuple(np.round((a + b) / 2 / tile).astype(int).tolist())
    return Line(home, level, np.concatenate([[before.xy[-3]], curve, [after.xy[2]]]), mix(before.near[-2], after.near[1]),
                mix(before.walk[-2], after.walk[1]), kind)
