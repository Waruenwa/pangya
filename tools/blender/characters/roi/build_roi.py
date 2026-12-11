"""Build a local ROI golf prototype, retaining its original skin and textures.

Run with Blender --background --python-exit-code 1 --python this_file.py.
The input VRM is read from argv after --, or ~/Desktop/ROI.vrm.
Golf motion is adapted from this project's authored Aster actions, not extracted
from Pangya. The four visible milestones share the existing gameplay clock.
"""
import bpy
import math
import json
import shutil
import sys
import tempfile
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion

D = Path(__file__).resolve().parent
REPO = D.parents[3]
INPUT = Path(sys.argv[sys.argv.index('--') + 1]) if '--' in sys.argv else Path.home() / 'Desktop/ROI.vrm'
FPS = 120
DURATIONS = {'Idle': 3, 'Address': .8, 'Backswing': 1.2, 'Downswing': .4,
             'Impact': 8/120, 'FollowThrough': 1.4, 'PuttBackswing': .6,
             'PuttImpact': 7/120, 'PuttFollowThrough': .55}

# Preserve authored socket axes: Blender's glTF importer chooses different
# display-bone axes for leaf joints, although the skin motion remains correct.
bpy.ops.wm.open_mainfile(filepath=str(D.parent / 'aster_vale/rebuilt/aster-rebuilt.blend'))
authored = bpy.data.objects['Aster_Rig']
authored_rest = {b.name: b.matrix_local.copy() for b in authored.data.bones}
# Sample the existing, separately authored golf reference before loading ROI.
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 240
bpy.ops.import_scene.gltf(filepath=str(REPO / 'public/assets/characters/aster_vale_rebuilt.glb'))
source = next(o for o in scene.objects if o.type == 'ARMATURE')
for track in source.animation_data.nla_tracks:
    track.mute = True
source_rest = {b.name: b.matrix_local.copy() for b in source.data.bones}
motion = {}
for name, duration in DURATIONS.items():
    action = next(a for a in bpy.data.actions if a.name == name or a.name.startswith(name + '_'))
    source.animation_data.action = action
    source.animation_data.action_slot = action.slots[0]
    motion[name] = []
    for i in range(round(duration * FPS) + 1):
        scene.frame_set(i * 2)
        bpy.context.view_layer.update()
        motion[name].append({b.name: b.matrix.copy() for b in source.pose.bones})

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
# VRM 1.0 is a GLB container. Native glTF import retains its skin and base maps.
with tempfile.TemporaryDirectory() as directory:
    glb = Path(directory) / 'ROI.glb'
    shutil.copyfile(INPUT, glb)
    bpy.ops.import_scene.gltf(filepath=str(glb))
rig = next(o for o in scene.objects if o.type == 'ARMATURE')
rig.name = 'ROI_Golf_Rig'
meshes = [o for o in scene.objects if o.type == 'MESH']
world = {o: o.matrix_world.copy() for o in meshes}
rig_world = rig.matrix_world.copy()
# VRM faces Blender -Y. The existing golf presentation faces +X in Blender.
scale = 1.78 / rig.data.bones['J_Bip_C_Head'].head_local.z
transform = Matrix.Rotation(math.pi / 2, 4, 'Z') @ Matrix.Scale(scale, 4)
for obj in meshes:
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    obj.data.transform(transform @ world[obj], shape_keys=True)
    # Facial shape keys remain editable in .blend but are not sampled at runtime.
    for mod in obj.modifiers:
        if mod.type == 'ARMATURE':
            mod.object = rig
rig.parent = None
rig.matrix_world = Matrix.Identity(4)
rig.data.transform(transform @ rig_world)
for obj in meshes:
    obj.parent = rig
for obj in list(scene.objects):
    if obj != rig and obj not in meshes:
        bpy.data.objects.remove(obj, do_unlink=True)

# Use standard glTF materials for the first browser prototype. Preserve original
# base textures, UVs, alpha cutouts, skinning and facial features; no MToon claim.
for material in {m for o in meshes for m in o.data.materials if m}:
    nodes = material.node_tree.nodes
    texture = next((n for n in nodes if n.type == 'TEX_IMAGE' and n.image), None)
    image = texture.image if texture else None
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = .85
    material.node_tree.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    if image:
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = image
        material.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        material.node_tree.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    material.surface_render_method = 'DITHERED'
    material.use_backface_culling = False

