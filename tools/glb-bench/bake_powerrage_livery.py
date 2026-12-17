"""Bake the Power Rage graphics on the installed blue shell."""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_livery import arch_liner, hue_gap, pad, rasterize
from install_tripo import base_image, islands, keep_only

SIZE = 2048
BLUE = np.array([34, 101, 200]) / 255
WHITE = [0.89, 0.91, 0.94]
INK = [0.085, 0.075, 0.105]
CYAN = [0.015, 0.62, 0.96]
GOLD = [1.0, 0.68, 0.015]


def graphics(points):
    x, y, z = points.T
    color = np.tile(WHITE, (len(x), 1))
    # Side coordinates follow the reference wheel centres on both flanks.
    u = 205 - 416 * y
    v = 167 - 415 * z
    side = (abs(x) > 0.157) & (u < 269) & (v > 69)

    def stripe(pigment, *vertices, horizontal=u):
        inside = np.zeros(len(u), bool)
        for (a, b), (c, d) in zip(vertices, vertices[1:] + vertices[:1]):
            if b != d:
                inside ^= ((v > b) != (v > d)) & (horizontal < a + (v - b) * (c - a) / (d - b))
        color[side & inside] = pigment

    stripe(CYAN, (0, 120), (187, 121), (128, 72), (223, 106), (251, 135), (0, 132))
    stripe(WHITE, (0, 118), (188, 118), (135, 78), (202, 124), (0, 123))
    stripe(GOLD, (0, 105), (235, 108), (260, 119), (0, 114))
    stripe(GOLD, (0, 117), (194, 119), (130, 72), (206, 125), (0, 120))
    stripe(GOLD, (127, 70), (221, 89), (247, 103))
    stripe(INK, (22, 79), (42, 83), (54, 90), (84, 84), (48, 78), (87, 79),
           (114, 87), (96, 93), (128, 93), (82, 78), (138, 89), (157, 95),
           (151, 101), (137, 104), (104, 104), (129, 98), (91, 99), (75, 93),
           (49, 96), (35, 93))
    stripe(INK, (35, 75), (66, 72), (116, 79), (148, 87), (78, 77))
    stripe(INK, (41, 79), (55, 76), (84, 80), (53, 81))
    stripe(INK, (224, 102), (237, 95), (247, 95), (238, 127), (228, 127), (235, 104), (226, 107),
           horizontal=np.where(x > 0, 472 - u, u))
    stripe(CYAN, (217, 90), (255, 90), (251, 94), (216, 94))
    stripe(INK, (217, 90), (238, 90), (234, 94), (216, 94))
    hood_width = np.interp(-y, [0.18, 0.33, 0.41, 0.46], [0.149, 0.137, 0.116, 0.094])
    leading_edge = 0.459 - 0.014 * (x / 0.1) ** 2
    hood = (abs(x) < hood_width) & (-y > 0.17) & (-y < leading_edge) & (z > 0.151)
    color[hood] = [0.065, 0.073, 0.092]
    return color


def bake(src, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(src))
    body = bpy.data.objects['body']
    image = base_image(body)
    image.scale(SIZE, SIZE)
    pixels = np.empty(SIZE * SIZE * 4, np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(SIZE, SIZE, 4)
    y, x, points, normals, _ = rasterize(body, SIZE)
    rgb = pixels[y, x, :3]
    paint = (hue_gap(rgb, BLUE) < 27) & (rgb[:, 2] > rgb[:, 0] * 1.24)
    covered = np.zeros((SIZE, SIZE), bool)
    covered[y, x] = True
    hubs = []
    for wheel in bpy.data.objects:
        if not wheel.name.startswith('tire_'):
            continue
        wy, wx, _, _, box = rasterize(wheel, SIZE)
        covered[wy, wx] = True
        center = (box.min(0) + box.max(0)) / 2
        hubs.append((center[1], center[2], np.ptp(box[:, 2]) / 2))
    liner = arch_liner(points, normals, hubs)
    color = graphics(points)
    color[liner] = INK
    shade = np.minimum(rgb.mean(1) / BLUE.mean(), 1.07)
    pixels[y[paint], x[paint], :3] = color[paint] * shade[paint, None]
    shell = keep_only(body, 'shell', max(islands(body), key=lambda part: len(part[0]))[0])
    sy, sx, coords, _, _ = rasterize(shell, SIZE)
    width, forward, height = abs(coords[:, 0]), -coords[:, 1], coords[:, 2]
    deck = (forward < -0.34) & (height > 0.21) & (width < 0.155)
    cabin = (height > 0.206 - 0.075 * forward) & (forward > -0.38) & (forward < 0.215)
    cabin &= (width < 0.175) & ~((forward > 0.17) & (width < 0.15) & (height < 0.213))
    lip = (forward > 0.34) & (forward < 0.409) & (width > 0.196) & (height < 0.084)
    clean = deck | cabin | lip
    finish = np.zeros((SIZE, SIZE), bool)
    finish[sy[clean], sx[clean]] = True
    np.save(os.path.join(os.path.dirname(src), 'paint-finish.npy'), finish[::-1].reshape(1024, 2, 1024, 2).any((1, 3)))
    pixels[sy[clean], sx[clean], :3] = WHITE
    pad(pixels[:, :, :3], covered)
    output = bpy.data.images.new('Power Rage', SIZE, SIZE)
    output.pixels.foreach_set(pixels.ravel())
    output.scale(1024, 1024)
    output.filepath_raw = os.path.abspath(out)
    output.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 94
    output.save()


if __name__ == '__main__':
    bake(*sys.argv[sys.argv.index('--') + 1:])
