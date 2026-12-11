"""Smooth the body normals of an installed GLB, in place, to iron out Tripo surface ripples ("dented" paint).

python3 tools/glb-bench/smooth_normals.py public/assets/cars/<type>/model.glb [passes] [min dot]
Each pass averages a vertex normal with its welded neighbours whose normal is within `min dot` of it, so creases
(window frames, bumper lips) stay sharp. Only the NORMAL accessor is replaced; materials, textures and extensions
stay byte-identical. Recomputing normals from the faces instead was worse: Tripo's normals carry shape the coarse
mesh lacks.
"""
import sys
import numpy as np
from drop_calipers import read_glb, write_glb, accessor


def smooth(P, N, I, passes, min_dot):
    key = np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel()
    e = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])
    e = np.unique(np.sort(key[e], 1), axis=0)
    e = e[e[:, 0] != e[:, 1]]
    k = key.max() + 1
    out = N.copy()
    for _ in range(passes):
        w = np.zeros((k, 3))
        np.add.at(w, key, out)
        w /= np.maximum(np.linalg.norm(w, axis=1, keepdims=True), 1e-12)
        acc = w.copy()
        ok = np.einsum('ij,ij->i', w[e[:, 0]], w[e[:, 1]]) > min_dot
        np.add.at(acc, e[ok, 0], w[e[ok, 1]])
        np.add.at(acc, e[ok, 1], w[e[ok, 0]])
        acc /= np.maximum(np.linalg.norm(acc, axis=1, keepdims=True), 1e-12)
        out = acc[key]
    return out.astype(np.float32)


def main(path, passes, min_dot):
    j, bin_ = read_glb(path)
    body = next(n for n in j['nodes'] if n.get('name') == 'body')
    for prim in j['meshes'][body['mesh']]['primitives']:
        a = prim['attributes']
        P = np.array(accessor(j, bin_, a['POSITION']), np.float64)
        N = np.array(accessor(j, bin_, a['NORMAL']), np.float64)
        I = np.array(accessor(j, bin_, prim['indices']), np.int64).reshape(-1, 3)
        out = smooth(P, N, I, passes, min_dot)
        while len(bin_) % 4:
            bin_.append(0)
        start = len(bin_)
        bin_ += out.tobytes()
        j['bufferViews'].append({'buffer': 0, 'byteOffset': start, 'byteLength': out.nbytes, 'target': 34962})
        j['accessors'].append({'bufferView': len(j['bufferViews']) - 1, 'componentType': 5126, 'count': len(out), 'type': 'VEC3'})
        a['NORMAL'] = len(j['accessors']) - 1
        print(path, 'normals smoothed', len(out), 'passes', passes, 'min dot', min_dot)
    write_glb(path, j, bin_)


if __name__ == '__main__':
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 4, float(sys.argv[3]) if len(sys.argv) > 3 else 0.8)
