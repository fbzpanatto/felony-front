"""Filter subpixel flowers/blades and remove the model's perimeter from the grass bake."""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageOps

parser = argparse.ArgumentParser()
parser.add_argument('--source', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
image = Image.open(args.source).convert('RGB')
# Leave out the square seam/soil edge. Prefilter before shrinking the image.
patch = image.crop((96, 96, 928, 928)).filter(ImageFilter.GaussianBlur(3))
patch = patch.resize((128, 128), Image.Resampling.LANCZOS)
colour = np.asarray(patch, dtype=np.float32)
tone = colour.mean(axis=(0, 1))
# Keep broad source colour changes, without visible faceted patches or bright speckles.
colour = tone + (colour - tone) * 0.65
grey = colour @ np.array([0.2126, 0.7152, 0.0722])
colour = (colour * 0.88 + grey[:, :, None] * 0.12) * 0.9
patch = Image.fromarray(np.clip(colour, 0, 255).astype(np.uint8))
tile = Image.new('RGB', (256, 256))
tile.paste(patch, (0, 0))
tile.paste(ImageOps.mirror(patch), (128, 0))
tile.paste(ImageOps.flip(patch), (0, 128))
tile.paste(ImageOps.flip(ImageOps.mirror(patch)), (128, 128))
args.output.parent.mkdir(parents=True, exist_ok=True)
tile.save(args.output, optimize=True)
print('Filtered seamless grass:', args.output)
