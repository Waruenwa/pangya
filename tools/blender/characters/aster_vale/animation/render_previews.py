"""Material previews, grip closeup, contact sheet and a local Workbench swing MP4."""
import bpy,math,json,numpy as np
from pathlib import Path
from mathutils import Vector
D=Path(__file__).resolve().parent;j=json.loads((D/'animation-build.json').read_text());bpy.ops.wm.open_mainfile(filepath=str(D/'aster-animated.blend'));s=bpy.context.scene;r=bpy.data.objects['Aster_Rig'];cam=s.camera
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
# Workbench video preserves the texture atlas; PBR appearance is checked above.
aim((4,-6,3),(.25,0,1.25),3.3);s.render.engine='BLENDER_WORKBENCH';s.display.shading.light='STUDIO';s.display.shading.color_type='TEXTURE';s.display.shading.show_shadows=True;s.display.shading.background_type='WORLD';s.world.color=(.25,.27,.30)
r.animation_data.action=None;track=r.animation_data.nla_tracks.new();track.name='Preview_Sequence_Not_Saved';start=1.
for clip in j['clips']:
 a=bpy.data.actions[clip['name']];strip=track.strips.new(clip['name'],int(start),a);strip.action_slot=a.slots[0];strip.action_frame_start,strip.action_frame_end=clip['frames'];strip.scale=30/j['fps'];strip.extrapolation='NOTHING';strip.blend_type='REPLACE';start=strip.frame_end
s.frame_start=1;s.frame_end=round(start);s.render.fps=30;s.render.resolution_x=s.render.resolution_y=640;s.render.image_settings.media_type='VIDEO';s.render.image_settings.file_format='FFMPEG';s.render.ffmpeg.format='MPEG4';s.render.ffmpeg.codec='H264';s.render.ffmpeg.constant_rate_factor='MEDIUM';s.render.filepath=str(D/'swing-preview.mp4');bpy.ops.render.render(animation=True)
files=list(D.glob('swing-preview*.mp4'))
if not(D/'swing-preview.mp4').exists()and len(files)==1:files[0].rename(D/'swing-preview.mp4')
print('PREVIEWS_COMPLETE',flush=True)
