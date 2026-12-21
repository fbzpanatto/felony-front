"""Builds three rally-road tree GLBs from the Gravel Rally pack (CC-BY 4.0, deni_spa).

Run from the repository root: blender -b -P tools/places/rally/optimize-rally-trees.py
"""
from pathlib import Path

import bmesh
import bpy
import numpy as np

SOURCE = Path("output/vegetacao-glb/freeAssets/gravel_rally_tree_pack_27_trees_3_seasons.glb")
OUTPUT = Path("output/vegetacao-glb/rally")
TREES = {"araucaria": ("Black pine", 1000), "pinheiro": ("Plantation pine", 1100), "copa-larga": ("Oak", 700)}
SIZE, BARK = 1024, 256
# Linear albedo the in-game pixel palette was tuned for; the pack's grey textures times its tint land far below it.
LEAF_LUM, BARK_LUM = .14, .07


def principled(material):
    return next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def texture(material):
    links = material.node_tree.links
    return next(l.from_node for l in links if l.from_node.type == "TEX_IMAGE" and l.from_socket.name == "Color")


def build(name, species, bark_goal):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SOURCE.resolve()))
    summer = next(o for o in bpy.data.objects if o.name.startswith("Summer"))
    root = next(c for c in summer.children if c.name.startswith(species + " (summer)"))
    parts = [o for o in root.children_recursive if o.type == "MESH"]
    bark = next(o for o in parts if o.data.materials[0].name.startswith("bark"))
    leaves = next(o for o in parts if o is not bark)
    for o in list(bpy.data.objects):
        if o not in parts:
            bpy.data.objects.remove(o, do_unlink=True)
    for o in parts:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")

    bpy.context.view_layer.objects.active = bark
    modifier = bark.modifiers.new("LOD", "DECIMATE")
    modifier.ratio = bark_goal / len(bark.data.loop_triangles)
    bpy.ops.object.modifier_apply(modifier=modifier.name)

    # The bark texture tiles along the trunk, so bake it into its own strip of the atlas.
    source = bark.data.uv_layers.active.name
    bark.data.uv_layers.new(name="atlas")
    bark.data.uv_layers.active = bark.data.uv_layers["atlas"]
    bark.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(island_margin=.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    bark.select_set(False)
    atlas = bpy.data.images.new("atlas", SIZE, SIZE, alpha=True)
    atlas.pixels.foreach_set([0.0] * (SIZE * SIZE * 4))
    material = bark.data.materials[0]
    nodes, links = material.node_tree.nodes, material.node_tree.links
    image = texture(material)
    links.new(image.outputs["Color"], principled(material).inputs["Base Color"])
    mapping = nodes.new("ShaderNodeUVMap")
    mapping.uv_map = source
    links.new(mapping.outputs["UV"], image.inputs["Vector"])
    strip = bpy.data.images.new("strip", SIZE, BARK)
    target = nodes.new("ShaderNodeTexImage")
    target.image = strip
    nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.margin = 4
    bpy.context.view_layer.objects.active = bark
    bark.select_set(True)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, uv_layer="atlas")
    bark.select_set(False)
    for loop in bark.data.uv_layers["atlas"].data:
        loop.uv[1] *= BARK / SIZE
    bark.data.uv_layers.remove(bark.data.uv_layers[source])

    # Leaves keep their own layout above the bark strip.
    foliage = texture(leaves.data.materials[0]).image.copy()
    foliage.scale(SIZE, SIZE - BARK)
    for loop in leaves.data.uv_layers.active.data:
        loop.uv[1] = BARK / SIZE + loop.uv[1] * (SIZE - BARK) / SIZE
    wood = np.array(strip.pixels[:]).reshape(-1, 4)
    wood[:, :3] = np.clip(wood[:, :3] * .5 / wood[:, :3].mean(), 0, 1)
    leaf = np.array(foliage.pixels[:]).reshape(-1, 4)
    atlas.pixels.foreach_set(np.concatenate([wood, leaf]).ravel().astype(np.float32))
    leaves.data.uv_layers.active.name = "atlas"

    # The pack's textures are grey: vertex colours carry the tint, but their alpha is zero.
    lum = np.array([.25, .6, .15])
    for o, texels, goal in ((bark, wood, BARK_LUM), (leaves, leaf[leaf[:, 3] > .5], LEAF_LUM)):
        grey = (texels[:, :3] ** 2.2 @ lum).mean()
        for layer in o.data.color_attributes:
            tint = np.array([v.color[:3] for v in layer.data])
            gain = min(goal / (grey * (tint @ lum).mean()), 1 / tint.max())
            for value, rgb in zip(layer.data, tint * gain):
                value.color = (*rgb, 1.0)
            print("TINT", name, o.name, round(gain, 2))
        for layer in [u.name for u in o.data.uv_layers if u.name != "atlas"]:
            o.data.uv_layers.remove(o.data.uv_layers[layer])
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = leaves
    crown = min(v.co.z for v in leaves.data.vertices)
    bpy.ops.object.join()
    tree = bpy.context.object
    mesh = tree.data
    low = min(v.co.z for v in mesh.vertices)
    high = max(v.co.z for v in mesh.vertices)
    base = [v.co for v in mesh.vertices if v.co.z < low + .05 * (high - low)]
    cx = sum(c.x for c in base) / len(base)
    cy = sum(c.y for c in base) / len(base)
    scale = 1 / (high - low)
    for v in mesh.vertices:
        v.co.x, v.co.y, v.co.z = (v.co.x - cx) * scale, (v.co.y - cy) * scale, (v.co.z - low) * scale
    one = bpy.data.materials.new(name)
    one.use_nodes = True
    tex = one.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = atlas
    bsdf = principled(one)
    one.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    # glTF exports 1 - (alpha < cutoff) as MASK.
    less = one.node_tree.nodes.new("ShaderNodeMath")
    less.operation = "LESS_THAN"
    less.inputs[1].default_value = .5
    flip = one.node_tree.nodes.new("ShaderNodeMath")
    flip.operation = "SUBTRACT"
    flip.inputs[0].default_value = 1
    one.node_tree.links.new(tex.outputs["Alpha"], less.inputs[0])
    one.node_tree.links.new(less.outputs[0], flip.inputs[1])
    one.node_tree.links.new(flip.outputs[0], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 1
    mesh.materials.clear()
    mesh.materials.append(one)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    triangles = len(mesh.polygons)
    assert 0 < triangles <= 3000, (name, triangles)
    atlas.pack()
    bpy.ops.export_scene.gltf(
        filepath=str((OUTPUT / (name + ".glb")).resolve()), use_selection=True,
        export_image_format="WEBP", export_yup=True, export_vertex_color="ACTIVE",
    )
    print("TREE", name, species, "triangles", triangles, "crown", round((crown - low) * scale, 3))


for name, (species, goal) in TREES.items():
    build(name, species, goal)
