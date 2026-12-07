import bpy
from pathlib import Path
from mathutils import Vector
D=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(D/'aster-rebuilt.blend'));s=bpy.context.scene;r=bpy.data.objects['Aster_Rig'];s.cycles.samples=24;s.render.resolution_x=800;s.render.resolution_y=1000;s.render.resolution_percentage=100
s.camera.location=(3,-6,2.5);s.camera.rotation_euler=(Vector((.25,0,1.15))-s.camera.location).to_track_quat('-Z','Y').to_euler();s.camera.data.ortho_scale=2.7
for name,frame in [('Address',193),('Backswing',289),('Impact',9),('FollowThrough',240)]:
 a=bpy.data.actions[name];r.animation_data.action=a;r.animation_data.action_slot=a.slots[0];s.frame_set(frame);s.render.filepath=str(D/f'pose-{name}.png');bpy.ops.render.render(write_still=True)
