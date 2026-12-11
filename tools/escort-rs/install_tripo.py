"""blender -b --python install_tripo.py -- <tripo.glb>: texture 8K -> 4K, double sided, write the game GLB.

The mesh stays single, like the taxi: glbRigModule's cutWheels drops Tripo's baked tires and the
procedural round wheels (stylized/escort/wheel.ts) take their place.
"""
import os
import sys

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'cars', 'escort', 'model.glb')
TEX = 4096
# Rear bumper top band (Tripo units, Blender axes: -Y is the nose, Z is up).
BAND = (0.12, 0.175)
REAR_END = 0.44
# Art direction range (docs/art-direction.md): paint lightness up to ~0.8, graphite instead of pure black.
TONE = (0.06, 0.80)
# Roughness per surface read from the albedo (finish.ts ladder): grey glass, graphite trim, the rest paint.
GLASS_ROUGH, TRIM_ROUGH, PAINT_ROUGH = 0.3, 0.8, 0.6
ROUGH_TEX = 1024


def triangle_texels(t, w, h):
    t = t * [w, h] - 0.5
    x0, y0 = np.maximum(np.floor(t.min(0)).astype(int), 0)
    x1, y1 = np.minimum(np.ceil(t.max(0)).astype(int), [w - 1, h - 1])
    gy, gx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
    a, b, d = t
    den = (b[1] - d[1]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[1] - d[1])
    if abs(den) < 1e-9:
        return gy[:0], gx[:0]
    w0 = ((b[1] - d[1]) * (gx - d[0]) + (d[0] - b[0]) * (gy - d[1])) / den
    w1 = ((d[1] - a[1]) * (gx - d[0]) + (a[0] - d[0]) * (gy - d[1])) / den
    inside = (w0 >= -0.05) & (w1 >= -0.05) & (1 - w0 - w1 >= -0.05)
    return gy[inside], gx[inside]


def pad_gutters(px, covered, steps=24):
    """Grow every UV island into the empty gutters so mipmaps never pull in Tripo's leftover smears."""
    rgb = px[..., :3]
    for _ in range(steps):
        acc = np.zeros_like(rgb)
        cnt = np.zeros(covered.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += np.roll(rgb * covered[..., None], (dy, dx), (0, 1))
            cnt += np.roll(covered, (dy, dx), (0, 1))
        grow = ~covered & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow][:, None]
        covered = covered | grow


def despeckle_bumpers(obj, img):
    """Tripo smears the white panel edge into the navy top of the rear bumper: paint those texels navy."""
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    me = obj.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    co = np.array([v.co[:] for v in me.vertices])
    band = []
    for tri in me.loop_triangles:
        c = co[list(tri.vertices)].mean(0)
        if c[1] > REAR_END and BAND[0] < c[2] < BAND[1]:
            band.append(triangle_texels(np.array([uv[i].uv[:] for i in tri.loops]), w, h))
    ys = np.concatenate([b[0] for b in band])
    xs = np.concatenate([b[1] for b in band])
    rgb = px[ys, xs, :3]
    navy = np.median(rgb, 0)
    light = (rgb.mean(1) > navy.mean() + 0.05) & (rgb[:, 0] < rgb[:, 1] + 0.15)
    px[ys[light], xs[light], :3] = navy
    fixed = int(light.sum())
    covered = np.zeros((h, w), bool)
    for tri in me.loop_triangles:
        ty, tx = triangle_texels(np.array([uv[i].uv[:] for i in tri.loops]), w, h)
        covered[ty, tx] = True
    pad_gutters(px, covered)
    px[..., :3] = TONE[0] + px[..., :3] * (TONE[1] - TONE[0])
    img.pixels.foreach_set(px.ravel())
    print('despeckled texels', fixed)


def roughness_map(img):
    """Grey low-saturation texels are glass, near-black ones trim; glTF reads roughness from G."""
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    step = w // ROUGH_TEX
    rgb = px.reshape(h, w, 4)[::step, ::step, :3]
    lum = rgb.mean(2)
    sat = rgb.max(2) - rgb.min(2)
    rough = np.full(lum.shape, PAINT_ROUGH, np.float32)
    rough[(lum > 0.17) & (lum < 0.42) & (sat < 0.06)] = GLASS_ROUGH
    rough[lum <= 0.17] = TRIM_ROUGH
    out = np.zeros(rough.shape + (4,), np.float32)
    out[..., 1] = rough
    out[..., 3] = 1
    rimg = bpy.data.images.new('escort_roughness', rough.shape[1], rough.shape[0])
    rimg.colorspace_settings.name = 'Non-Color'
    rimg.pixels.foreach_set(out.ravel())
    rimg.pack()
    return rimg


def wire_roughness(mat, rimg):
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = rimg
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])


def main():
    src = sys.argv[sys.argv.index('--') + 1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    for img in bpy.data.images:
        if img.size[0] > TEX:
            img.scale(TEX, TEX)
    body = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    despeckle_bumpers(body, next(iter(bpy.data.images)))
    rimg = roughness_map(next(i for i in bpy.data.images if i.name != 'escort_roughness'))
    for mat in bpy.data.materials:
        mat.use_backface_culling = False
        wire_roughness(mat, rimg)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(OUT), export_format='GLB', export_yup=True,
                              export_image_format='JPEG', export_jpeg_quality=92)


main()
