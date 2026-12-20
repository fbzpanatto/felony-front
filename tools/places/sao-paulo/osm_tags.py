import math

ONE_WAY_LANES = {'motorway': 4, 'trunk': 3, 'primary': 2, 'secondary': 2}


def lanes(tags: dict, one_way: bool) -> tuple[int, bool]:
    try:
        count = int(str(tags.get('lanes', '')).split(';')[0])
    except ValueError:
        count = 0
    inferred = count <= 0
    if one_way:
        count = count if count > 0 else ONE_WAY_LANES.get(tags['highway'].removesuffix('_link'), 1)
        return min(count, 5), inferred
    count = count if count > 0 else 2
    return min(8, max(2, 2 * math.ceil(count / 2))), inferred


def layer(tags: dict) -> int:
    try:
        value = int(tags.get('layer', ''))
    except ValueError:
        value = 0
    if tags.get('tunnel', 'no') != 'no':
        return min(value, -1)
    return max(value, 1) if tags.get('bridge', 'no') != 'no' else value
