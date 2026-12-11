"""Orthographic, unlit vertex-color bake. Run with Blender; see README.md."""
import argparse
import sys
from pathlib import Path
import bpy
from mathutils import Vector
parser = argparse.ArgumentParser()
parser.add_argument('--source-dir', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
args.output.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=1
scene.render.resolution_x=1024;scene.render.resolution_y=1024;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.view_settings.view_transform='Standard'
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
bpy.ops.object.camera_add(location=(0,0,5));cam=bpy.context.object;cam.rotation_euler=(0,0,0);cam.data.type='ORTHO';cam.data.ortho_scale=4;scene.camera=cam
for p in sorted(args.source_dir.glob('road-*.glb')):
 bpy.ops.import_scene.gltf(filepath=str(p))
 meshes=[o for o in scene.objects if o.type=='MESH']
 # Center the top projection using the imported world bounds.
 coords=[o.matrix_world@Vector(c) for o in meshes for c in o.bound_box]
 cam.location.x=(min(c.x for c in coords)+max(c.x for c in coords))/2
 cam.location.y=(min(c.y for c in coords)+max(c.y for c in coords))/2
 mat=bpy.data.materials.new('unlit-vertex-color');mat.use_nodes=True
 nodes=mat.node_tree.nodes;nodes.clear();out=nodes.new('ShaderNodeOutputMaterial');em=nodes.new('ShaderNodeEmission');attr=nodes.new('ShaderNodeVertexColor');attr.layer_name='Color'
 mat.node_tree.links.new(attr.outputs['Color'],em.inputs['Color']);mat.node_tree.links.new(em.outputs[0],out.inputs['Surface'])
 for o in meshes:o.data.materials.clear();o.data.materials.append(mat)
 scene.render.filepath=str(args.output / (p.stem + '-color.png'));bpy.ops.render.render(write_still=True)
 for o in meshes:bpy.data.objects.remove(o,do_unlink=True)
