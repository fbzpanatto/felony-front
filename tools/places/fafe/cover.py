import io
import urllib.request
import zlib

import numpy as np
from PIL import TiffImagePlugin
import road

URL = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N39W009_Map.tif'
CACHE = road.CACHE / 'fafe/worldcover'


def byte_range(fetch, name, start, end):
    path = CACHE / name
    if not path.exists():
        if not fetch:
            raise FileNotFoundError(f'{path} missing, run build.py --fetch')
        request = urllib.request.Request(URL, headers={'Range': f'bytes={start}-{end - 1}', 'User-Agent': road.USER_AGENT})
        with urllib.request.urlopen(request, timeout=90) as response:
            assert response.status == 206
            data = response.read()
        assert len(data) == end - start
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return path.read_bytes()


def landcover(fetch, xy):
    header = TiffImagePlugin.TiffImageFile(io.BytesIO(byte_range(fetch, 'header.bin', 0, 131072)))
    tags = header.tag_v2
    assert header.size == (36000, 36000) and tags[322] == tags[323] == 1024 and tags[259] == 8 and tags[317] == 1
    lo = np.floor((xy.min(axis=0) - 1100 - xy[0]) / 16).astype(int)
    hi = np.ceil((xy.max(axis=0) + 1100 - xy[0]) / 16).astype(int)
    grid = np.meshgrid(*(np.arange(a,b+1) * 16 + v for a,b,v in zip(lo,hi,xy[0])))
    lat, lon = road.utm_inverse(*grid)
    x, y = ((lon + 9) * 12000).astype(int), ((42 - lat) * 12000).astype(int)
    cells = y // 1024 * 36 + x // 1024
    data = np.zeros_like(x, dtype=np.uint8)
    offsets, sizes = tags[324], tags[325]
    for row in np.unique(cells // 36):
        ids = np.unique(cells[cells // 36 == row])
        start, end = offsets[ids[0]], offsets[ids[-1]] + sizes[ids[-1]]
        parts = byte_range(fetch, f'{start}-{end}.bin', start, end)
        for k in ids:
            pos = offsets[k] - start
            values = np.frombuffer(zlib.decompress(parts[pos:pos+sizes[k]]), np.uint8).reshape(1024,1024)
            mask = cells == k
            data[mask] = values[y[mask] % 1024, x[mask] % 1024]
    return data, lo * 16


def landscape(fetch, xy, chain, source):
    import base64
    import json

    data, origin = landcover(fetch, xy)
    woods = base64.b64encode(np.packbits(data == 10).tobytes()).decode()
    stone, walls = [], []
    for feature in json.loads(source.read_bytes())['elements']:
        tags = feature['tags']
        wall = tags.get('barrier') in ('wall', 'retaining_wall')
        if not wall and tags.get('natural') not in ('stone', 'bare_rock', 'scree'):
            continue
        coords = feature.get('geometry', [feature])
        positions = np.array([road.utm_forward(pt['lat'], pt['lon']) for pt in coords])
        if min(road.project(pt, xy, chain)[1] for pt in positions) > 230:
            continue
        local = (positions - xy[0]) * [1, -1]
        if wall:
            walls.append(local.round(1).tolist())
        else:
            for pt in local[::max(1, len(local)//12)]:
                stone.append(pt.round(1).tolist())
    return road.dump(dict(woods=woods, cols=data.shape[1], rows=data.shape[0], step=16,
                          west=int(origin[0]), south=int(origin[1]), stone=stone, walls=walls))
