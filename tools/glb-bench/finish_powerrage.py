"""Cut Power Rage glazing and seals from the optimized original shell."""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def shell_vertices(points, triangles):
    keys = np.unique(points.round(5), axis=0, return_inverse=True)[1].ravel()
    roots = np.arange(keys.max() + 1)
    for a, b, c in keys[triangles]:
        while roots[a] != a:
            a = roots[a]
        for k in (b, c):
            while roots[k] != k:
                k = roots[k]
            roots[k] = a
    while not np.array_equal(roots, roots[roots]):
        roots = roots[roots]
    labels = roots[keys]
    return labels == np.bincount(labels).argmax()


def level_lip(points):
    _, h, f = points.T
    top = 94.16
    lift = (42.8 - 8.6) / (1 - 8.6 / top)
    old = lift * np.clip((f - 351.1) / 27.3, 0, 1)
    raw = (h - old) / (1 - old / top)
    region = (f > 340) & (f < 390) & (h < top)
    h[region] = raw[region] + lift * (1 - raw[region] / top)
    # Continue the wheel opening down to the raised splitter.
    corner = region & (np.abs(points[:, 0]) > 190)
    edge = np.interp(h, [42, 53, 59, 67, 75, 94], [354, 361, 365, 371, 376, 381])
    target = 279.4 + np.sqrt(101**2 - np.minimum(abs(h - 88), 101)**2)
    blend = np.clip((404 - f) / (404 - edge), 0, 1) * np.clip((88 - h) / 16, 0, 1)
    f[corner] += ((target - edge) * blend)[corner]
    x = points[:, 0]
    radius = np.abs(x)
    weight = np.clip((399 - f) / 12, 0, 1) * np.clip((82 - h) / 18, 0, 1)
    profile = 209 - .17 * (f - 375) - .17 * (h - 45)
    delta = (profile - radius) * weight * .91
    x[corner] += np.sign(x[corner]) * delta[corner]


def smooth_header(points):
    x, h, f = points.T
    zone = (np.abs(x) < 119) & (f > 8) & (f < 71) & (h > 260)
    weight = np.clip((119 - abs(x)) / 14, 0, 1) * np.clip((31 - abs(f - 35)) / 15, 0, 1)
    surface = 301 - .42 * (f - 31) - .0011 * x**2
    h[zone] += ((surface - h) * weight)[zone]


def planes(outline, axes):
    vertices = np.array(outline, float)
    edges = np.roll(vertices, -1, axis=0) - vertices
    normals = np.stack([-edges[:, 1], edges[:, 0]], 1)
    normals /= np.linalg.norm(normals, axis=1)[:, None]
    normals *= np.sign(np.sum(normals * (vertices.mean(0) - vertices), axis=1))[:, None]
    result = np.zeros((len(vertices), 4))
    result[:, axes] = normals
    result[:, 3] = -(vertices * normals).sum(1)
    return result


def symmetric(profile):
    return planes(profile + [(-x, z) for x, z in reversed(profile) if x], [0, 2])


def windows():
    rear = symmetric([(0,-251), (49,-252), (74,-258), (86,-268), (97,-281),
                      (126,-359), (127,-366), (122,-371), (90,-374), (0,-377)])
    front = symmetric([(0,32), (94,32), (106,36), (112,43), (146,161),
                       (146,169), (135,177), (100,192), (56,204), (0,210)])
    side = planes([(-272,239), (-270,232), (-263,228), (-239,224.5), (141,197),
                   (148,200), (150,204), (146,209), (121,228), (87,249),
                   (42,267), (7,279), (-46,286), (-98,289), (-136,288),
                   (-177,284), (-207,278), (-236,269), (-256,259), (-268,248)], [2, 1])
    for frame, sign, height in [(rear, 1, 296), (front, -1, 301)]:
        top = frame[:, 2] * sign < -0.35
        frame[top, 1] = sign * .6 * frame[top, 2]
        frame[top, 3] -= height * frame[top, 1]
    yield rear, None
    yield front, None
    for sign in [-1, 1]:
        yield np.vstack([side, [sign, .48, 0, -249]]), np.array([0, .49, 1, 26])


def split(poly, distances):
    inside, outside = [], []
    for i, value in enumerate(distances):
        prior = distances[i - 1]
        if (prior < 0) != (value < 0):
            cut = poly[i - 1] + (poly[i] - poly[i - 1]) * (prior / (prior - value))
            inside.append(cut)
            outside.append(cut)
        (inside if value >= 0 else outside).append(poly[i])
    return np.array(inside), np.array(outside)


def clip(poly, limits):
    dist = poly[:, :3] @ limits[:, :3].T + limits[:, 3]
    if (dist.max(0) <= 0).any():
        return None, [poly]
    scraps = []
    for k in np.argsort(dist.min(0)):
        if dist[:, k].min() >= 0:
            break
        plane = limits[k]
        values = poly[:, :3] @ plane[:3] + plane[3]
        if values.max() <= 0:
            return None, [*scraps, poly]
        if values.min() < 0:
            poly, rest = split(poly, values)
            scraps.append(rest)
    return poly, scraps


