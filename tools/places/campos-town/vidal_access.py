from math import dist

from network import Edge, Point
from street_bends import tangent_arc


def agripino_bend(edges: list[Edge], points: dict[int, Point], apex: Point) -> None:
    """Reposition existing samples without renumbering downstream roads."""
    tip = 8099244578
    arms = []
    for way, end in ((229002384, 9037620367), (268126067, 2734830540)):
        following = {e.a: e.b for e in edges if e.way == way}
        nodes = [tip]
        while nodes[-1] != end:
            nodes.append(following[nodes[-1]])
        arms.append(nodes)
    arc = tangent_arc(points[arms[0][-1]], (apex[0], apex[1]-16), points[arms[1][-1]], 16.)
    half = len(arc)//2
    if not half:
        raise ValueError('Missing Agripino bend')
    for nodes, side in zip(arms, (-1, 1)):
        for i in range(half+1):
            points[nodes[i]] = arc[half+side*i]
        a, b = points[nodes[half]], points[nodes[-1]]
        count = len(nodes)-1-half
        if dist(a,b) > count*10:
            raise ValueError('Agripino bend needs more samples')
        for i, node in enumerate(nodes[half+1:-1], 1):
            points[node] = (a[0]+(b[0]-a[0])*i/count, a[1]+(b[1]-a[1])*i/count)


def vidal_crossing(edges: list[Edge], xyz: dict[int, tuple[int, int, int]]) -> None:
    """Join Geraldo Félix Pereira to Vidal directly opposite the bridge approach."""
    western = 268120267
    outgoing = {e.a: i for i, e in enumerate(edges) if e.way == western}
    node = 2734763957
    for x, z in ((72700,-66460), (73300,-66640), (73900,-67010),
                 (74500,-67530), (75100,-68020), (75800,-68340)):
        node = edges[outgoing[node]].b
        xyz[node] = x, xyz[node][1], z
    last = outgoing[node]
    if edges[last].b != 2734763952:
        raise ValueError('Recheck western Vidal approach')
    edges[last] = edges[last]._replace(b=2376447866)


def yamaguchi_median(edges: list[Edge], xyz: dict[int, tuple[int, int, int]]) -> None:
    """Ease the outbound carriageway into the Miraglia fork."""
    x0, _, z0 = xyz[335538207]
    x1, _, z1 = xyz[2734819278]
    for way, node, _, _ in edges:
        if way != 268467817:
            continue
        x, y, z = xyz[node]
        if x0 < x < x1:
            t = (x-x0)/(x1-x0)
            xyz[node] = x, y, round(z0 + (z1-z0)*t - 1930*t*(1-t))


def vidal_frontage(tiles, tile_at):
    for x, y, z, way, fx, fz in (
        (95668, 235, -78177, 742747394, 593, 805),
        (98512, 185, -80566, 743531920, 753, 659),
        (101137, 130, -83658, 743531920, 753, 659),
    ):
        tiles[tile_at(x/100,z/100)].setdefault('terraces', []).append([x,y,z,way,fx,fz])
