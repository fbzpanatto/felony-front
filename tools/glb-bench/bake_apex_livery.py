"""blender -b --python bake_apex_livery.py -- <apex model.glb> <out.jpg>"""
import subprocess
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bake_livery import RES, pad, rasterize
from install_tripo import base_image


def pixels(image):
    width, height = image.size
    data = np.empty((height, width, 4), np.float32)
    image.pixels.foreach_get(data.ravel())
    return data


def side_colours(body_points):
    with tempfile.TemporaryDirectory() as tmp:
        png = str(Path(tmp) / 'flank.png')
        subprocess.run(['gdk-pixbuf-thumbnailer', '-s', '1720',
                        str(Path(__file__).with_name('apex-rotary.svg')), png], check=True)
        image = bpy.data.images.load(png)
        image.colorspace_settings.name = 'Non-Color'
        art = pixels(image)[::-1, :, :3]
    x, depth, height = body_points.T
    u = 206 + (0.295 - depth) * 741
    v = 454 - height * 592
    pillar = v < 315
    u -= np.clip((177 - u) * 0.22, 0, 22)
    # Lettering reads forwards on both flanks while the rocket always points towards the nose.
    for left, right, top, bottom in [(234, 260, 295, 314), (330, 461, 407, 423)]:
        flip = (x > 0) & (u > left) & (u < right) & (v > top) & (v < bottom)
        u[flip] = left + right - u[flip]
    u = np.clip((u * 2).astype(int), 0, art.shape[1] - 1)
    v = np.clip(((v - 272) * 2).astype(int), 0, art.shape[0] - 1)
    # Let the rear streaks roll off the shoulder before reaching the horizontal deck.
    inner_edge = np.where(pillar, 0.145, 0.181)
    coverage = np.clip((np.abs(x) - inner_edge) / 0.037, 0, 1)
    return art[0, 0] + coverage[:, None] * (art[v, u] - art[0, 0])


def main():
    src, out = sys.argv[sys.argv.index('--') + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    body = bpy.data.objects['body']
    base = base_image(body)
    base.scale(RES, RES)
    atlas = pixels(base)
    ys, xs, points, _, _ = rasterize(body, RES)
    original = atlas[ys, xs, :3]
    luminance = original.mean(axis=1)
    # Silver bodywork carries a cool tint. Protect glass, the red rear lenses and the amber indicators.
    weight = np.clip((luminance - 0.23) / 0.20, 0, 1) * np.clip((0.14 - np.ptp(original, axis=1)) / 0.075, 0, 1)
    x, depth, height = points.T
    exhaust = (depth > 0.43) & (height < 0.075) & (np.abs(x) > 0.13)
    weight[exhaust] = 0
    colours = side_colours(points)
    artwork = (colours[:, 1] > 0.45) & (weight > 0.9)
    if not all(np.any(artwork & (x * side > 0.185)) for side in (-1, 1)):
        raise ValueError('Side graphic missing from a flank')
    coloured = colours * np.minimum(luminance / 0.79, 1.18)[:, None]
    atlas[ys, xs, :3] = np.clip(original + weight[:, None] * (coloured - original), 0, 1)
    covered = np.zeros((RES, RES), bool)
    covered[ys, xs] = True
    for wheel in (o for o in bpy.context.scene.objects if o.name.startswith('tire_')):
        wy, wx, *_ = rasterize(wheel, RES)
        covered[wy, wx] = True
    pad(atlas[..., :3], covered)
    image = bpy.data.images.new('Apex Rotary', RES, RES, alpha=False)
    image.pixels.foreach_set(atlas.ravel())
    image.filepath_raw = str(Path(out).resolve())
    image.file_format = 'JPEG'
    image.save(quality=96)


if __name__ == '__main__':
    main()