def cut_shell(points, normals, uv, triangles):
    shell = shell_vertices(points, triangles)
    points = points.astype(float) * 1000
    level_lip(points)
    smooth_header(points)
    rows = np.c_[points, normals, uv]
    x, h, f = points.T
    shoulder = (abs(x) > 198) & (f > 360) & (f < 401) & (h > 43.5) & (h < 73)
    weight = np.clip((401 - f[shoulder]) / 13, 0, 1) * np.clip((73 - h[shoulder]) / 8, 0, 1)
    surface = np.stack([np.sign(x[shoulder]), .12 * weight, .16 + .005 * (f[shoulder] - 380)], 1)
    rows[shoulder, 3:6] += weight[:, None] * (surface - normals[shoulder])
    body, glass = [], []
    panes = list(windows())
    for ids in triangles:
        triangle = rows[ids]
        if not shell[ids[0]] or triangle[:, 1].max() < 190:
            body.append(triangle)
            continue
        pending = [triangle]
        for frame, pillar in panes:
            outside = []
            for poly in pending:
                panel, scraps = clip(poly, frame)
                outside.extend(scraps)
                if panel is None:
                    continue
                inset = frame.copy()
                inset[:, 3] -= 3.8 if pillar is not None else 3
                sections = [inset] if pillar is None else [
                    np.vstack([inset, sign * pillar - [0, 0, 0, 10]]) for sign in (-1, 1)]
                seals = [panel]
                for section in sections:
                    remaining = []
                    for piece in seals:
                        pane, strips = clip(piece, section)
                        remaining.extend(strips)
                        if pane is not None:
                            pane = pane.copy()
                            x, h, f = pane[:, :3].T
                            if pillar is not None:
                                pane[:, 3:6] = np.stack([np.sign(x), .48 + (h - 250) * .002, (f + 55) * .00055], 1)
                            else:
                                pane[:, 3:6] = np.stack([x * .0016, np.ones(len(f)), np.where(f > 0, .42 + .0014 * f, -.53 + .001 * (f + 300))], 1)
                            glass.append(pane)
                    seals = remaining
                for seal in seals:
                    trim = seal.copy()
                    trim[:, 6:] = [11.5 / 1024, 166.5 / 1024]
                    body.append(trim)
            pending = outside
        body.extend(pending)
    return body, glass


def buffers(polys):
    rows = np.concatenate(polys)
    rows[:, :3] /= 1000
    rows[:, 3:6] /= np.maximum(1e-8, np.linalg.norm(rows[:, 3:6], axis=1, keepdims=True))
    offsets = np.cumsum([0] + [len(poly) for poly in polys])
    indices = [(a, k, k+1) for a, b in zip(offsets, offsets[1:]) for k in range(a+1, b-1)]
    rows, keys = np.unique(rows.astype('<f4'), axis=0, return_inverse=True)
    indices = keys.ravel()[indices]
    valid = (np.diff(np.sort(indices, axis=1), axis=1) > 0).all(1)
    return [rows[:, :3], rows[:, 3:6], rows[:, 6:], indices[valid].astype('<u2').ravel()]


def finish(src, mask_path, dst):
    raw = Path(src).read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    model = json.loads(raw[20:20+size])
    views = model['bufferViews']
    payload = raw[28+size:]
    chunks = [payload[v.get('byteOffset', 0):v.get('byteOffset', 0)+v['byteLength']] for v in views]
    mask = np.load(mask_path)
    finish_view = model['images'][0]['bufferView']
    finish_map = np.array(Image.open(io.BytesIO(chunks[finish_view])))
    finish_map[mask] = [255, 108, 30]
    encoded = io.BytesIO()
    Image.fromarray(finish_map).save(encoded, 'JPEG', quality=94, subsampling=0, optimize=True)
    chunks[finish_view] = encoded.getvalue()
    accessors = model['accessors']
    prim = model['meshes'][0]['primitives'][0]
    ids = [prim['attributes'][k] for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')] + [prim['indices']]
    source = [np.frombuffer(chunks[accessors[i]['bufferView']], dtype=t).reshape(-1, width)
              for i, t, width in zip(ids, ['<f4','<f4','<f4','<u2'], [3,3,2,3])]
    body, glass = cut_shell(*source)
    targets = []
    for i in ids:
        targets.append(len(accessors))
        a = accessors[i].copy()
        views.append(views[a['bufferView']].copy())
        a['bufferView'] = len(views)-1
        accessors.append(a)
        chunks.append(b'')
    for dest, polys in [(ids, body), (targets, glass)]:
        for i, values in zip(dest, buffers(polys)):
            a = accessors[i]
            a['count'] = len(values)
            if 'min' in a:
                a.update(min=values.min(0).tolist(), max=values.max(0).tolist())
            chunks[a['bufferView']] = values.tobytes()
        print(len(polys), 'polygons', accessors[dest[-1]]['count']//3, 'triangles')
    model['scenes'][0]['nodes'].append(len(model['nodes']))
    model['nodes'].append(dict(mesh=len(model['meshes']), name='glb_glass'))
    attributes = dict(POSITION=targets[0], NORMAL=targets[1], TEXCOORD_0=targets[2])
    model['meshes'].append(dict(name='glb_glass', primitives=[dict(attributes=attributes, indices=targets[3], material=0)]))
    out = bytearray()
    for view, chunk in zip(views, chunks):
        view.update(byteOffset=len(out), byteLength=len(chunk))
        out.extend(chunk)
        out.extend(bytes(-len(out) % 4))
    model['buffers'][0]['byteLength'] = len(out)
    meta = json.dumps(model, separators=(',', ':')).encode()
    meta += b' ' * (-len(meta) % 4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 28+len(meta)+len(out), len(meta), b'JSON')
    Path(dst).write_bytes(header + meta + struct.pack('<I4s', len(out), b'BIN\0') + out)


if __name__ == '__main__':
    finish(*sys.argv[1:])
