"""Plan view of the Interlagos pack beside the LiDAR orthophoto, for owner review.

  tools/places/.cache/venv/bin/python tools/places/interlagos/plot.py
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'shared'))
import road
import raster as rs

PACK = road.ROOT / 'public/assets/places/interlagos/v1'
OUT = Path(__file__).resolve().parent / 'out'
PX = 2  # pixels per metre
PALETTE = np.array([(30, 30, 30), (58, 58, 64), (150, 150, 150), (60, 170, 160), (80, 210, 120), (250, 220, 0),
                    (105, 150, 60), (165, 125, 80), (25, 85, 35), (190, 70, 70), (40, 90, 200)], np.uint8)


def decode(surface):
    runs = np.array(surface['runs']).reshape(-1, 2)
    return np.repeat(runs[:, 0], runs[:, 1]).astype(np.uint8).reshape(surface['rows'], surface['cols'])


def main():
    track = json.loads((PACK / 'track.json').read_bytes())
    surface = json.loads((PACK / 'surface.json').read_bytes())
    venue = rs.Raster(road.CACHE / 'interlagos/raster-venue.npz')
    anchor = json.loads((PACK / 'manifest.json').read_bytes())['anchor']
    size = round(surface['cols'] * surface['cell'] * PX), round(surface['rows'] * surface['cell'] * PX)
    classes = Image.fromarray(PALETTE[decode(surface)]).resize(size, Image.NEAREST)
    ox, oz = surface['x'], surface['z']
    px = lambda q: [((x - ox) * PX, (z - oz) * PX) for x, z in q]
    draw = ImageDraw.Draw(classes)
    c = np.array(track['centre'])
    t = np.roll(c, -1, 0) - np.roll(c, 1, 0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    n = np.column_stack([t[:, 1], -t[:, 0]])  # left normal in x-east, z-south space
    left, right = c + n * np.array(track['left'])[:, None], c - n * np.array(track['right'])[:, None]
    draw.polygon(px(np.r_[left, right[::-1]]), outline=(255, 255, 255))
    draw.line(px(np.r_[left, left[:1]]), fill=(255, 255, 255), width=2)
    draw.line(px(np.r_[right, right[:1]]), fill=(255, 255, 255), width=2)
    step = track['step']
    for side, sign, edge in (('left', 1, track['left']), ('right', -1, track['right'])):
        for k in track['kerbs'][side]:
            a, b = int(k['from'] / step), int(k['to'] / step)
            idx = np.arange(a, b if b > a else b + len(c)) % len(c)
            q = c[idx] + sign * n[idx] * (np.array(edge)[idx] + k['width'] / 2)[:, None]
            draw.line(px(q), fill=(255, 40, 40), width=3)
    pit = np.array(track['pit']['centre'])
    draw.line(px(pit), fill=(255, 0, 255), width=2)
    for stand in track['stands']:
        draw.polygon(px(stand['ring']), outline=(255, 120, 0), width=3)
    for corner in track['corners']:
        i = int((corner['from'] + corner['to']) / 2 / step) % len(c)
        x, y = px([c[i]])[0]
        label = (corner['number'] + ' ' if corner['number'] else '') + corner['name']
        draw.text((x + 14, y), label, fill=(255, 255, 255), stroke_width=2, stroke_fill=(0, 0, 0))
    for s, colour in ((0, (255, 255, 255)), (track['start'], (0, 255, 255))):
        i = int(s / step)
        draw.line(px([left[i], right[i]]), fill=colour, width=4)
    photo = Image.fromarray((venue.rgb * 255).astype(np.uint8)).resize(classes.size, Image.BILINEAR)
    sheet = Image.new('RGB', (classes.width * 2, classes.height))
    sheet.paste(classes, (0, 0))
    sheet.paste(photo, (classes.width, 0))
    OUT.mkdir(exist_ok=True)
    sheet.save(OUT / 'plan.png')
    print(OUT / 'plan.png', anchor)


if __name__ == '__main__':
    main()
