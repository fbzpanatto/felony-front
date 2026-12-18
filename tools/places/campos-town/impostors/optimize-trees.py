from pathlib import Path
from shutil import copyfile

import bmesh
import bpy
from mathutils.bvhtree import BVHTree

SOURCE = Path("output/vegetacao-glb/v2/campos-tripo-v2")
OUTPUT = Path("public/assets/places/campos-town/forest")


def reduce_mesh(obj, goal, group=None):
    modifier = obj.modifiers.new("LOD", "DECIMATE")
    modifier.ratio = goal / len(obj.data.loop_triangles)
    modifier.use_collapse_triangulate = True
    if group:
        modifier.vertex_group = group.name
        modifier.vertex_group_factor = 3
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def preserve_branches(obj, goal, height):
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts[:], dist=0.00001)
    mesh.to_mesh(obj.data)
    mesh.free()
    group = obj.vertex_groups.new(name="branches")
    for vertex in obj.data.vertices:
        group.add([vertex.index], .15 if vertex.co.z < height else 1, "REPLACE")
    reduce_mesh(obj, goal, group)


def pine(obj):
    # Disconnected needle clusters leave holes after ordinary edge collapse.
    source = obj.data.copy()
    tree = BVHTree.FromPolygons(
        [v.co for v in source.vertices], [p.vertices[:] for p in source.polygons], all_triangles=True
    )
    obj.data.remesh_voxel_size = .025
    bpy.ops.object.voxel_remesh()
    reduce_mesh(obj, 2300)
    mesh = obj.data
    mesh.validate()
    mesh.update()
    uv = mesh.uv_layers.active or mesh.uv_layers.new()
    for face in mesh.polygons:
        _, _, index, _ = tree.find_nearest(face.center)
        original = source.polygons[index]
        for dst, src in zip(face.loop_indices, original.loop_indices, strict=True):
            uv.data[dst].uv = source.uv_layers.active.data[src].uv
        face.use_smooth = True
    bottom = min(v.co.z for v in mesh.vertices)
    top = max(v.co.z for v in mesh.vertices)
    for vertex in mesh.vertices:
        vertex.co.z = (vertex.co.z - bottom) / (top - bottom)


# The reduced Tripo v2 araucaria has hollow whorls from above.
copyfile(SOURCE.parents[1] / "araucaria/otimizado/araucaria-lod0.glb", OUTPUT / "araucaria.glb")
for name in ("copa-larga", "pinheiro"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path, = (SOURCE / name).glob("*.glb")
    bpy.ops.import_scene.gltf(filepath=str(path.resolve()), merge_vertices=True)
    obj, = (o for o in bpy.context.scene.objects if o.type == "MESH")
    bpy.context.view_layer.objects.active = obj
    if name == "pinheiro":
        pine(obj)
    else:
        preserve_branches(obj, 2900, .33)
    assert 0 < len(obj.data.loop_triangles) <= 3000, name
    for image in bpy.data.images:
        if image.size[0] >= 2048:
            image.scale(1024, 1024)
    bpy.ops.export_scene.gltf(
        filepath=str((OUTPUT / (name + ".glb")).resolve()),
        export_image_format="JPEG", export_jpeg_quality=90, export_yup=True
    )
