"""Blender -b -t 4 --python-exit-code 1 -P build.py -- ~/Desktop/men.vrm"""
import bpy
import sys
import tempfile
import shutil
from pathlib import Path
from mathutils import Vector, Matrix

folder = Path(__file__).resolve().parent
assets = folder.parents[3] / 'public/assets/characters'
source = Path(sys.argv[sys.argv.index('--')+1]).expanduser()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
bpy.ops.import_scene.gltf(filepath=str(assets/'roi_fullswing_v6.glb'))
rig = scene.objects['ROI_Armature']
for obj in list(scene.objects):
    if obj.parent == rig or obj.name.startswith('Icosphere'):
        bpy.data.objects.remove(obj, do_unlink=True)
original = set(scene.objects)
with tempfile.TemporaryDirectory() as tmp:
    glb = Path(tmp)/'Male.glb'
    shutil.copyfile(source, glb)
    bpy.ops.import_scene.gltf(filepath=str(glb))
added = set(scene.objects)-original
src = next(o for o in added if o.type=='ARMATURE' and 'J_Bip_C_Head' in o.data.bones)
meshes = [o for o in added if o.type=='MESH' and o.find_armature()==src]
assert meshes
def rest(arm):
    return {b.name: arm.matrix_world @ b.head_local for b in arm.data.bones}
a,b = rest(src),rest(rig)
head='J_Bip_C_Head'
scale=b[head].z/a[head].z
turn = Matrix.Rotation(3.141592653589793 if a['J_Bip_L_Hand'].x<0 else 0,3,'Z')
def target(name):
    bone=src.data.bones.get(name)
    while bone:
        if bone.name.startswith('J_Bip_') and bone.name in b:
            return bone.name
        bone=bone.parent
    return head
for obj in meshes:
    # Blend rest offsets using the original skin, keeping facial details rigid.
    names = [target(g.name) for g in obj.vertex_groups]
    weights=[]
    offsets=[]
    for vertex in obj.data.vertices:
        w={}
        for group in vertex.groups:
            key=names[group.group]
            w[key]=w.get(key,0)+group.weight
        total=sum(w.values())
        w={k:v/total for k,v in w.items() if v>0} if total else {head:1}
        weights.append(w)
        offsets.append(sum(((b[k]-turn@a[k]*scale)*v for k,v in w.items()),Vector()))
    obj.data.transform((turn.to_4x4() @ Matrix.Scale(scale,4)) @ obj.matrix_world,shape_keys=True)
    for data in ([key.data for key in obj.data.shape_keys.key_blocks] if obj.data.shape_keys else [obj.data.vertices]):
        for v,delta in zip(data,offsets):
            v.co+=delta
    # Taper the cardigan cuffs to clear both hands during the swing.
    tops = {i for i,m in enumerate(obj.data.materials) if '_Tops_' in m.name}
    sleeve = {i for poly in obj.data.polygons if poly.material_index in tops for i in poly.vertices}
    for i in sleeve:
        v = obj.data.vertices[i].co
        sign = 1 if v.x > 0 else -1
        wrist = b['J_Bip_L_Hand' if sign > 0 else 'J_Bip_R_Hand']
        t = min(1, max(0, (abs(v.x)-.36)/.25))
        if t > .48:
            weights[i] = {"J_Bip_L_LowerArm" if sign > 0 else "J_Bip_R_LowerArm":1.0}
        v.x -= sign*.034*t
        v.y += (wrist.y-v.y)*.29*t
        v.z += (wrist.z-v.z)*.29*t
    obj.vertex_groups.clear()
    groups={key:obj.vertex_groups.new(name=key) for key in sorted(set(names)|{head})}
    for i,w in enumerate(weights):
        for key,value in w.items():
            groups[key].add([i],value,'REPLACE')
    obj.parent=rig
    obj.matrix_parent_inverse=Matrix.Identity(4)
    obj.matrix_world=Matrix.Identity(4)
    for mod in obj.modifiers:
        if mod.type=='ARMATURE':
            mod.object=rig
    obj.data.update()
for obj in added-set(meshes):
    bpy.data.objects.remove(obj,do_unlink=True)
rig.name='Male_Golfer'
scene.name='FullSwing'
scene.frame_start,scene.frame_end=0,89
for frame,label in [(0,'Address'),(33,'Backswing'),(45,'Impact'),(89,'Finish')]:
    scene.timeline_markers.new(label,frame=frame)
    scene.frame_set(frame)
    print(label,tuple(scene.objects['Club_Face_Point'].matrix_world.translation))
scene.frame_set(0)
for o in scene.objects:
    if o.type in ('ARMATURE','EMPTY'):
        o.hide_set(True)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active
        space.shading.color_type='TEXTURE'
        space.overlay.show_overlays=False
        space.region_3d.view_location=(0,-.25,.9)
        space.region_3d.view_distance=3.4
        space.region_3d.view_rotation=Vector((.6,1,-.25)).to_track_quat('-Z','Y')
bpy.data.orphans_purge(do_recursive=True)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(folder/'male-swing.blend'))
for o in scene.objects:
    o.hide_set(False)
bpy.ops.export_scene.gltf(filepath=str(folder/'male_fullswing.glb'),export_format='GLB',
    export_animation_mode='SCENE',export_anim_scene_split_object=False,
    export_frame_range=True,export_force_sampling=True,export_morph=False,export_all_influences=True)
