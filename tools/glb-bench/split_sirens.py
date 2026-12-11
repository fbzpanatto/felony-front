"""Split a light bar baked into a single-mesh GLB body into siren_red / siren_blue (GlbConfig.sirens) and lightbar (the rest of the bar).

blender -b --python tools/glb-bench/split_sirens.py -- public/assets/cars/<type>/model.glb <bar min z>
Only body triangles fully above <bar min z> are considered; each goes by its centroid texel colour.
"""
import os
import sys

import bmesh
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from install_tripo import base_image  # noqa: E402


def main():
    path, zmin = sys.argv[sys.argv.index('--') + 1:][:2]
    zmin = float(zmin)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    body = bpy.data.objects['body']
    img = base_image(body)
    res = img.size[0]
    px = np.array(img.pixels[:], np.float32).reshape(res, res, 4)
    me = body.data
    uv = me.uv_layers.active.data
    groups = {'siren_red': [], 'siren_blue': [], 'lightbar': []}
    for poly in me.polygons:
        if min(me.vertices[v].co.z for v in poly.vertices) < zmin:
            continue
        u = np.mean([uv[i].uv[:] for i in poly.loop_indices], 0)
        r, g, b = px[min(int(u[1] * res), res - 1), min(int(u[0] * res), res - 1), :3]
        if r > 0.3 and r > 2 * g and r > 1.5 * b:
            groups['siren_red'].append(poly.index)
        elif b > r + 0.2 and b > g + 0.2:
            groups['siren_blue'].append(poly.index)
        else:
            groups['lightbar'].append(poly.index)
    taken = {i for ix in groups.values() for i in ix}
    for name, ix in groups.items():
        if not ix:
            raise SystemExit(f'no {name} faces above z {zmin}')
        part = body.copy()
        part.data = me.copy()
        part.name = name
        bpy.context.scene.collection.objects.link(part)
        bm = bmesh.new()
        bm.from_mesh(part.data)
        bm.faces.ensure_lookup_table()
        keep = set(ix)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context='FACES')
        bm.to_mesh(part.data)
        bm.free()
        print('split', name, len(ix))
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in taken], context='FACES')
    bm.to_mesh(me)
    bm.free()
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(path), export_format='GLB', export_yup=True,
                              export_skins=False, export_animations=False,
                              export_image_format='JPEG', export_jpeg_quality=92)


if __name__ == '__main__':
    main()
