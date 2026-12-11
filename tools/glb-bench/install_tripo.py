"""blender -b --python install_tripo.py -- <tripo.glb> <type> [paint rrggbb, linear]: drop the rig and helper sphere, texture 8K -> 4K, double sided, write the game GLB.

One mesh, like the escort: glbRigModule's cutWheels drops the baked tires and the type's kit wheels spin in their place.
"""
import os
import sys

import bpy
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
TEX = 4096
# Tripo bakes a studio light into the albedo: gradients and glare over the paint. The paint's low-frequency luminance
# (wider than DELIGHT_RADIUS texels at 1K) is measured over paint texels only and divided out as one smooth gain field,
# faded by local paint density, so panel lines stay and frayed mask edges leave no blotches.
DELIGHT_RES = 1024
DELIGHT_RADIUS = 20
DELIGHT_CLAMP = (0.6, 1.7)


def box_blur(a, r):
    for axis in (0, 1):
        for _ in range(3):
            c = np.cumsum(np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in range(2)], mode='edge'), axis=axis)
            a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
    return a


def paint_reference(obj, px):
    """Median texel colour on upward faces (roof, hood): the body paint on cars. Pass the paint hex when it is not (moto)."""
    h, w = px.shape[:2]
    me = obj.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    samples = []
    for tri in me.loop_triangles:
        if tri.normal.z < 0.85 or tri.area < 1e-5:
            continue
        u, v = np.mean([uv[i].uv[:] for i in tri.loops], 0)
        samples.append(px[min(int(v * h), h - 1), min(int(u * w), w - 1), :3])
    return np.median(np.array(samples), 0)


def delight(obj, img, paint_hex=None):
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    ref = np.array([int(paint_hex[i:i + 2], 16) / 255 for i in (0, 2, 4)]) if paint_hex else paint_reference(obj, px)
    step = w // DELIGHT_RES
    small = px[::step, ::step, :3]
    lum = small.mean(-1)
    chroma = small / np.maximum(small.sum(-1, keepdims=True), 1e-4)
    paint = ((np.abs(chroma - ref / max(ref.sum(), 1e-4)).max(-1) < 0.03) & (np.abs(lum / ref.mean() - 1) < 0.4)).astype(np.float32)
    density = box_blur(paint, DELIGHT_RADIUS)
    field = box_blur(lum * paint, DELIGHT_RADIUS) / np.maximum(density, 1e-4)
    gain = np.clip(ref.mean() / np.maximum(field, 1e-4), *DELIGHT_CLAMP)
    gain = 1 + (gain - 1) * np.clip(density * 3, 0, 1)
    gain = np.repeat(np.repeat(gain, step, 0), step, 1)[:h, :w].astype(np.float32)
    px[..., :3] = np.clip(px[..., :3] * gain[..., None], 0, 1)
    img.pixels.foreach_set(px.ravel())
    print('delight paint', ref.round(3).tolist(), 'gain', float(gain.min()), float(gain.max()))


# Moto: the steering assembly is every island whose centre sits ahead of this line (Blender units, -Y is the nose).
STEER_Y = -0.15


def islands(obj):
    co = np.array([v.co[:] for v in obj.data.vertices])
    _, rep = np.unique(np.round(co, 5), axis=0, return_inverse=True)
    parent = np.arange(rep.max() + 1)

    def find(v):
        while parent[v] != v:
            parent[v] = parent[parent[v]]
            v = parent[v]
        return v

    for e in obj.data.edges:
        a, b = find(rep.ravel()[e.vertices[0]]), find(rep.ravel()[e.vertices[1]])
        if a != b:
            parent[b] = a
    root = np.array([find(r) for r in rep.ravel()])
    out = {}
    for i, r in enumerate(root):
        out.setdefault(r, []).append(i)
    return [(np.array(ix), co[ix].min(0), co[ix].max(0)) for ix in out.values()]


