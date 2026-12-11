Road surface bake
=================

The three `road-*-accessible-01.glb` files supplied in `model_2/assets` are
the source. Blender decodes Draco and renders their vertex colours from above
using emission, without illumination or shadows. Only asphalt and paint wear
are extracted; the game's existing geometry and road markings own the layout.

Rebuild (Blender, Python 3, numpy and Pillow):

```sh
blender -b -t 2 --python tools/road-assets/bake.py -- --source-dir /home/fbzpanatto/Desktop/model_2/assets --output /tmp/road-bake
python3 tools/road-assets/extract.py --projections /tmp/road-bake --output public/assets/roads
```

The asphalt tile averages unpainted crops from the straight, corner and four-way
models, suppresses their broad colour facets, then mirrors its edges for seamless
repetition. `paint-wear.png` contains the wear of a crossing stripe, used to dim
existing markings by at most 12%; it never cuts gaps into continuous lines.
Normal maps are generated from the asphalt canvas alone, so white paint does not
become a raised surface. There are no baked curbs or extra floor meshes.

Images load asynchronously. Existing canvas textures update in place, including
T junctions that were created before the images arrived. If loading fails,
procedural textures remain available. Junctions created afterward use the bake.
