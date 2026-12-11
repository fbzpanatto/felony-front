# Lifts the low front and rear overhangs of an installed GLB so they clear the sidewalk curb before the tires climb it.
# blender -b --python tools/glb-bench/clearance.py -- <installed model.glb> [clearance as a fraction of tire radius]
import bpy, sys
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
path = args[0]
CLEAR = float(args[1]) if len(args) > 1 else 0.6
SPAN = 2.2
RAMP = 0.3

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
tires = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('tire_')]
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name == 'body')
def box(o):
    co = np.array([o.matrix_world @ v.co for v in o.data.vertices])
    return co.min(0), co.max(0)
boxes = [box(t) for t in tires]
r = float(np.mean([(b[1][2] - b[0][2]) / 2 for b in boxes]))
front_edge = min(b[0][1] for b in boxes)
rear_edge = max(b[1][1] for b in boxes)
target = CLEAR * r
top = SPAN * target
mw = body.matrix_world.copy()
co = np.array([mw @ v.co for v in body.data.vertices])
for edge, sign in ((front_edge, -1), (rear_edge, 1)):
    ahead = (co[:, 1] - edge) * sign
    w = np.clip(ahead / (RAMP * r) + 1, 0, 1)
    over = (ahead > 0) & (co[:, 2] < top)
    if not over.any():
        continue
    low = co[over, 2].min()
    if low >= target:
        continue
    lift = (target - low) / (1 - low / top)
    sel = (co[:, 2] < top) & (w > 0)
    co[sel, 2] += lift * (1 - co[sel, 2] / top) * w[sel]
    print('LIFT', 'front' if sign < 0 else 'rear', 'low %.4f -> %.4f' % (low, target))
inv = mw.inverted()
for v, c in zip(body.data.vertices, co):
    v.co = inv @ __import__('mathutils').Vector(c)
body.data.update()
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=92, export_skins=False, export_animations=False)
