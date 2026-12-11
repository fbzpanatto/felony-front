"""blender -b --python delight_installed.py -- <installed model.glb> [paint rrggbb]: divide the baked light out of an installed GLB in place.

For GLBs installed before the delight step (multi-part body + named tires included); every object and name is kept.
"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from install_tripo import delight  # noqa: E402


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    path = os.path.abspath(args[0])
    paint_hex = args[1] if len(args) > 1 else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    images = [i for i in bpy.data.images if i.size[0] >= 1024]
    if len(images) != 1:
        raise SystemExit(f'expected one body texture, found {len(images)}')
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    body = max(meshes, key=lambda o: len(o.data.polygons))
    delight(body, images[0], paint_hex)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True,
                              export_skins=False, export_animations=False,
                              export_image_format='JPEG', export_jpeg_quality=92)


main()
