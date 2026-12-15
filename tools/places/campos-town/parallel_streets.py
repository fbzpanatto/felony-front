from collections import defaultdict

from network import Edge

# Reviewed forks only. The middle node identifies the branch to retire.
BYPASSES = (
    (593904389, 7907963664, 7742356611),     # Praça Nossa Senhora da Saúde
    (3767406036, 3767406048, 3767406050),    # Monte Carlo
    (9037681612, 9037681613, 9037702019),    # Mário Otoni Resende
    (2721074642, 2721074649, 2721074662),    # Professor Raul de Moraes
    (9037344588, 9037344589, 9037344594),    # Gustavo Kaiser
    (6946814084, 2092735197, 9037370333),    # Marianne Baumgart
)


def simplify_forks(roads: list[Edge]) -> list[Edge]:
    adjacent: dict[int, list[Edge]] = defaultdict(list)
    for edge in roads:
        adjacent[edge.a].append(edge)
        adjacent[edge.b].append(edge)

    def trace(node: int, edge: Edge) -> tuple[int | None, list[Edge]]:
        branch = []
        while not edge.one_way:
            branch.append(edge)
            node = edge.b if node == edge.a else edge.a
            if len(adjacent[node]) != 2:
                return node, branch
            first, second = adjacent[node]
            edge = second if edge == first else first
        return None, []

    removed = set()
    for start, via, end in BYPASSES:
        if len(adjacent[start]) != 3 or len(adjacent[end]) != 3:
            raise ValueError(f'Recheck junctions at {start} and {end}')
        branches = (trace(start, edge) for edge in adjacent[start])
        routes = [branch for stop, branch in branches if stop == end]
        redundant = [path for path in routes if any(via in (e.a, e.b) for e in path)]
        if len(routes) != 2 or len(redundant) != 1:
            raise ValueError(f'Recheck parallel streets at {start}')
        removed.update(redundant[0])

    # The old Avelino fork leaves only seven metres for the new tangent.
    incoming, outgoing = sorted(adjacent[7907963663], key=lambda e: e.a == 7907963663)
    if incoming.b != outgoing.a or incoming.way != outgoing.way or outgoing.b != 7742356611:
        raise ValueError('Recheck Avelino approach')
    removed.add(outgoing)
    return [edge._replace(b=outgoing.b) if edge == incoming else edge for edge in roads if edge not in removed]
