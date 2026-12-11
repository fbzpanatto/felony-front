Grass surface
=============

Source: the supplied `model_2/assets/airfield-grass-tile.glb`. The bake records
unlit vertex colours, excludes the soil/perimeter and filters tiny flowers and
blades before downsampling. Mirrored edges make a seamless 256px tile.

```sh
blender -b -t 2 --python tools/grass-assets/bake.py -- --source /home/fbzpanatto/Desktop/model_2/assets/airfield-grass-tile.glb --output /tmp/grass-source.png
python3 tools/grass-assets/extract.py --source /tmp/grass-source.png --output public/assets/grass/grass-color.png
```

The surface shader samples world X/Z at an 8 m period, including the existing
wavy fringe. Mipmaps and anisotropic filtering reduce distant shimmer. Subtle
procedural bump fades with the pixel footprint; only sparse, wider tufts remain.
The source model is not loaded during gameplay. A smooth procedural colour is
available immediately and remains usable if the texture fails to load.
