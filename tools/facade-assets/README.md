Facade surfaces
===============

Source: Quaternius Downtown City MegaKit (Standard, CC0), `Textures/` folder.
Each wall material ships as two 512px maps in `public/assets/facades/`:

- `<material>-albedo.webp`: WebP quality 82, linear colour detail divided by its mean (mean = 0.25, so brick mortar does not clip),
  roughness in alpha. The building palette supplies the hue.
- `<material>-normal.png`: OpenGL normal X/Y in red/green, ambient occlusion in blue.

```sh
python3 tools/facade-assets/extract.py --source "output/fontes-assets/Downtown City MegaKit[Standard]/Textures" --output public/assets/facades
```

The wall shader samples them in world coordinates on vertical faces, so the
scale is the same on every building. The source pack is not loaded in gameplay;
walls keep the procedural surface until the maps arrive or if they fail.
