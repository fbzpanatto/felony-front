from network import Edge, Point

CAPIVARI = (268467815, 30403611, 229002365, 763738179, 519773166, 266695406, 1125486177)


# Each group of short parallel slips becomes one two-way crossing.
CROSSINGS = (
    ((967950753, 229003408), 2376447867, 9036979535),
    ((266470106, 266470105), 2720146405, 2720146412),
    ((229002371, 229002370), 335537271, 2376435161),
    ((396448622, 229002361, 968276919), 3992540071, 3992540073),
    ((967994817, 967994818), 8955425769, 3992540071),
    ((1486796956, 902983591), 335537261, 13629283540),
    ((1486796954, 1486796955), 13629283540, 13629283536),
    ((847946736, 847946733, 847946731), 2376408940, 335537237),
    ((847946735, 847946732, 847946734), 335537237, 7912537060),
    ((229003403, 229003409), 2376447833, 2376447836),
)


# Route offset side streets into the existing cross street or its nearest collector.
FEEDERS = {
    395905915: (3987056210, 2376447872),
    266573348: (2721074561, 2721074563),
    763747626: (2376408928, 2376435093),
    266397361: (2719584772, 2376447836),
}


def avenue_network(edges: list[Edge], points: dict[int, Point]) -> list[Edge]:
    # Join both carriageways at Miraglia instead of sending outbound cars around the block.
    fork, old = 2734819278, 335537322
    points[fork] = (506., 494.)
    points[5501822114] = (515., 520.)
    points[2377098660] = (482., 504.)
    points[9036979535] = (1054., 678.)
    replaced = {way for ways, _, _ in CROSSINGS for way in ways}
    result = [Edge(ways[0], a, b, False) for ways, a, b in CROSSINGS]
    for way, a, b, one_way in edges:
        if way in replaced or way in (524167735, 937109008, 524629202, 976643862, 266695414):
            continue
        if way < 0 and 9037681603 in (a, b):
            continue
        if way in FEEDERS:
            source, target = FEEDERS[way]
            a, b = target if a == source else a, target if b == source else b
        # Continue both directions of Diogo de Carvalho across the paired bridges to the circle.
        if way in (81644970, 266695411, 266695412, 266695413):
            one_way = True
        if way == 50976899:
            way, one_way = 268467817, True
        result.append(Edge(way, fork if a == old else a, fork if b == old else b, one_way))
    return result
