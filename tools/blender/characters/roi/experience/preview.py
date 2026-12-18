"""Render a silent, labelled Blender review reel. No scene edits are saved."""
import bpy, math
from mathutils import Vector
from pathlib import Path
s=bpy.context.scene
s.render.engine='BLENDER_WORKBENCH'
s.display.shading.color_type='TEXTURE'
s.display.shading.light='STUDIO'
s.display.shading.show_object_outline=False
s.display.shading.show_cavity=False
s.display.render_aa='5'
s.display.shading.background_type='WORLD'
s.world.color=(.025,.05,.10)
s.view_settings.view_transform='Standard'
s.render.resolution_percentage=100
s.render.resolution_x=720
s.render.resolution_y=800
cam=s.camera
cam.animation_data_clear()
for c in cam.constraints:c.mute=True
cam.data.type='ORTHO'
cam.data.ortho_scale=2.66
for frame,angle in [(1,-1.02),(179,-1.02),(180,1.03),(213,1.03),(214,-.22),(556,-.22)]:
    cam.location=(6*math.sin(angle),-6*math.cos(angle),1.55)
    cam.rotation_euler=(Vector((0,0,1.06))-cam.location).to_track_quat('-Z','Y').to_euler()
    for prop in ('location','rotation_euler'): cam.keyframe_insert(data_path=prop,frame=frame)
s.render.use_stamp=True
for k in dir(s.render):
    if k.startswith('use_stamp_'): setattr(s.render,k,k in ('use_stamp_marker','use_stamp_frame'))
s.render.use_stamp_labels=False
s.render.stamp_font_size=24
s.render.stamp_foreground=(1,1,1,1)
s.render.stamp_background=(.01,.025,.08,.85)
s.render.image_settings.media_type='VIDEO'
s.render.image_settings.file_format='FFMPEG'
s.render.ffmpeg.format='MPEG4'
s.render.ffmpeg.codec='H264'
s.render.ffmpeg.constant_rate_factor='HIGH'
s.render.filepath=str(Path(__file__).resolve().parents[5]/'artifacts/roi-blender/ROI-Experience.mp4')
bpy.ops.render.render(animation=True)
