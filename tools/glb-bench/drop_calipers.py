"""Drop body islands that sit inside a tire_* box (Tripo brake calipers) from an installed GLB, in place.

python3 tools/glb-bench/drop_calipers.py public/assets/cars/<type>/model.glb
Edits only the body index buffer, so materials, textures and extensions stay byte-identical.
"""
import json, math, struct, sys

COMP = {5121: ('B', 1), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
SLACK = 0.005


def read_glb(path):
    b = open(path, 'rb').read()
    jlen = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jlen])
    off = 20 + jlen
    blen = struct.unpack('<I', b[off:off + 4])[0]
    return j, bytearray(b[off + 8:off + 8 + blen])


def write_glb(path, j, bin_):
    while len(bin_) % 4:
        bin_.append(0)
    j['buffers'][0]['byteLength'] = len(bin_)
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942) + bin_)


def accessor(j, bin_, i):
    a = j['accessors'][i]
    v = j['bufferViews'][a['bufferView']]
    fmt, size = COMP[a['componentType']]
    n = NCOMP[a['type']]
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride', size * n)
    return [struct.unpack_from('<' + fmt * n, bin_, start + k * stride) for k in range(a['count'])]


def matrix(node):
    t = node.get('translation', [0, 0, 0])
    x, y, z, w = node.get('rotation', [0, 0, 0, 1])
    s = node.get('scale', [1, 1, 1])
    r = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return lambda p: tuple(sum(r[i][k] * p[k] * s[k] for k in range(3)) + t[i] for i in range(3))


def node_points(j, bin_, node):
    tf = matrix(node)
    out = []
    for prim in j['meshes'][node['mesh']]['primitives']:
        out += [tf(p) for p in accessor(j, bin_, prim['attributes']['POSITION'])]
    return out


def main(path):
    j, bin_ = read_glb(path)
    nodes = {n.get('name'): n for n in j['nodes'] if 'mesh' in n}
    boxes = []
    for name, node in nodes.items():
        if name and name.startswith('tire_'):
            pts = node_points(j, bin_, node)
            boxes.append(([min(p[i] for p in pts) - SLACK for i in range(3)], [max(p[i] for p in pts) + SLACK for i in range(3)]))
    body = nodes['body']
    tf = matrix(body)
    dropped = 0
    for prim in j['meshes'][body['mesh']]['primitives']:
        pos = [tf(p) for p in accessor(j, bin_, prim['attributes']['POSITION'])]
        idx = [i[0] for i in accessor(j, bin_, prim['indices'])]
        key = {}
        weld = [key.setdefault(tuple(round(c, 5) for c in p), len(key)) for p in pos]
        parent = list(range(len(key)))

        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a
        for t in range(0, len(idx), 3):
            a, b, c = (find(weld[idx[t + k]]) for k in range(3))
            parent[b] = a
            parent[find(c)] = a
        lo, hi = {}, {}
        for v, p in enumerate(pos):
            r = find(weld[v])
            lo[r] = [min(x, y) for x, y in zip(lo.get(r, p), p)]
            hi[r] = [max(x, y) for x, y in zip(hi.get(r, p), p)]
        inside = {r for r in lo if any(all(bl[i] <= lo[r][i] and hi[r][i] <= bh[i] for i in range(3)) for bl, bh in boxes)}
        keep = [idx[t + k] for t in range(0, len(idx), 3) if find(weld[idx[t]]) not in inside for k in range(3)]
        dropped += (len(idx) - len(keep)) // 3
        if len(keep) == len(idx):
            continue
        start = len(bin_)
        bin_ += struct.pack('<%dI' % len(keep), *keep)
        j['bufferViews'].append({'buffer': 0, 'byteOffset': start, 'byteLength': len(keep) * 4, 'target': 34963})
        j['accessors'].append({'bufferView': len(j['bufferViews']) - 1, 'componentType': 5125, 'count': len(keep), 'type': 'SCALAR'})
        prim['indices'] = len(j['accessors']) - 1
        print('islands dropped', len(inside))
    print(path, 'triangles dropped', dropped)
    if dropped:
        write_glb(path, j, bin_)


if __name__ == '__main__':
    main(sys.argv[1])
