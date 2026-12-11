"""Turn raw references into blueprint references: filled silhouette on white, same orientation and scale as the render.

usage: python3 tools/car-preview/prep-refs.py <type> --refs <dir> [view ...]

<dir>/prep.json maps each view to its source:
  { "side": { "src": "side-drawing.png", "crop": [x0, y0, x1, y1], "flip": true },
    "front34": { "src": "front34-src.jpg", "outline": [[x, y], ...] } }
A source with "outline" is a photo traced by hand on a copy resized to 1000 px wide.
Any other source is a line drawing on white, filled from its outline.
The car is scaled to the width of out/<type>-bp-<view>-studio.png, so render the blueprint first.
"""
import json
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
CANVAS = 1000
TRACE_W = 1000
DRAWING_UPSCALE = 3
INK = 228
SHADE = 0.8
SHADE_CAP = 205
MASK = 235


def drawing_mask(img):
    ink = img.convert('L').point(lambda v: 255 if v < INK else 0).filter(ImageFilter.MaxFilter(5))
    free = ink.point(lambda v: 0 if v else 255)
    w, h = free.size
    for corner in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if free.getpixel(corner) == 255:
            ImageDraw.floodfill(free, corner, 128)
    car = free.point(lambda v: 0 if v == 128 else 255)
    # Opening drops leader lines and labels that touch the car.
    return np.asarray(car.filter(ImageFilter.MinFilter(11)).filter(ImageFilter.MaxFilter(11))) > 0


def outline_mask(size, outline):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in outline], fill=255)
    return np.asarray(m) > 0


def render_width(car, view):
    shot = np.asarray(Image.open(os.path.join(OUT, f'{car}-bp-{view}-studio.png')).convert('RGB')).astype(int)
    xs = np.where((shot.min(axis=2) < MASK).any(axis=0))[0]
    return xs.max() - xs.min()


def prepare(car, refs, view, cfg):
    img = Image.open(os.path.join(refs, cfg['src'])).convert('RGB')
    if 'outline' in cfg:
        img = img.resize((TRACE_W, round(TRACE_W * img.height / img.width)), Image.LANCZOS)
        mask = outline_mask(img.size, cfg['outline'])
    else:
        if 'crop' in cfg:
            img = img.crop(tuple(cfg['crop']))
        img = img.resize((img.width * DRAWING_UPSCALE, img.height * DRAWING_UPSCALE), Image.LANCZOS)
        mask = drawing_mask(img)
    if cfg.get('flip'):
        img = img.transpose(Image.FLIP_LEFT_RIGHT)
        mask = mask[:, ::-1]
    arr = np.asarray(img).astype(float)
    out = np.where(mask[..., None], np.clip(arr * SHADE, 0, SHADE_CAP), 255).astype(np.uint8)
    ys, xs = np.where(mask)
    crop = Image.fromarray(out[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    k = render_width(car, view) / crop.width
    crop = crop.resize((max(1, round(crop.width * k)), max(1, round(crop.height * k))), Image.LANCZOS)
    sheet = Image.new('RGB', (CANVAS, CANVAS), 'white')
    sheet.paste(crop, ((CANVAS - crop.width) // 2, (CANVAS - crop.height) // 2))
    sheet.save(os.path.join(refs, f'{view}.png'))
    print(f'{view} prepared, scale {k:.3f}')


args = sys.argv[1:]
if len(args) < 3 or args[1] != '--refs':
    sys.exit('usage: python3 tools/car-preview/prep-refs.py <type> --refs <dir> [view ...]')
car, refs, wanted = args[0], args[2], args[3:]
with open(os.path.join(refs, 'prep.json')) as f:
    config = json.load(f)
for view, cfg in config.items():
    if not wanted or view in wanted:
        prepare(car, refs, view, cfg)
