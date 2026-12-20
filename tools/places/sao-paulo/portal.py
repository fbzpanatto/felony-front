"""SP-070 portal of the São Paulo pack: the Marginal Expressa leaves the pack at its east tile edge, one end per carriageway."""
from network import LINKS, PORTAL, Edge

EXPRESS = 'Marginal Tietê (Expressa)'
PORTAL_IN = 1
PORTALS = frozenset({PORTAL, PORTAL_IN})
# Just inside the east edge of tile 0, so the SP-070 lead owns everything beyond it.
CUT_X = 239.9
REACH_M = 400


def open_portal(ways: dict[int, dict], points: dict) -> None:
    """Ends the eastbound Expressa at PORTAL and starts the westbound one at PORTAL_IN where each crosses CUT_X."""
    found = {PORTAL: 0, PORTAL_IN: 0}
    for way in ways.values():
        if way['tags'].get('name') != EXPRESS or way['tags'].get('oneway') != 'yes':
            continue
        for k, (a, b) in enumerate(zip(way['nodes'], way['nodes'][1:])):
            (ax, ay), (bx, by) = points[a], points[b]
            if (ax < CUT_X) == (bx < CUT_X) or abs(ay) > REACH_M:
                continue
            t = (CUT_X - ax) / (bx - ax)
            crossing = (CUT_X, ay + t * (by - ay))
            if ax < CUT_X:
                points[PORTAL] = crossing
                found[PORTAL] += 1
                way['nodes'] = [*way['nodes'][:k + 1], PORTAL]
            else:
                points[PORTAL_IN] = crossing
                found[PORTAL_IN] += 1
                way['nodes'] = [PORTAL_IN, *way['nodes'][k + 1:]]
            break
    if set(found.values()) != {1}:
        raise ValueError(f'Marginal Expressa crosses the portal {found}')
    LINKS[:] = [Edge(0, PORTAL, PORTAL_IN, True)]
