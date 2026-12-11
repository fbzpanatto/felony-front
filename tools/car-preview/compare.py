import sys
from PIL import Image
import numpy as np

ref_path, shot_path, out_path = sys.argv[1:4]
ref = Image.open(ref_path).convert('RGB').resize((1000, 1000))
shot = Image.open(shot_path).convert('RGB')

def mask(img):
    return (np.asarray(img).astype(int).min(axis=2) < 235)

a, b = mask(ref), mask(shot)
ya, xa = np.where(a)
yb, xb = np.where(b)
dx = (xa.min() + xa.max()) // 2 - (xb.min() + xb.max()) // 2
dy = (ya.min() + ya.max()) // 2 - (yb.min() + yb.max()) // 2
shot = Image.fromarray(np.roll(np.roll(np.asarray(shot), dy, axis=0), dx, axis=1))
b = mask(shot)
print('iou %.3f' % ((a & b).sum() / (a | b).sum()))
for name, m in (('ref', a), ('shot', b)):
    ys, xs = np.where(m)
    print(name, 'bbox x', xs.min(), xs.max(), 'y', ys.min(), ys.max())

overlay = np.full((1000, 1000, 3), 255, dtype=np.uint8)
overlay[a & ~b] = (230, 40, 40)
overlay[b & ~a] = (40, 90, 230)
overlay[a & b] = (150, 150, 150)
blend = Image.blend(ref, shot, 0.5)
sheet = Image.new('RGB', (2000, 2000), 'white')
sheet.paste(ref, (0, 0))
sheet.paste(shot, (1000, 0))
sheet.paste(Image.fromarray(overlay), (0, 1000))
sheet.paste(blend, (1000, 1000))
sheet.resize((1400, 1400)).save(out_path)