def bone_name(part, side=None):
    return 'J_Bip_' + (side or 'C') + '_' + part

mapping = {'hips': bone_name('Hips'), 'spine': bone_name('Spine'),
           'chest': bone_name('Chest'), 'neck': bone_name('Neck'), 'head': bone_name('Head')}
grip_pose = {}
for side in ['R', 'L']:
    for a, b in [('shoulder', 'Shoulder'), ('upper_arm', 'UpperArm'),
                 ('forearm', 'LowerArm'), ('hand', 'Hand'), ('thigh', 'UpperLeg'),
                 ('shin', 'LowerLeg'), ('foot', 'Foot')]:
        mapping[a + '.' + side] = bone_name(b, side)

# A separate socket uses the same reference motion and club fitting as the game.
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
socket = rig.data.edit_bones.new('ClubSocket.R')
socket.head = source_rest['ClubSocket.R'].translation
socket.tail = socket.head + Vector((.04, 0, -.08))
socket.parent = rig.data.edit_bones[mapping['hand.R']]
socket.use_deform = False
bpy.ops.object.mode_set(mode='OBJECT')
rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
for bone in rig.pose.bones:
    bone.rotation_mode = 'QUATERNION'
# Close the original articulated fingers around the grip. Keep these authored
# local rotations constant under both moving wrist frames.
for side in ['R', 'L']:
    axis = (rest[bone_name('Index1', side)].translation - rest[bone_name('Little1', side)].translation).normalized()
    for finger in ['Index', 'Middle', 'Ring', 'Little']:
        for joint, degrees in [(1, 65), (2, 80), (3, 45)]:
            n = bone_name(finger + str(joint), side)
            local_axis = rest[n].to_quaternion().inverted() @ axis
            grip_pose[n] = Quaternion(local_axis, math.radians(degrees) * (1 if side=='R' else -1))
            rig.pose.bones[n].rotation_quaternion = grip_pose[n]
rig.animation_data_create()
scene.render.fps = FPS
scene.render.fps_base = 1

def update():
    bpy.context.view_layer.update()

def assign(name, matrix):
    rig.pose.bones[name].matrix = matrix
    update()

def delta(pose, name):
    return pose[name] @ source_rest[name].inverted()

def orient(name, start, end, reference):
    y = (end - start).normalized()
    x = reference.col[0].to_3d()
    x = x - y * x.dot(y)
    if x.length < .0001:
        x = y.cross(Vector((0, 0, 1)))
    x.normalize()
    z = x.cross(y).normalized()
    matrix = Matrix((x, y, z)).transposed().to_4x4()
    matrix.translation = start
    assign(name, matrix)

def solve(first, second, start, end, pole, reference):
    # Imported VRM edit-bone display lengths are not anatomical lengths. Use
    # joint origins, which are the actual skin bind chain.
    a = (rest[second].translation - rest[first].translation).length
    side = first.split('_')[2]
    terminal = mapping['hand.' + side] if 'UpperArm' in first else mapping['foot.' + side]
    b = (rest[terminal].translation - rest[second].translation).length
    difference = end - start
    length = max(abs(a-b)+.0001, min(difference.length, a+b-.0001))
    direction = difference.normalized()
    along = (a*a-b*b+length*length)/(2*length)
    height = math.sqrt(max(0, a*a-along*along))
    bend = pole-start
    bend -= direction*bend.dot(direction)
    bend.normalize()
    joint = start+direction*along+bend*height
    # Match original joint direction, rather than the importer's display tail.
    def frame(name, p, q, rest_end):
        old_direction = (rest_end-rest[name].translation).normalized()
        rotation = old_direction.rotation_difference((q-p).normalized()).to_matrix().to_4x4()
        matrix = rotation @ rest[name]
        matrix.translation = p
        assign(name, matrix)
    frame(first, start, joint, rest[second].translation)
    frame(second, joint, end, rest[terminal].translation)

animated = set(mapping.values()) | set(grip_pose) | {'J_Bip_C_UpperChest', 'ClubSocket.R'}
hand_reference = {}
for side in ['R', 'L']:
    hand = mapping['hand.'+side]
    # Align the wrist-to-middle-finger axis with the reference hand axis.
    middle = bone_name('Middle1', side)
    if middle not in rest:
        middle = next(n for n in rest if n.startswith('J_Bip_'+side+'_Middle'))
    original = (rest[middle].translation-rest[hand].translation).normalized()
    desired = (authored_rest['hand.'+side] @ Vector((0, 1, 0, 0))).to_3d().normalized()
    rotation = original.rotation_difference(desired).to_matrix().to_4x4()
    hand_reference[side] = rotation @ rest[hand]
    hand_reference[side].translation = source_rest['hand.'+side].translation

