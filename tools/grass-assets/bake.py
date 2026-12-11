"""Bake unlit vertex colours from airfield-grass-tile.glb using Blender."""
import argparse
from pathlib import Path
import sys
import bpy
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument('--source', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(args.source))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
material = bpy.data.materials.new('unlit-grass-colours')
material.use_nodes = True
nodes = material.node_tree.nodes
nodes.clear()
output = nodes.new('ShaderNodeOutputMaterial')
emission = nodes.new('ShaderNodeEmission')
colour = nodes.new('ShaderNodeVertexColor')
colour.layer_name = 'Color'
material.node_tree.links.new(colour.outputs['Color'], emission.inputs['Color'])
material.node_tree.links.new(emission.outputs[0], output.inputs['Surface'])
for mesh in meshes:
    mesh.data.materials.clear()
    mesh.data.materials.append(material)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x = scene.render.resolution_y = 1024
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
bounds = [m.matrix_world @ Vector(c) for m in meshes for c in m.bound_box]
bpy.ops.object.camera_add(location=((min(v.x for v in bounds) + max(v.x for v in bounds)) / 2,
                                    (min(v.y for v in bounds) + max(v.y for v in bounds)) / 2, 5))
camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 4
scene.camera = camera
args.output.parent.mkdir(parents=True, exist_ok=True)
scene.render.filepath = str(args.output)
bpy.ops.render.render(write_still=True)
