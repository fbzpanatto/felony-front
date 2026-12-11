import bpy, sys, os
from mathutils import Vector

def limpar():
    bpy.ops.wm.read_homefile(use_empty=True)

def bbox(o):
    mn = Vector((1e18,)*3); mx = Vector((-1e18,)*3)
    for v in o.data.vertices:
        w = o.matrix_world @ v.co
        for i in range(3):
            if w[i] < mn[i]: mn[i] = w[i]
            if w[i] > mx[i]: mx[i] = w[i]
    return mn, mx

def main(caminho):
    limpar()
    bpy.ops.import_scene.gltf(filepath=caminho)
    print(f"\n===== {os.path.basename(caminho)} =====")
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    print(f"Total meshes: {len(meshes)}\n")
    infos = []
    for o in meshes:
        mn, mx = bbox(o)
        sz = mx - mn
        c = (mn + mx) * 0.5
        infos.append((o.name, len(o.data.vertices), mn, mx, sz, c))
    for name, v, mn, mx, sz, c in sorted(infos, key=lambda x: -x[5].z):
        print(f"{name:15s}  v={v:6d}  "
              f"pos=({c.x:+.2f},{c.y:+.2f},{c.z:+.2f})  "
              f"size=({sz.x:.2f},{sz.y:.2f},{sz.z:.2f})")

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    if not argv:
        print("uso: ... -- <arquivo.glb>"); sys.exit(1)
    main(argv[0])
