import bpy,json,math
from pathlib import Path
from mathutils import Vector
D=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(D/'tmpso715sfp.glb'))
obj=next(o for o in bpy.context.scene.objects if o.type=='MESH')
print('MESH',obj.name,len(obj.data.vertices),len(obj.data.polygons),'BOUNDS', [list(v) for v in obj.bound_box])
for m in bpy.data.materials:
 print('MAT',m.name)
 for n in m.node_tree.nodes: print(n.name,n.type, [(i.name, str(i.default_value)) for i in n.inputs if not i.is_linked and hasattr(i,"default_value")][:16])
# Neutral controlled illumination at native scale, camera faces -Y.
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=32
s.render.resolution_x=800;s.render.resolution_y=1000;s.render.resolution_percentage=100
s.world=bpy.data.worlds.new('Studio');s.world.use_nodes=True;s.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.65,.72,.85,1);s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.5
s.view_settings.view_transform='AgX'
def aim(o,p): o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
for name,loc,power,size in [('Key',(-1,1.5,2),80,1.5),('Fill',(1,1,1),55,1.3),('Rim',(.5,-1,1.6),65,1)]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=loc;aim(o,(0,0,.15))
d=bpy.data.cameras.new('Camera');c=bpy.data.objects.new('Camera',d);s.collection.objects.link(c);s.camera=c;d.type='ORTHO';d.ortho_scale=1.17;c.location=(0,2,.08);aim(c,(0,0,.01))
s.render.filepath=str(D/'sf3d-before-front.png');bpy.ops.render.render(write_still=True)
d.ortho_scale=.37;c.location=(0,2,.37);aim(c,(0,0,.35));s.render.filepath=str(D/'sf3d-diagnostic-face-original.png');bpy.ops.render.render(write_still=True)
for m in bpy.data.materials:
 for n in m.node_tree.nodes:
  if n.type=='NORMAL_MAP': n.inputs['Strength'].default_value=0
s.render.filepath=str(D/'sf3d-diagnostic-face-no-normal.png');bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(D/'sf3d-inspection.blend'))
