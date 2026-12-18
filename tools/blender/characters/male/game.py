"""Run in background Blender after red.py to export both game rigs."""
import bpy
from pathlib import Path
from mathutils import Matrix
from math import pi


folder = Path(__file__).resolve().parent
assets = folder.parents[3] / 'public/assets/characters'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 120
bpy.ops.import_scene.gltf(filepath=str(assets/'roi_golf.glb'))
rig = scene.objects['ROI_Golf_Rig']
for obj in list(scene.objects):
    if obj != rig:
        bpy.data.objects.remove(obj, do_unlink=True)
with bpy.data.libraries.load(str(folder/'red-swing.blend')) as (src, dst):
    dst.objects = ['Body','Face','Hair']
# The putting bind pose faces +X, with the head joint at 1.78 m.
for obj in dst.objects:
    scene.collection.objects.link(obj)
    source = obj.find_armature()
    scale = 1.78 / source.data.bones['J_Bip_C_Head'].head_local.z
    obj.data.transform(Matrix.Rotation(pi/2,4,'Z') @ Matrix.Scale(scale,4),shape_keys=True)
    obj.parent = rig
    for mod in obj.modifiers:
        if mod.type == 'ARMATURE':
            mod.object = rig
rig.name = 'Male_Putt'
bpy.data.orphans_purge(do_recursive=True)
bpy.ops.export_scene.gltf(filepath=str(assets/'red_golf.glb'), export_format='GLB',
    export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,
    export_anim_slide_to_zero=True,export_morph=True,export_vertex_color="ACTIVE")
# Runtime joint corrections sample every channel at all 90 keys.
bpy.ops.wm.open_mainfile(filepath=str(folder/'red-swing.blend'))
for obj in bpy.context.scene.objects:
    obj.hide_set(False)
    obj.select_set(obj.name in ('Male_Golfer', 'Golf_Club_Rig', 'Club_Face_Point')
                   or (obj.parent is not None and obj.parent.type == 'ARMATURE'))
bpy.ops.export_scene.gltf(filepath=str(assets/'red_fullswing.glb'), use_selection=True,
    export_format='GLB', export_animation_mode='SCENE', export_anim_scene_split_object=False,
    export_frame_range=True, export_force_sampling=True, export_optimize_animation_size=False,
    export_morph=True,export_vertex_color="ACTIVE", export_all_influences=True)
