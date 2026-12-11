"""Extract shared, seam-safe surface samples from the three unlit model projections.

Run after bake.py with system Python (Pillow + numpy). No curbs, tactile paving,
street proportions or lighting are carried into the runtime textures.
"""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps, ImageFilter

parser = argparse.ArgumentParser()
parser.add_argument('--projections', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
samples = [
    ('road-straight-accessible-01', (240, 40, 480, 280)),
    ('road-corner-accessible-01', (80, 280, 280, 480)),
    ('road-4way-accessible-01', (280, 280, 440, 440)),
]
patches = []
for name, box in samples:
    image = Image.open(args.projections / (name + '-color.png')).convert('RGB')
    patch = np.asarray(image.crop(box).resize((128, 128)), dtype=np.float32)
    # Reject an accidentally moved ROI that includes paint or a sidewalk.
    if patch.max() > 150:
        raise ValueError(f'{name}: asphalt crop includes a marking; inspect the source projection')
    patches.append(patch)
average = np.mean(patches, axis=0)
# The source's large vertex-colour facets read as paving stones when repeated.
# Keep its asphalt colour, suppress those facets and retain only gentle variation.
smooth = np.asarray(Image.fromarray(average.astype(np.uint8)).filter(ImageFilter.GaussianBlur(8)), dtype=np.float32)
tone = average.mean(axis=(0, 1))
patch = Image.fromarray(np.clip(tone + (smooth - tone) * 0.08, 0, 255).astype(np.uint8))
tile = Image.new('RGB', (256, 256))
tile.paste(patch, (0, 0)); tile.paste(ImageOps.mirror(patch), (128, 0))
tile.paste(ImageOps.flip(patch), (0, 128)); tile.paste(ImageOps.flip(ImageOps.mirror(patch)), (128, 128))
tile.save(args.output / 'asphalt-color.png', optimize=True)

# A worn zebra stripe from the crossing supplies the chips, without baking its
# width/position into the road layout. All existing traffic markings use this mask.
crossing = Image.open(args.projections / 'road-4way-accessible-01-color.png').convert('RGB')
stripe = crossing.crop((608, 4, 672, 111)).resize((128, 128), Image.Resampling.LANCZOS)
brightness = np.asarray(stripe, dtype=np.float32).mean(axis=2)
# Wear may dim a continuous line, never punch periodic gaps through it.
alpha = 224 + np.clip((brightness - 135) / 70, 0, 1) * 31
wear = np.full((128, 128, 4), 255, dtype=np.uint8)
wear[:, :, 3] = alpha.astype(np.uint8)
Image.fromarray(wear).save(args.output / 'paint-wear.png', optimize=True)
print('Extracted asphalt from all three models and the crossing paint mask:', args.output)
