"""Pack Downtown City MegaKit wall textures into two runtime maps per material."""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image

MATERIALS = {'concrete': 'T_Concrete', 'trim': 'T_Trim', 'slate': 'T_RoofSlate'}

parser = argparse.ArgumentParser()
parser.add_argument('--source', type=Path, required=True, help='MegaKit Textures directory')
parser.add_argument('--output', type=Path, required=True)
parser.add_argument('--size', type=int, default=512)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)


def load(name: str) -> np.ndarray:
    image = Image.open(args.source / f'{name}.png').convert('RGB').resize((args.size, args.size), Image.LANCZOS)
    return np.asarray(image, dtype=np.float64) / 255.0


def to_linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save(rgba: np.ndarray, path: Path) -> None:
    image = Image.fromarray(np.clip(np.rint(rgba * 255.0), 0, 255).astype(np.uint8), 'RGBA')
    if path.suffix == '.webp':
        image.save(path, quality=82, method=6)
    else:
        image.save(path, optimize=True)


for key, name in MATERIALS.items():
    albedo = to_linear(load(f'{name}_BaseColor'))
    orm = load(f'{name}_ORM')
    normal = load(f'{name}_Normal')
    # Detail relative to the mean colour: the palette keeps the hue, the texture keeps the material.
    # Mean at 0.25 leaves headroom for mortar, which is about 3.5x the mean brick.
    detail = albedo / albedo.reshape(-1, 3).mean(axis=0) * 0.25
    save(np.dstack([detail, orm[..., 1]]), args.output / f'{key}-albedo.webp')
    save(np.dstack([normal[..., 0], normal[..., 1], orm[..., 0], np.ones(orm.shape[:2])]), args.output / f'{key}-normal.png')
    print(key, 'detail max', round(float(detail.max()), 3), 'roughness mean', round(float(orm[..., 1].mean()), 3))
