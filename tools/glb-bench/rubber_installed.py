"""blender -b --python rubber_installed.py -- <installed model.glb>: repaint the tire rubber of an installed GLB with named tire_* meshes, in place."""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from install_tripo import clean_rubber  # noqa: E402


def main():
    path = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    images = [i for i in bpy.data.images if i.size[0] >= 1024]
    if len(images) != 1:
        raise SystemExit(f'expected one body texture, found {len(images)}')
    clean_rubber(images[0])
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True,
                              export_skins=False, export_animations=False,
                              export_image_format='JPEG', export_jpeg_quality=92)


if __name__ == '__main__':
    main()