def keep_only(src, name, verts):
    obj = src.copy()
    obj.data = src.data.copy()
    obj.name = name
    bpy.context.scene.collection.objects.link(obj)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    keep = set(verts.tolist())
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def split_moto(body):
    """Four objects: moto_front / moto_rear (each tire plus what sits inside it), moto_steer, moto_body."""
    parts = islands(body)
    ground = [p for p in parts if p[1][2] < 0.01]
    front_tire = max((p for p in ground if p[1][1] + p[2][1] < 0), key=lambda p: len(p[0]))
    rear_tire = max((p for p in ground if p[1][1] + p[2][1] > 0), key=lambda p: len(p[0]))
    groups = {'moto_front': [], 'moto_rear': [], 'moto_steer': [], 'moto_body': []}
    for ix, lo, hi in parts:
        inside = lambda t: np.all(lo >= t[1] - 0.005) and np.all(hi <= t[2] + 0.005)
        name = 'moto_front' if inside(front_tire) else 'moto_rear' if inside(rear_tire) else \
            'moto_steer' if (lo[1] + hi[1]) / 2 < STEER_Y else 'moto_body'
        groups[name].append(ix)
    objs = [keep_only(body, name, np.concatenate(ix)) for name, ix in groups.items()]
    bpy.data.objects.remove(body, do_unlink=True)
    for o in objs:
        o.select_set(True)
        print('split', o.name, len(o.data.polygons))


# A brake caliper sits inside the tire box but off the hub; spinning with the wheel it orbits the axle and skews roundTire's camber fit.
HUB_OFFSET = 0.15


def off_hub(a, b, tire):
    """Distance from the island's centre to the tire's hub in the wheel plane, over the tire radius."""
    c, h = (a + b) / 2, (tire[1] + tire[2]) / 2
    return float(np.hypot(c[1] - h[1], c[2] - h[2]) / ((tire[2][2] - tire[1][2]) / 2))


def split_wheels(body):
    """Keep the GLB's own wheels: each ground tire plus every island inside its box becomes tire_<front|rear>_<left|right>."""
    parts = islands(body)
    lo = np.min([p[1] for p in parts], 0)
    hi = np.max([p[2] for p in parts], 0)
    width = hi[0] - lo[0]
    tires = [p for p in parts if p[1][2] - lo[2] < 0.01 and p[1][0] * p[2][0] > 0 and min(abs(p[1][0]), abs(p[2][0])) > width * 0.25]
    if len(tires) != 4:
        raise SystemExit(f'expected 4 ground tires, found {len(tires)}')
    groups = {}
    rest = []
    for ix, a, b in parts:
        owner = next((t for t in tires if np.all(a >= t[1] - 0.005) and np.all(b <= t[2] + 0.005)), None)
        if owner is not None and off_hub(a, b, owner) > HUB_OFFSET:
            print('drop caliper island', len(ix))
            continue
        if owner is None:
            rest.append(ix)
            continue
        c = (owner[1] + owner[2]) / 2
        name = f"tire_{'front' if c[1] < 0 else 'rear'}_{'left' if c[0] > 0 else 'right'}"
        groups.setdefault(name, []).append(ix)
    objs = [keep_only(body, 'body', np.concatenate(rest))] + [keep_only(body, n, np.concatenate(ix)) for n, ix in groups.items()]
    bpy.data.objects.remove(body, do_unlink=True)
    for o in objs:
        o.select_set(True)
        print('split', o.name, len(o.data.polygons))

RUBBER_FROM = 0.79
RUBBER = 0.14
RUBBER_MAX = 0.2
GUTTER = 3


