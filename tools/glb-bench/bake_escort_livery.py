"""blender -b --python tools/glb-bench/bake_escort_livery.py -- <escort model.glb> <out.jpg>"""
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bake_apex_livery import pixels
from bake_delta_livery import lettering
from bake_livery import RES, pad, rasterize
from install_tripo import base_image

WHITE = (0.925, 0.93, 0.94)
INK = (0.045, 0.048, 0.06)
NAVY = (0.025, 0.095, 0.225)
SKY = (0.18, 0.65, 0.96)
RED = (0.91, 0.055, 0.075)


def wrap(points, rgb):
    x, y, z = points.T * 1000
    a = np.abs(x)
    side = a > 187
    belt = (a > 188) & (y > -351) & (y < 380) & (np.abs(z-219-y*0.036) < 24)
    indicator = (np.abs(y+175) < 14) & (np.abs(z-224) < 11) & (rgb[:, 1] > rgb[:, 2])
    original = ((a < 61) | (belt & ~indicator)) & (np.ptp(rgb, axis=1) > 0.092)
    paint = (rgb.min(1) > 0.48) & (np.ptp(rgb, axis=1) < 0.115)
    paint &= ~((y < -410) & (z < 210) & (z > 167) & (a > 84))
    colour = np.tile(np.array(WHITE, np.float32), (len(x), 1))

    def stripes(d, width, region):
        for edge, ink in [(4, NAVY), (3, SKY), (2, NAVY), (1, SKY)]:
            colour[region & (d < width*edge)] = ink
        colour[region & (d < 0)] = RED

    # The outer ribbon runs from the roof rail down the C-pillar and around the arch.
    pillar = y + 0.65*(z-292)
    radius = np.hypot(np.maximum(pillar-312, 0), np.maximum(292-z, 0))
    arch = np.hypot(y-304, z-99)
    outer = 424-y + np.maximum(173-z, 0)*0.86 - np.maximum(218-a, 0)*0.74
    inner = radius - 64 - 29*np.clip((309-y)/94, 0, 1)**2
    clearance = 144-arch+np.maximum(y-250, 0)*0.88+np.maximum(z-234, 0)*1.65
    inner = np.minimum(inner, clearance) - np.maximum(26-np.abs(inner-clearance), 0)**2/104
    lip = arch - 123
    rear = (a > 123) & (y > 140) & (z < 412) & ((z < 343) | (y < 352))
    d = np.maximum.reduce([-inner, -lip, -outer])
    stripes(d, 4.1, rear & ((z > 171) | (y < 304)) & (z > 68))
    stripes(np.abs(y-422-(171-z)*0.76)+1, 4.1, rear & (y > 304) & (z <= 171))
    rail = (z >= 412) & (y > -65) & (y < 310)
    stripes(133-a+np.maximum(120-y, 0)**2/950, 4.5, rail & (a < 155))
    bumper = (y > 451) & (z < 170)
    stripes(a-14, 5, bumper)
    front = (y < -180) & (z > 117) & (a > 75)
    # Unfold the bonnet and fender about the shoulder.
    u = a - 210 + 1.16*(255-z) - 0.25*np.maximum(-y-300, 0)
    line = u - 9 + np.maximum(-y-265, 0)**2/340 - np.maximum(y+265, 0)**2/110
    stripes(np.abs(line)-10, 4.8, front & (z > 182))

    def text(word, u, v, w, h, ink, area):
        mask = lettering(word)
        take = area & (np.abs(u) < w/2) & (np.abs(v) < h/2)
        row = ((0.5-v[take]/h)*mask.shape[0]).astype(int)
        col = ((0.5+u[take]/w)*mask.shape[1]).astype(int)
        colour[take] += mask[row, col, None]*(ink-colour[take])

    def badge(u, v, size, area):
        u, v = u/size, v/size
        colour[area & (u*u+v*v < 0.31**2)] = RED
        colour[area & (np.abs(u) < 0.5) & (np.abs(v) < 0.135)] = INK
        text('MARTINHO', u, v, 0.915, 0.165, WHITE, area)

    flank = np.sign(x)
    text('MERCURVO', flank*(y-212), z-248, 126, 18, INK, side)
    text('VAU RS', flank*(y-19), z-242, 115, 24, INK, side)
    badge(flank*(y-21), z-169, 137, side)
    panel = np.maximum(np.abs(y+108)/47, np.abs(z-172)/74)
    colour[side & (panel < 1) & (panel > 0.94)] = INK
    text('RALLY', flank*(y+108), z-226, 75, 15, RED, side)
    text('4', flank*(y+108), z-166, 62, 82, INK, side)
    text('VOLTZ', flank*(y+108), z-113, 69, 13, NAVY, side)
    badge(x, y+323, 157, (z > 210) & (y < -205))
    text('VAU', -x, z-275, 65, 16, NAVY, y > 419)
    shade = np.minimum(rgb.mean(1)/0.9, 1.055)
    shade[original] = 1
    active = paint | original
    rgb[active] = colour[active]*shade[active, None]
    return rgb


def main():
    src, out = sys.argv[sys.argv.index('--') + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    body = bpy.data.objects['body']
    image = base_image(body)
    image.scale(RES, RES)
    atlas = pixels(image)
    ys, xs, points, _, _ = rasterize(body, RES)
    atlas[ys, xs, :3] = wrap(points, atlas[ys, xs, :3])
    covered = np.zeros((RES, RES), bool)
    covered[ys, xs] = True
    for wheel in (o for o in bpy.context.scene.objects if o.name.startswith('tire_')):
        wy, wx, *_ = rasterize(wheel, RES)
        covered[wy, wx] = True
    pad(atlas[..., :3], covered)
    result = bpy.data.images.new('Vau Rally RS', RES, RES, alpha=False)
    result.pixels.foreach_set(atlas.ravel())
    result.filepath_raw = str(Path(out).resolve())
    result.file_format = 'JPEG'
    result.save(quality=96)


if __name__ == '__main__':
    main()
