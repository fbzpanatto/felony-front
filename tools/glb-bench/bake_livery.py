"""blender -b --python bake_livery.py -- <installed model.glb> <out.jpg>: bake the Bavarian silver/blue livery over the factory paint.

Every paint texel is mapped back to its 3D point on the body, so the graphics are drawn in car space and stay continuous across UV seams.
Blender axes: -Y is the nose, Z is up.
"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from install_tripo import paint_reference  # noqa: E402

RES = 2048
SILVER = np.array([0.64, 0.66, 0.69])
BLUE = np.array([0.075, 0.225, 0.51])
GRAPHITE = np.array([0.11, 0.115, 0.12])
ARCH_REACH = 1.35
SHADE = (0.0, 1.15)


def design(p):
    """Project the paired side graphics, bonnet, roof and boot in body space."""
    width, forward, height = np.abs(p[:, 0]), -p[:, 1], p[:, 2]
    # Longitudinal limits follow the side elevation, with the stripe wrapping onto the sill.
    heights = [0.018, 0.057, 0.067, 0.079, 0.128, 0.185, 0.225, 0.244]
    stripe_back = np.interp(height, heights, [-0.005, -0.015, -0.022, -0.035, -0.089, -0.149, -0.204, -0.248])
    stripe_front = np.interp(height, heights, [0.109, 0.109, 0.107, 0.099, 0.018, -0.077, -0.168, -0.248])
    diagonal = (forward > stripe_back) & (forward < stripe_front)
    door_tip = np.interp(height, [0.02, 0.081, 0.106, 0.12, 0.133, 0.224, 0.237],
                         [0.196, 0.196, 0.191, 0.183, 0.16, -0.061, -0.108])
    arch_front = np.interp(height, [0.02, 0.105, 0.15, 0.185, 0.211, 0.235],
                           [0.389, 0.396, 0.387, 0.368, 0.336, 0.289])
    front_fender = (forward > door_tip) & (forward < arch_front)
    rear_edge = np.interp(height, [0.02, 0.096, 0.14, 0.18, 0.206, 0.224, 0.246, 0.272],
                          [-0.178, -0.178, -0.187, -0.209, -0.239, -0.281, -0.357, -0.43])
    belt = np.interp(forward, [-0.49, -0.28, -0.12, 0.09, 0.31, 0.40],
                     [0.247, 0.25, 0.238, 0.232, 0.216, 0.185])
    flank = (height < belt) & (width > 0.181) & (diagonal | front_fender)

    hood_edge = np.interp(forward, [0.13, 0.34, 0.49], [0.165, 0.13, 0.083])
    # A rounded silver inset ends before the grilles, leaving a solid blue bridge at the nose.
    inset = np.maximum(width - np.interp(forward, [0.13, 0.37], [0.085, 0.047]), 0)
    silver_inset = np.hypot(inset, np.maximum(forward - 0.362, 0)) < 0.019
    hood_lip = np.interp(width, [0, 0.095, 0.17], [0.164, 0.167, 0.19])
    hood = (forward > 0.13) & (height > hood_lip) & (width < hood_edge) & ~silver_inset
    roof = (height > 0.309) & (forward > -0.275) & (forward < 0.065) & (width < 0.119)
    boot = (forward < rear_edge) & (height < 0.28) & (
        (width > np.interp(height, [0.151, 0.245], [0.093, 0.134])) | ((height < 0.151) & (forward < -0.39)))
    return flank | hood | roof | boot


def hue(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = np.maximum(mx - mn, 1e-6)
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4))
    return h * 60


def hue_gap(rgb, ref):
    return np.abs((hue(rgb) - hue(ref[None, :])[0] + 180) % 360 - 180)


def arch_liner(p, n, hubs):
    """Wheel-arch liners are painted body colour by Tripo; inside the arch radius, not facing out and facing the hub they stay graphite."""
    inner = np.abs(n[:, 0]) < 0.7
    near = np.zeros(len(p), bool)
    for hy, hz, r in hubs:
        dy, dz = p[:, 1] - hy, p[:, 2] - hz
        near |= (np.hypot(dy, dz) < r * ARCH_REACH) & (n[:, 1] * dy + n[:, 2] * dz < 0)
    return inner & near


def rasterize(obj, res):
    me = obj.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    mw = obj.matrix_world
    co = np.array([(mw @ v.co)[:] for v in me.vertices])
    ys, xs, ps, ns = [], [], [], []
    for tri in me.loop_triangles:
        t = np.array([uv[i].uv[:] for i in tri.loops]) * res - 0.5
        x0, y0 = np.maximum(np.floor(t.min(0)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(t.max(0)).astype(int), res - 1)
        gy, gx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        a, b, d = t
        den = (b[1] - d[1]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[1] - d[1])
        if abs(den) < 1e-12:
            continue
        w0 = ((b[1] - d[1]) * (gx - d[0]) + (d[0] - b[0]) * (gy - d[1])) / den
        w1 = ((d[1] - a[1]) * (gx - d[0]) + (a[0] - d[0]) * (gy - d[1])) / den
        w2 = 1 - w0 - w1
        inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        if not inside.any():
            continue
        v = co[list(tri.vertices)]
        w = np.stack([w0[inside], w1[inside], w2[inside]], -1)
        ys.append(gy[inside])
        xs.append(gx[inside])
        ps.append(w @ v)
        ns.append(np.repeat([(mw.to_3x3() @ tri.normal).normalized()[:]], inside.sum(), 0))
    return np.concatenate(ys), np.concatenate(xs), np.concatenate(ps), np.concatenate(ns), co


def pad(px, covered, steps=8):
    for _ in range(steps):
        acc = np.zeros_like(px)
        cnt = np.zeros(covered.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += np.roll(px * covered[..., None], (dy, dx), (0, 1))
            cnt += np.roll(covered, (dy, dx), (0, 1))
        grow = ~covered & (cnt > 0)
        px[grow] = acc[grow] / cnt[grow][:, None]
        covered = covered | grow


def main():
    src, out = sys.argv[sys.argv.index('--') + 1:][:2]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    body = max((o for o in bpy.context.scene.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
    shader = next(n for n in body.active_material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    img = shader.inputs['Base Color'].links[0].from_node.image
    img.scale(RES, RES)
    px = np.empty(RES * RES * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(RES, RES, 4)
    ref = paint_reference(body, px)
    ys, xs, ps, ns, _ = rasterize(body, RES)
    rgb = px[ys, xs, :3]
    shade = rgb.mean(-1) / ref.mean()
    mx, mn = rgb.max(-1), rgb.min(-1)
    # Hue, not chroma distance: dark seam texels and edge blends of the old paint must turn too, or they stay as blue specks.
    paint = (mx > 0.05) & ((mx - mn) / np.maximum(mx, 1e-4) > 0.25) & (hue_gap(rgb, ref) < 25)
    blue = design(ps)
    if not (paint & blue).any() or not (paint & ~blue).any():
        raise ValueError('Both livery colours must reach the body paint')
    hubs = []
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and o.name.startswith('tire_'):
            box = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices])
            lo, hi = box.min(0), box.max(0)
            hubs.append(((lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, (hi[2] - lo[2]) / 2))
    liner = arch_liner(ps, ns, hubs)
    k = np.clip(shade, *SHADE)[:, None]
    colour = np.where(liner[:, None], GRAPHITE, np.where(blue[:, None], BLUE, SILVER)) * k
    px[ys[paint], xs[paint], :3] = np.clip(colour[paint], 0, 1)
    dark = liner & ~paint
    px[ys[dark], xs[dark], :3] = GRAPHITE * np.minimum(rgb[dark].mean(-1, keepdims=True) / ref.mean(), SHADE[1])
    covered = np.zeros((RES, RES), bool)
    covered[ys, xs] = True
    rgb_all = px[..., :3].copy()
    for wheel in (o for o in bpy.context.scene.objects if o.name.startswith('tire_')):
        wy, wx, *_ = rasterize(wheel, RES)
        covered[wy, wx] = True
    pad(rgb_all, covered)
    px[..., :3] = rgb_all
    out_img = bpy.data.images.new('livery', RES, RES)
    out_img.pixels.foreach_set(px.ravel())
    out_img.filepath_raw = os.path.abspath(out)
    out_img.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 92
    out_img.save()
    print('livery paint texels', int(paint.sum()), 'blue', int((paint & blue).sum()), 'liner', int((paint & liner).sum()), 'hubs', len(hubs))


if __name__ == '__main__':
    main()
