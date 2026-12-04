"""Material previews, grip closeup, contact sheet and a local Workbench swing MP4."""
import bpy,math,json,numpy as np
from pathlib import Path
from mathutils import Vector
D=Path(__file__).resolve().parent;j=json.loads((D/'animation-build.json').read_text());bpy.ops.wm.open_mainfile(filepath=str(D/'aster-visual.blend'));s=bpy.context.scene;r=bpy.data.objects['Aster_Rig'];cam=s.camera
s.render.resolution_x=s.render.resolution_y=800;s.cycles.samples=24
poses=[('Idle',1),('Address',97),('Backswing',145),('Downswing',25),('Impact',5),('FollowThrough',169)]
def pose(n,f):
 a=bpy.data.actions[n];r.animation_data.action=a;r.animation_data.action_slot=a.slots[0];s.frame_set(f);bpy.context.view_layer.update()
def aim(loc,target,scale):cam.location=loc;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=scale
for n,f in poses:
 pose(n,f);s.render.filepath=str(D/f'pose-{n}.png');bpy.ops.render.render(write_still=True)
aim((6,0,2.6),(.2,0,1.25),3.3)
for n,f in [('Backswing',145),('Impact',5),('FollowThrough',169)]:
 pose(n,f);s.render.filepath=str(D/f'front-{n}.png');bpy.ops.render.render(write_still=True)
pose('Impact',5);aim((2.2,-3,1.8),(.37,0,1.12),.64);s.render.filepath=str(D/'grip-Impact.png');bpy.ops.render.render(write_still=True)
# Contact sheet order: Idle, Address, Backswing / Downswing, Impact, FollowThrough.
canvas=np.ones((800,1200,4),np.float32)
for i,(n,f)in enumerate(poses):
 im=bpy.data.images.load(str(D/f'pose-{n}.png'),check_existing=False);im.scale(400,400);px=np.array(im.pixels[:]).reshape(400,400,4);x=(i%3)*400;y=(1-i//3)*400;canvas[y:y+400,x:x+400]=px
im=bpy.data.images.new('Aster_Six_Clip_Preview',width=1200,height=800,alpha=True);im.pixels.foreach_set(canvas.ravel());im.filepath_raw=str(D/'six-clip-preview.png');im.file_format='PNG';im.save()
