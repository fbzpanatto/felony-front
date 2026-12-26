import math

ONE_WAY_LANES = {'motorway': 4, 'trunk': 3, 'primary': 2, 'secondary': 2}
REAL_LANE_M, GAME_LANE_M = 3.5, 5.94


def fitted(count: int, one_way: bool) -> int:
    """Game lanes are wider than real ones: as many as fill the real asphalt, or the avenue runs over its neighbours."""
    width = count * REAL_LANE_M / GAME_LANE_M
    return max(1, math.floor(width + .5)) if one_way else max(2, 2 * math.floor(width / 2 + .5))


def lanes(tags: dict, one_way: bool) -> tuple[int, bool]:
    try:
        count = int(str(tags.get('lanes', '')).split(';')[0])
    except ValueError:
        count = 0
    inferred = count <= 0
    if one_way:
        count = count if count > 0 else ONE_WAY_LANES.get(tags['highway'].removesuffix('_link'), 1)
        return fitted(min(count, 5), True), inferred
    count = count if count > 0 else 2
    return fitted(min(8, max(2, 2 * math.ceil(count / 2))), False), inferred


def layer(tags: dict) -> int:
    try:
        value = int(tags.get('layer', ''))
    except ValueError:
        value = 0
    if tags.get('tunnel', 'no') != 'no':
        return min(value, -1)
    return max(value, 1) if tags.get('bridge', 'no') != 'no' else value