for name, samples in motion.items():
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    previous = {}
    for i, pose in enumerate(samples):
        rig.animation_data.action = None
        scene.frame_set(i+1)
        for old in ['hips', 'spine', 'chest']:
            assign(mapping[old], delta(pose, old) @ rest[mapping[old]])
        assign('J_Bip_C_UpperChest', delta(pose, 'chest') @ rest['J_Bip_C_UpperChest'])
        for old in ['neck', 'head']:
            assign(mapping[old], delta(pose, old) @ rest[mapping[old]])
        for side in ['R', 'L']:
            shoulder = mapping['shoulder.'+side]
            assign(shoulder, delta(pose, 'shoulder.'+side) @ rest[shoulder])
            upper = mapping['upper_arm.'+side]
            start = rig.pose.bones[upper].head.copy()
            hand = delta(pose, 'hand.'+side) @ hand_reference[side]
            solve(upper, mapping['forearm.'+side], start, hand.translation,
                  start+Vector((.1, -.18 if side=='R' else .18, -.45)), hand)
            assign(mapping['hand.'+side], hand)
            foot_name = mapping['foot.'+side]
            foot = delta(pose, 'foot.'+side) @ rest[foot_name]
            foot.translation.y += source_rest['foot.'+side].translation.y - rest[foot_name].translation.y
            thigh = mapping['thigh.'+side]
            hip = rig.pose.bones[thigh].head.copy()
            solve(thigh, mapping['shin.'+side], hip, foot.translation,
                  hip+Vector((.4, 0, -.3)), foot)
            assign(foot_name, foot)
        assign('ClubSocket.R', delta(pose, 'ClubSocket.R') @ authored_rest['ClubSocket.R'])
        for n, rotation in grip_pose.items():
            rig.pose.bones[n].rotation_quaternion = rotation
        values = {n: (rig.pose.bones[n].location.copy(), rig.pose.bones[n].rotation_quaternion.copy()) for n in animated}
        rig.animation_data.action = action
        if action.slots:
            rig.animation_data.action_slot = action.slots[0]
        for n, (location, rotation) in values.items():
            if n in previous:
                rotation.make_compatible(previous[n])
            bone = rig.pose.bones[n]
            bone.location = location
            bone.rotation_quaternion = rotation
            previous[n] = rotation.copy()
            for path in ['location', 'rotation_quaternion']:
                bone.keyframe_insert(data_path=path, frame=i+1, group=n)
    for layer in action.layers:
        for strip in layer.strips:
            bag = strip.channelbag(action.slots[0])
            if bag:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = 'LINEAR'
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, action)
    strip.action_slot = action.slots[0]
    track.mute = True
    print('ROI_BAKED', name, flush=True)

rig.animation_data.action = bpy.data.actions['Idle']
rig.animation_data.action_slot = rig.animation_data.action.slots[0]
scene.frame_set(1)
rig['motion_source'] = 'Local Aster golf actions, adapted to ROI. Not Pangya animation extraction.'
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
for obj in meshes:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
output = D / 'roi-golf.glb'
runtime = REPO / 'public/assets/characters/roi_golf.glb'
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', use_selection=True,
    export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
    export_frame_range=False, export_anim_slide_to_zero=True, export_skins=True,
    export_def_bones=False, export_apply=False, export_yup=True, export_morph=False,
    export_extras=True)
pending = runtime.with_suffix('.pending')
shutil.copyfile(output, pending)
pending.replace(runtime)
for image in bpy.data.images:
    if image.has_data:
        image.pack()
bpy.ops.wm.save_as_mainfile(filepath=str(D / 'roi-golf.blend'))
(D/'build-report.json').write_text(json.dumps({'source': str(INPUT), 'runtime': str(runtime),
    'fps': FPS, 'clips': DURATIONS, 'bones': len(rig.data.bones), 'mesh_objects': len(meshes),
    'motion_source': rig['motion_source']}, indent=2)+'\n')
print('ROI_COMPLETE', output, flush=True)
