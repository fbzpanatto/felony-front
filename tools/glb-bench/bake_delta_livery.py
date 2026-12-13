"""blender -b --python tools/glb-bench/bake_delta_livery.py -- <delta model.glb> <out.jpg>"""
import subprocess
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bake_apex_livery import pixels
from bake_livery import GRAPHITE, RES, arch_liner, hue_gap, pad, rasterize
from install_tripo import base_image, paint_reference

WHITE = (0.88, 0.896, 0.91)
NAVY = (0.035, 0.115, 0.235)
RED = (0.89, 0.055, 0.035)
ORANGE = (1, 0.39, 0.015)


def lettering(word):
    with tempfile.TemporaryDirectory() as folder:
        svg = Path(folder) / 'mark.svg'
        png = svg.with_suffix('.png')
        svg.write_text(f'''<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="200">
          <text x="50" y="160" font-family="Arial Black" font-size="158" letter-spacing="-5"
                transform="skewX(-12)">{word}</text></svg>''')
        subprocess.run(['gdk-pixbuf-thumbnailer', '-s', '1440', str(svg), str(png)], check=True)
        mask = pixels(bpy.data.images.load(str(png)))[::-1, :, 3]
        rows, cols = np.where(mask > 0.5)
        return mask[rows.min():rows.max()+1, cols.min():cols.max()+1]


def design(points, wing):
    x, y, z = points.T * 1000
    side = np.abs(x) > 170
    colours = np.tile(np.array(WHITE, np.float32), (len(x), 1))
    orange = (y > 70) & ((y - 252)**2 + (z - 212)**2 < 153**2) & side
    colours[orange & (z < 180)] = RED
    colours[orange & (z >= 180)] = ORANGE
    belt = 186 + np.maximum(-y - 175, 0) * 0.10
    colours[side & (z > belt - 34) & (z < belt + 33)] = NAVY
    colours[(y < -396) & (z > 191)] = NAVY
    colours[side & (y > 387) & (z < 157) & (np.abs(x) > 205)] = RED
    colours[wing] = NAVY

    def mark(mask, u, v, width, height, ink, region):
        selected = region & (np.abs(u) < width/2) & (np.abs(v) < height/2)
        row = ((0.5 - v[selected]/height) * mask.shape[0]).astype(int)
        col = ((0.5 + u[selected]/width) * mask.shape[1]).astype(int)
        colours[selected] += mask[row, col, None] * (ink - colours[selected])

    main = lettering('REPSOLTO')
    tyres = lettering('MICHELOU')
    mark(main, np.sign(x)*(y-22), z-belt, 301, 42, WHITE, side)
    mark(main, x, y+439, 326, 53, WHITE, z > 196)
    mark(main, -x, y-363, 264, 43, WHITE, wing & (z > 374))
    mark(main, -x, z-367, 151, 16, WHITE, wing & (y > 412))
    mark(tyres, np.sign(x)*(y+307), z-belt, 120, 19, WHITE, side)
    mark(lettering('VOLT'), np.sign(x)*(y+126), z-95, 69, 17, RED, side)
    mark(tyres, np.sign(x)*(y+126), z-118, 100, 16, NAVY, side)
    mark(tyres, -np.sign(x)*(np.abs(x)-111), z-111, 144, 21, NAVY, y > 435)
    hood = (z > 225) & (y < -215)
    colours[hood & ((x-56)**2 + (y+273)**2 < 29**2)] = ORANGE
    mark(lettering('TOPA'), x, y+319, 183, 49, (0.01, 0.54, 0.27), hood)
    roof = (z > 360) & (np.abs(x) < 140)
    colours[roof & (np.abs(y-91) < 96) & (np.abs(x) < 86)] = NAVY
    mark(lettering('7'), x, y-91, 106, 144, WHITE, roof)
    return colours


def main():
    src, out = sys.argv[sys.argv.index('--') + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    body = bpy.data.objects['body']
    image = base_image(body)
    image.scale(RES, RES)
    atlas = pixels(image)
    ref = paint_reference(body, atlas)
    ys, xs, points, normals, _ = rasterize(body, RES)
    rgb = atlas[ys, xs, :3]
    paint = (hue_gap(rgb, ref) < 29) & (np.ptp(rgb, axis=1) > rgb.max(axis=1)*0.21)
    _, y, z = points.T
    wing = (y > 0.295) & (z > 0.354) & ((z > 0.375) | (y > 0.329))
    covered = np.zeros((RES, RES), bool)
    covered[ys, xs] = True
    hubs = []
    for wheel in (o for o in bpy.context.scene.objects if o.name.startswith('tire_')):
        wy, wx, _, _, vertices = rasterize(wheel, RES)
        covered[wy, wx] = True
        center = (vertices.max(0) + vertices.min(0)) / 2
        hubs.append((center[1], center[2], np.ptp(vertices[:, 2])/2))
    liner = arch_liner(points, normals, hubs)
    shade = np.minimum(rgb.mean(1)/ref.mean(), 1.10)
    shade[wing] = 1
    colours = design(points, wing)
    colours[liner] = GRAPHITE
    selected = paint | wing | liner
    atlas[ys[selected], xs[selected], :3] = np.clip(colours[selected] * shade[selected, None], 0, 1)
    pad(atlas[..., :3], covered)
    result = bpy.data.images.new('Delta Rally', RES, RES, alpha=False)
    result.pixels.foreach_set(atlas.ravel())
    result.filepath_raw = str(Path(out).resolve())
    result.file_format = 'JPEG'
    result.save(quality=97)


if __name__ == '__main__':
    main()
