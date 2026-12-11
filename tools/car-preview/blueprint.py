import glob
import os
import sys
from PIL import Image, ImageDraw
import numpy as np

CELL = 480
LABEL = 26
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')

args = sys.argv[1:]
refs = None
if '--refs' in args:
    i = args.index('--refs')
    refs = args[i + 1]
    args = args[:i]
car, views = args[0], args[1:]


def mask(img):
    return np.asarray(img).astype(int).min(axis=2) < 235


def centered(a, b):
    ya, xa = np.where(a)
    yb, xb = np.where(b)
    dx = (xa.min() + xa.max()) // 2 - (xb.min() + xb.max()) // 2
    dy = (ya.min() + ya.max()) // 2 - (yb.min() + yb.max()) // 2
    return np.roll(np.roll(b, dy, axis=0), dx, axis=1)


def reference(view):
    if not refs:
        return None
    found = sorted(glob.glob(os.path.join(refs, view + '.*')))
    found = [f for f in found if not f.endswith('.json')]
    return Image.open(found[0]).convert('RGB').resize((1000, 1000)) if found else None


rows = 4 if refs else 2
sheet = Image.new('RGB', (CELL * 4, (CELL + LABEL) * rows), 'white')
draw = ImageDraw.Draw(sheet)
for i, view in enumerate(views):
    shot = Image.open(os.path.join(OUT, f'{car}-bp-{view}-studio.png')).convert('RGB')
    x = (i % 4) * CELL
    block = (i // 4) * (2 if refs else 1)
    y = block * (CELL + LABEL)
    ref = reference(view)
    label = view
    if ref is not None:
        a = mask(ref)
        b = centered(a, mask(shot))
        iou = (a & b).sum() / (a | b).sum()
        label = f'{view}  IoU {iou:.3f}'
        print(label)
        sheet.paste(ref.resize((CELL, CELL)), (x, y + CELL + LABEL * 2))
        draw.text((x + 6, y + CELL + LABEL + 8), f'{view} reference', fill='black')
    sheet.paste(shot.resize((CELL, CELL)), (x, y + LABEL))
    draw.text((x + 6, y + 8), label, fill='black')

path = os.path.join(OUT, f'{car}-blueprint.png')
sheet.save(path)
print(path)