def uv_cover(obj, size, keep=None):
    """Texels covered by the object's UV triangles; keep(tri_index) picks which triangles."""
    me = obj.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    mask = np.zeros((size, size), bool)
    for k, tri in enumerate(me.loop_triangles):
        if keep is not None and not keep(k):
            continue
        t = np.array([uv[i].uv[:] for i in tri.loops]) * size - 0.5
        x0, y0 = np.maximum(np.floor(t.min(0)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(t.max(0)).astype(int), size - 1)
        gy, gx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        a, b, d = t
        den = (b[1] - d[1]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[1] - d[1])
        if abs(den) < 1e-12:
            continue
        w0 = ((b[1] - d[1]) * (gx - d[0]) + (d[0] - b[0]) * (gy - d[1])) / den
        w1 = ((d[1] - a[1]) * (gx - d[0]) + (a[0] - d[0]) * (gy - d[1])) / den
        inside = (w0 >= -0.05) & (w1 >= -0.05) & (1 - w0 - w1 >= -0.05)
        mask[gy[inside], gx[inside]] = True
    return mask


def clean_rubber(img):
    """Tripo smears body paint onto the tire tread (bavarian: blue tires, 2026-11-22). Rubber faces (outside RUBBER_FROM of the
    tire radius; the rim ends inside) and the empty gutter around them turn neutral graphite."""
    size = img.size[0]
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(size, size, 4)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    used = np.zeros((size, size), bool)
    rubber = np.zeros((size, size), bool)
    for o in meshes:
        used |= uv_cover(o, size)
        if not o.name.startswith('tire_'):
            continue
        co = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices])
        lo, hi = co.min(0), co.max(0)
        c, r = (lo + hi) / 2, (hi[2] - lo[2]) / 2
        o.data.calc_loop_triangles()
        tris = o.data.loop_triangles
        rad = [np.hypot(*(co[list(t.vertices)].mean(0) - c)[1:]) / r for t in tris]
        rubber |= uv_cover(o, size, lambda k: rad[k] >= RUBBER_FROM)
    for _ in range(GUTTER):
        grow = np.zeros_like(rubber)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            grow |= np.roll(rubber, (dy, dx), (0, 1))
        rubber |= grow & ~used
    rgb = px[rubber, :3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    grey = np.where((mx - mn) / np.maximum(mx, 1e-4) > 0.25, RUBBER, np.minimum(rgb.mean(-1), RUBBER_MAX))
    px[rubber, :3] = grey[:, None]
    img.pixels.foreach_set(px.ravel())
    img.update()
    print('rubber texels', int(rubber.sum()), 'painted', int(((mx - mn) / np.maximum(mx, 1e-4) > 0.25).sum()))


def base_image(obj):
    """The image feeding Base Color: Tripo exports with normal and roughness maps sort those first by name."""
    nodes = obj.data.materials[0].node_tree.nodes
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    stack = [l.from_node for l in bsdf.inputs['Base Color'].links]
    while stack:
        n = stack.pop()
        if n.type == 'TEX_IMAGE':
            return n.image
        stack += [l.from_node for i in n.inputs for l in i.links]
    return next(iter(bpy.data.images))


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    flags = {a for a in args if a.startswith('--')}
    args = [a for a in args if not a.startswith('--')]
    src, kind = args[:2]
    paint_hex = args[2] if len(args) > 2 else None
    out = os.path.join(ROOT, 'public', 'assets', 'cars', kind, 'model.glb')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.data.materials]
    if len(meshes) != 1:
        raise SystemExit(f'expected one textured mesh, found {len(meshes)}')
    body = meshes[0]
    for mod in list(body.modifiers):
        body.modifiers.remove(mod)
    world = body.matrix_world.copy()
    body.parent = None
    body.matrix_world = world
    for o in list(bpy.context.scene.objects):
        if o is not body:
            bpy.data.objects.remove(o, do_unlink=True)
    body.vertex_groups.clear()
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for img in bpy.data.images:
        if img.size[0] > TEX:
            img.scale(TEX, TEX)
    base = base_image(body)
    delight(body, base, paint_hex)
    for mat in bpy.data.materials:
        mat.use_backface_culling = False
    if kind == 'moto':
        split_moto(body)
    elif '--wheels' in flags:
        split_wheels(body)
        clean_rubber(base)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(out), export_format='GLB', export_yup=True, use_selection=True,
                              export_skins=False, export_animations=False,
                              export_image_format='JPEG', export_jpeg_quality=92)


if __name__ == '__main__':
    main()
