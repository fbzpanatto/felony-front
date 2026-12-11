# Adds a per-texel finish map to an installed GLB, read from the base colour: paint, dark plastic and light metal.
# R = clearcoat (paint only), G = roughness, B = metalness, exported as glTF metallicRoughness + KHR_materials_clearcoat.
# With a crease angle, body edges sharper than it get hard normals so panel breaks catch light like the procedural rigs.
# blender -b --python tools/glb-bench/finish_map.py -- <installed model.glb> [crease degrees] [nometal]
import bpy, sys, math
import numpy as np
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from install_tripo import base_image  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
path = args[0]
CREASE = float(args[1]) if len(args) > 1 else 0
# Grey paint shades through the metal band and turned the body into mottled metal patches (hatch).
NO_METAL = 'nometal' in args[2:]
SIZE = 2048
# (roughness, metalness, clearcoat) per class.
PAINT = (0.42, 0.1, 1.0)
METAL = (0.3, 0.6, 0.0)
PLASTIC = (0.8, 0.0, 0.0)

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)

def blur(a, passes=2):
    for _ in range(passes):
        a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0)) / 3
        a = (a + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 3
    return a

bpy.ops.wm.read_factory_settings(use_empty=True)
# Vertices split at UV seams must be merged first or the seams turn into hard edges too.
bpy.ops.import_scene.gltf(filepath=path, merge_vertices=CREASE > 0)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
# Cars keep their paint on 'body'; the motorcycle is split into moto_* parts sharing one material.
body = next((o for o in meshes if o.name in ('body', 'moto_body')), meshes[0])
if CREASE:
    bpy.context.view_layer.objects.active = body
    for o in bpy.data.objects:
        o.select_set(o in meshes)
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(CREASE), keep_sharp_edges=False)
mat = body.active_material
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
base = base_image(body)
base_tex = next(n for n in nodes if n.type == 'TEX_IMAGE' and n.image == base)

small = base.copy()
small.scale(SIZE, SIZE)
px = np.empty(SIZE * SIZE * 4, np.float32)
small.pixels.foreach_get(px)
bpy.data.images.remove(small)
rgb = px.reshape(SIZE, SIZE, 4)[..., :3]
hi, lo = rgb.max(2), rgb.min(2)
neutral = 1 - smooth(0.06, 0.14, hi - lo)
# Light neutral is painted stripes and decals, not chrome: kaido stripe texels shade down to 0.7 and turned to dark metal.
metal = neutral * smooth(0.42, 0.52, hi) * (1 - smooth(0.6, 0.68, hi)) * (0 if NO_METAL else 1)
plastic = neutral * (1 - smooth(0.32, 0.45, hi))
paint = np.clip(1 - metal - plastic, 0, 1)
w = [blur(c) for c in (paint, metal, plastic)]
rough, metallic, coat = (sum(wc * cls[i] for wc, cls in zip(w, (PAINT, METAL, PLASTIC))) for i in range(3))
print('FINISH paint %.2f metal %.2f plastic %.2f' % tuple(float(c.mean()) for c in w))

out = np.ones((SIZE, SIZE, 4), np.float32)
out[..., 0], out[..., 1], out[..., 2] = coat, rough, metallic
img = bpy.data.images.new('finish_map', SIZE, SIZE, alpha=False, float_buffer=False)
img.colorspace_settings.name = 'Non-Color'
img.pixels.foreach_set(out.ravel())
img.pack()

tex = nodes.new('ShaderNodeTexImage')
tex.image = img
tex.interpolation = 'Linear'
uv = base_tex.inputs['Vector'].links
if uv:
    links.new(uv[0].from_socket, tex.inputs['Vector'])
sep = nodes.new('ShaderNodeSeparateColor')
links.new(tex.outputs['Color'], sep.inputs['Color'])
links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
links.new(sep.outputs['Red'], bsdf.inputs['Coat Weight'])
bsdf.inputs['Coat Roughness'].default_value = 0.08
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=92, export_skins=False, export_animations=False)
