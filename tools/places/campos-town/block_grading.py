import math

import numpy as np

from network import inside


def grade_blocks(tiles, streets, features, step, rows, cols):
    """Diffuse cuts and fills between streets on the shared survey lattice."""
    x0 = min(t['minX'] for t in tiles.values())
    z0 = min(t['minZ'] for t in tiles.values())
    width = (max(t['minX'] for t in tiles.values()) - x0) // step + cols
    height = (max(t['minZ'] for t in tiles.values()) - z0) // step + rows
    survey = np.full((height, width), np.nan)
    deck = np.zeros_like(survey)
    count = np.zeros_like(survey)
    protected = np.zeros_like(survey, dtype=bool)

    def patch(tile):
        i, j = (tile['minX'] - x0) // step, (tile['minZ'] - z0) // step
        return np.s_[j:j+rows, i:i+cols]

    def samples(a, b):
        x, z = a
        u, w = b
        n = max(1, math.ceil(math.dist(a, b) * 3 / step))
        for k in range(n+1):
            t = k/n
            i, j = round((x + t*(u-x) - x0)/step), round((z + t*(w-z) - z0)/step)
            if 0 <= i < width and 0 <= j < height:
                yield j, i, t

    for tile in tiles.values():
        survey[patch(tile)] = np.reshape(tile['h'], (rows, cols)) / 10
        for way, _, _, x, y, z, u, v, w in tile['roads']:
            structure = any(streets[way].get(key) not in (None, 'no', '0') for key in ('bridge','tunnel','layer'))
            for j, i, t in samples((x/100, z/100), (u/100, w/100)):
                if structure:
                    protected[j,i] = True
                    continue
                deck[j,i] += (y + t*(v-y))/100
                count[j,i] += 1
        for x, y, z, *_ in tile.get('terraces', []):
            j, i = round((z/100-z0)/step), round((x/100-x0)/step)
            deck[j,i] = y/100
            count[j,i] = 1

    for feature in features:
        if feature['kind'] not in ('water', 'river', 'stream'):
            continue
        path = [(x/100,z/100) for x,z in zip(feature['p'][::2], feature['p'][1::2])]
        for a, b in zip(path, path[1:]):
            for j, i, _ in samples(a, b):
                protected[max(j-1,0):j+2,max(i-1,0):i+2] = True
        if path[0] == path[-1]:
            xs, zs = zip(*path)
            for j in range(max(0,int((min(zs)-z0)/step)), min(height,int((max(zs)-z0)/step)+1)):
                for i in range(max(0,int((min(xs)-x0)/step)), min(width,int((max(xs)-x0)/step)+1)):
                    if inside((x0+i*step,z0+j*step),path):
                        protected[j,i] = True

    # Covered Capivari reach below the raised blocks on Rua Ronam de Souza.
    j, i = np.nonzero(protected)
    covered = np.hypot(x0+i*step-3390, z0+j*step+3275) <= 75
    protected[j[covered],i[covered]] = False

    anchors = (count > 0) & ~protected & np.isfinite(survey)
    offset = np.zeros_like(survey)
    difference = deck[anchors]/count[anchors] - survey[anchors]
    # Leave ordinary shoulders and modest rock cuts to the mountain bank profile.
    offset[anchors] = difference - np.clip(difference, -5, 1)
    free = np.isfinite(survey) & ~anchors & ~protected
    # Limit propagation to nearby blocks. Streets and water remain fixed boundaries.
    band = offset != 0
    for _ in range(10):
        band[1:-1,1:-1] |= free[1:-1,1:-1] & (band[2:,1:-1] | band[:-2,1:-1] |
                                                 band[1:-1,2:] | band[1:-1,:-2])
    j, i = np.nonzero(band & free)
    for _ in range(150):
        offset[j,i] = (offset[j-1,i] + offset[j+1,i] + offset[j,i-1] + offset[j,i+1]) / 4

    for tile in tiles.values():
        region = patch(tile)
        tile['h'] = np.rint(10*(survey[region]+offset[region])).astype(int).ravel().tolist()

    graded = survey + offset

    def sample(path):
        east, north = np.array(path).T
        u, v = (east-x0)/step, (-north-z0)/step
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        a, b = u-i, v-j
        return ((1-b)*((1-a)*graded[j,i]+a*graded[j,i+1]) +
                b*((1-a)*graded[j+1,i]+a*graded[j+1,i+1]))

    return sample
