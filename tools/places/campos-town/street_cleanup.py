from math import dist
from network import Edge
from street_approaches import XYZ


def retired_ways(edges: list[Edge]) -> set[int]:
    oito, = {e.way for e in edges if e.way < 0 and 4027181435 in (e.a, e.b)}
    return {
        *range(902908839, 902908848), 229073135, 855889123, 855889124,
        273870673, 273870654, next(e.way for e in edges if e.way < 0 and 3875769780 in (e.a,e.b)),
        976631489, 400090684,  # Alameda Dezesseis
        740043651, 740043649, 976644454, oito,  # Alameda Oito
        268146621, 837000751,  # Lewin
        852275576,  # Girardi
        997562357, 772655362,  # SP-123
    }


def join_streets(edges: list[Edge]) -> list[Edge]:
    girardi = 7913124248
    lewin = 2735021134
    return [e._replace(b=girardi) if e.way == 229003401 and e.b == 2376447831 else e
            for e in edges] + [Edge(837063631, lewin, 3875785195, False),
                               Edge(268146611, lewin, 3875785200, False),
                               Edge(743465172, lewin, 2735021137, False)]


def align_streets(roads: list[Edge], xyz: dict[int, XYZ]) -> None:
    adjacent: dict[int, dict[int, int]] = {}
    for way, a, b, _ in roads:
        adjacent.setdefault(a, {})[b] = way
        adjacent.setdefault(b, {})[a] = way

    def arm(node: int, way: int, count: int) -> list[int]:
        first, = (n for n, w in adjacent[node].items() if w == way)
        path = [node, first]
        while len(path) <= count:
            other, = (n for n in adjacent[path[-1]] if n != path[-2])
            path.append(other)
        return path

    def set_path(path: list[int], points: list[XYZ]) -> None:
        xyz.update(zip(path, points, strict=True))

    # Open the acute angles at Tranchesi without moving the shared junction or its grades.
    crossing = 2721141036
    def approach(first: int, points: list[tuple[int, int]]) -> None:
        prev, node = crossing, first
        for x, z in points:
            xyz[node] = x, xyz[node][1], z
            other, = (n for n in adjacent[node] if n != prev)
            prev, node = node, other

    west, east = sorted((n for n, w in adjacent[crossing].items() if w == 266583762),
                        key=lambda n: xyz[n][0])
    approach(west, [(303040,-141030),(302385,-141490),(301840,-142025),(301195,-142705),
                    (300521,-143424),(299778,-144077)])
    approach(east, [(304450,-140370),(305025,-139995),(305495,-139555),
                    (305730,-139325),(305850,-139225),(305980,-139140),(306005,-139125),
                    (306150,-139050),(306300,-138995),(306540,-138945),(306955,-138925),(307151,-138967)])
    approach(arm(crossing,266581092,1)[1],
             [(304050,-141285),(304205,-141910),(304190,-142435),(304140,-142710),
              (304055,-142955),(303945,-143165),(303785,-143405),(303175,-144160)])
    approach(arm(crossing,266583770,1)[1],
             [(303645,-140295),(303460,-139790),(303425,-139185),(303625,-138350),
              (303830,-138010),(304125,-137725),(304485,-137520),(304890,-137380),
              (305665,-137190),(306370,-136935)])

    # Keep the western portal of the divided approach level across the whole merge.
    for node, (x,y,z) in xyz.items():
        r = dist((x,z), (-550,-13200))
        if r < 5400:
            t = max(0., (r-3000)/2400)
            xyz[node] = x, round(300 + (y-300)*t*t*(3-2*t)), z

    # One continuous island leaves an unambiguous path to the downhill lanes.
    set_path(arm(335712982,229002360,8)[1:],
             [(-3290,300,-13940),(-3150,300,-13580),(-2960,300,-13270),
              (-2710,300,-13000),(-2420,300,-12770),(-2110,300,-12575),
              (-1760,300,-12390),(-1370,300,-12160)])

    xyz[4027182036] = 257060, 10721, -347930
    set_path(arm(7908017253,740043615,2),
             [(244565,7018,-320980),(244746,7030,-321545),(244749,7047,-322119)])
    set_path(arm(7908017253,400091821,2)[1:],
             [(244205,7005,-320490),(243685,6985,-319790)])

    lewin = 2735021134
    set_path(arm(lewin,837063631,6),
             [(-180760,8862,-49050),(-180880,8862,-49800),(-180990,8862,-50500),
              (-181045,8863,-51180),(-180960,8866,-51830),(-180660,8870,-52449),
              (-180024,8870,-53092)])
    set_path(arm(lewin,268146611,3)[1:],
             [(-180675,8862,-48150),(-180660,8865,-47430),(-180570,8872,-46860)])
    set_path(arm(lewin,743465172,3)[1:],
             [(-179860,8862,-49040),(-178960,8855,-48990),(-178060,8831,-48900)])

    # The two inner lanes need room between them before entering the hairpin.
    tip = 2722292408
    set_path(arm(tip,266469740,11),
             [(413486,-1030,-266156),(413106,-1031,-266068),(412716,-1032,-266082),
              (412343,-1035,-266196),(412012,-1039,-266403),(411746,-1044,-266688),
              (411530,-1048,-267070),(411320,-1052,-267515),(411100,-1057,-268010),
              (410860,-1061,-268520),(410550,-1064,-269000),(410100,-1070,-269470)])
    set_path(arm(tip,266704043,6)[1:],
             [(413830,-1030,-266339),(414116,-1032,-266605),(414322,-1035,-266936),
              (414436,-1040,-267309),(414450,-1046,-267699),(414362,-1054,-268079)])
