"""PR #3.2 Phase 2B authoring only: bake a shared two-hand swing to the Phase 2A rig.

Blender --background --python-exit-code 1 --python tools/blender/scripts/animate_golfer.py
The original .blend, Phase 2A candidate and all runtime assets remain untouched.
"""
import hashlib
import json
import math
from pathlib import Path
import struct

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

BASE = Path(__file__).resolve().parents[1]
REPO = BASE.parents[1]
OUT = BASE / 'candidates/phase2b'
INPUT = BASE / 'golfer_male_01_rigged.blend'
BLEND = BASE / 'golfer_male_01_animated.blend'
GLB = OUT / 'golfer_male_01_animated.candidate.glb'
OUT.mkdir(parents=True, exist_ok=True)


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def update():
    bpy.context.view_layer.update()


def around(point, rotation):
    return Matrix.Translation(point) @ rotation @ Matrix.Translation(-point)


def rotate(point, angle, axis='Z'):
    return around(point, Matrix.Rotation(math.radians(angle), 4, axis))


def smooth(t):
    t = max(0., min(1., t))
    return t * t * t * (t * (6 * t - 15) + 10)


def mix(a, b, t):
    return {key: a[key] * (1 - t) + b[key] * t for key in a}


protected = [INPUT, BASE / 'candidates/phase2a/golfer_male_01_rigged.candidate.glb',
             REPO / 'public/assets/characters/golfer_male_01.glb',
             REPO / 'public/assets/clubs/driver_01.glb']
hashes = {str(path.relative_to(REPO)): sha(path) for path in protected}
bpy.ops.wm.open_mainfile(filepath=str(INPUT))
scene = bpy.context.scene
scene.render.fps = 60
scene.render.fps_base = 1
rig = bpy.data.objects['Golfer_Rig']
require(len(rig.data.bones) == 21 and not bpy.data.actions, 'Expected untouched Phase 2A rig')
meshes = [o for o in scene.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
require(len(meshes) == 6, 'Expected six original regions')
rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
raw_positions = {o.name: [o.matrix_world @ v.co for v in o.data.vertices] for o in meshes}
topology = {o.name: (len(o.data.vertices), len(o.data.polygons)) for o in meshes}
material_ids = {m.name for o in meshes for m in o.data.materials}
root_anchors = [o for o in scene.objects if o.type == 'EMPTY' and o.name in [
    'Golfer_Mockup_Root', 'Address_Ball_Anchor', 'Club_Grip_Anchor',
    'Foot_Near_Anchor', 'Foot_Far_Anchor', 'Shoulder_Near_Anchor', 'Shoulder_Far_Anchor']]
for bone in rig.pose.bones:
    bone.rotation_mode = 'QUATERNION'
    bone.matrix_basis = Matrix.Identity(4)
update()

# Let the upper lateral jacket follow the clavicle during raised-arm poses.
# These are weight-only refinements; rest vertices, normals and materials stay
# untouched. Up to three influences remain within glTF's standard four slots.
body = bpy.data.objects['Golfer_Body']
for vertex in body.data.vertices:
    p = vertex.co
    factor = .55 * smooth((abs(p.y) - .10) / .12) * smooth((p.z - 1.20) / .22)
    if factor <= 1e-6:
        continue
    existing = [(g.group, g.weight) for g in vertex.groups]
    for index, weight in existing:
        body.vertex_groups[index].add([vertex.index], weight * (1 - factor), 'REPLACE')
    body.vertex_groups['shoulder.' + ('R' if p.y < 0 else 'L')].add([vertex.index], factor, 'REPLACE')

# The club and both palm frames undergo exactly the same rigid transform. Arms
# solve to the moving wrists, rather than letting two independent FK hands drift.
GRIP = rest['ClubSocket.R'].translation.copy()
FACE = Vector((.86, -.2033333333, .075))
BALL = bpy.data.objects['Address_Ball_Anchor'].matrix_world.translation.copy()
RADIUS = .22 / 3
CONTACT = BALL + Vector((0, -RADIUS, 0))
PIVOT = Vector((.05, 0, 1.36))
AXIS = Vector((.903, 0, .429)).normalized()
TOES = {}
for side, region in [('R', 'Near'), ('L', 'Far')]:
    obj = bpy.data.objects['Golfer_Leg_' + region]
    sole = [p for p in raw_positions[obj.name] if p.z < .012]
    front = max(p.x for p in sole)
    toe_points = [p for p in sole if p.x > front - .0001]
    TOES[side] = sum(toe_points, Vector()) / len(toe_points)

# The old static fitting aligned grip/face centres but left the striking face
# pointing away from the ball. Correct only the reference club's roll about its
# own shaft. This preserves both centres and the existing socket's bone offset.
plate = bpy.data.objects['Face_Titanium_Striking_Plate']
front = [(plate.matrix_world.to_3x3() @ p.normal).normalized() * p.area
         for p in plate.data.polygons
         if (plate.matrix_world.to_3x3() @ p.normal).normalized().y < -.5]
normal = sum(front, Vector()).normalized()
shaft = (FACE - GRIP).normalized()
a = (normal - shaft * normal.dot(shaft)).normalized()
b = (Vector((0, 1, 0)) - shaft * shaft.y).normalized()
club_roll = math.atan2(shaft.dot(a.cross(b)), a.dot(b))
roll_matrix = around(GRIP, Matrix.Rotation(club_roll, 4, shaft))
mount = bpy.data.objects['Club_Reference_Mount']
for obj in list(mount.children):
    obj.matrix_world = roll_matrix @ obj.matrix_world
update()
REST_FACE_NORMAL = (roll_matrix.to_3x3() @ normal).normalized()
require(REST_FACE_NORMAL.y > .90, 'Club face points away from shot direction')
rig['driver_shaft_roll_correction_radians'] = club_roll

READY = dict(angle=0, hips=0, chest=0, shift=0, dip=-.012, heel=0, contact=0)
ADDRESS = dict(READY, dip=-.024)
TOP = dict(angle=-132, hips=-16, chest=-38, shift=-.025, dip=-.030, heel=0, contact=0)
PRE = dict(angle=-16, hips=14, chest=10, shift=.015, dip=-.030, heel=0, contact=1)
POST = dict(angle=16, hips=22, chest=18, shift=.025, dip=-.026, heel=0, contact=1)
FINISH = dict(angle=132, hips=35, chest=60, shift=.035, dip=-.015, heel=18, contact=1)
CLIPS = [('Idle', 180), ('Address', 48), ('Backswing', 72),
         ('Downswing', 24), ('Impact', 4), ('FollowThrough', 84)]


def parameters(name, t):
    if name == 'Idle':
        p = dict(READY)
        p['dip'] += .004 * (1 - math.cos(2 * math.pi * t)) / 2
        p['chest'] = .45 * math.sin(2 * math.pi * t)
        return p
    if name == 'Address':
        return mix(READY, ADDRESS, smooth(t))
    if name == 'Backswing':
        return mix(ADDRESS, TOP, smooth(min(t / .93, 1)))
    if name == 'Downswing':
        return mix(TOP, PRE, t ** 1.45)
    if name == 'Impact':
        return mix(PRE, POST, t)
    # Quick release, then a readable, balanced finish hold. Heel lift is delayed
    # until the ball has been struck; the lead foot never moves.
    p = mix(POST, FINISH, 1 - (1 - min(t / (60 / 84), 1)) ** 4)
    p['heel'] = FINISH['heel'] * smooth((t - .12) / .48)
    return p


def orient_bone(name, head, tail, roll_delta=None):
    original = rig.data.bones[name]
    rotation = (original.tail_local - original.head_local).rotation_difference(tail - head)
    matrix = rotation.to_matrix().to_4x4() @ rest[name]
    if roll_delta is not None:
        y = (tail - head).normalized()
        x = (roll_delta @ rest[name]).col[0].to_3d()
        x = (x - y * x.dot(y)).normalized()
        z = x.cross(y).normalized()
        matrix = Matrix((x, y, z)).transposed().to_4x4()
    matrix.translation = head
    rig.pose.bones[name].matrix = matrix
    update()


def two_bone(first, second, shoulder, target, pole, first_roll=None, second_roll=None):
    a, b = rig.data.bones[first].length, rig.data.bones[second].length
    direction = target - shoulder
    distance = direction.length
    require(abs(a - b) + .00001 < distance < a + b - .00001,
            f'Unreachable {first}: {distance:.6f}, reach {a + b:.6f}')
    direction.normalize()
    along = (a * a - b * b + distance * distance) / (2 * distance)
    height = math.sqrt(max(0, a * a - along * along))
    bend = pole - shoulder
    bend -= direction * bend.dot(direction)
    require(bend.length > .001, f'Degenerate pole for {first}')
    bend.normalize()
    joint = shoulder + direction * along + bend * height
    orient_bone(first, shoulder, joint, first_roll)
    orient_bone(second, joint, target, second_roll)


def pose(p):
    # Explicit world-space transforms preserve the authored rolls and bind pose.
    hip_delta = Matrix.Translation((0, p['shift'], p['dip'])) @ rotate(rest['hips'].translation, p['hips'])
    spine_delta = hip_delta @ rotate(rest['spine'].translation, (p['chest'] - p['hips']) * .45)
    chest_delta = spine_delta @ rotate(rest['chest'].translation, (p['chest'] - p['hips']) * .55)
    track_ball = 1 - smooth((p['angle'] - 20) / 100)
    neck_delta = chest_delta @ rotate(rest['neck'].translation, -p['chest'] * .55 * track_ball)
    head_delta = neck_delta @ rotate(rest['head'].translation, -p['chest'] * .30 * track_ball)
    for name, delta in [('root', Matrix.Identity(4)), ('hips', hip_delta), ('spine', spine_delta),
                        ('chest', chest_delta), ('neck', neck_delta), ('head', head_delta)]:
        rig.pose.bones[name].matrix = delta @ rest[name]
        update()
    # A little inward arc gives the lead arm reach through the middle of takeaway.
    inward = -.055 * math.sin(math.radians(p['angle'])) ** 2
    contact_offset = (CONTACT - FACE) * p['contact']
    club_delta = Matrix.Translation(contact_offset + Vector((inward, 0, 0))) @ rotate(PIVOT, p['angle'], AXIS)
    # Keep the stylized path inside both finite arm reaches without stretching
    # bones. Any correction translates the shared club and both hands together.
    requested = club_delta.translation.copy()
    elevation = 22 * smooth((abs(p['angle']) - 25) / 100)
    clavicles = {side: chest_delta @ rotate(rest['shoulder.' + side].translation,
                 elevation * (-1 if side == 'R' else 1), 'X') for side in ['R', 'L']}
    for _ in range(12):
        for side in ['R', 'L']:
            shoulder = clavicles[side] @ rig.data.bones['upper_arm.' + side].head_local
            wrist = club_delta @ rest['hand.' + side].translation
            reach = sum(rig.data.bones[name + '.' + side].length for name in ['upper_arm', 'forearm']) - .015
            direction = wrist - shoulder
            if direction.length > reach:
                club_delta.translation -= direction.normalized() * (direction.length - reach)
    p['reach_correction'] = (club_delta.translation - requested).length
    require(p['reach_correction'] < .05, 'Swing path requires an excessive reach correction')
    for side in ['R', 'L']:
        rig.pose.bones['shoulder.' + side].matrix = clavicles[side] @ rest['shoulder.' + side]
        update()
        wrist = club_delta @ rest['hand.' + side]
        shoulder = clavicles[side] @ rig.data.bones['upper_arm.' + side].head_local
        pole = clavicles[side] @ rig.data.bones['forearm.' + side].head_local
        two_bone('upper_arm.' + side, 'forearm.' + side, shoulder, wrist.translation, pole,
                 clavicles[side], club_delta)
        rig.pose.bones['hand.' + side].matrix = wrist
        update()
        foot_delta = rotate(TOES[side], p['heel'], 'Y') if side == 'R' else Matrix.Identity(4)
        foot = foot_delta @ rest['foot.' + side]
        hip = hip_delta @ rig.data.bones['thigh.' + side].head_local
        knee = hip_delta @ rig.data.bones['shin.' + side].head_local
        two_bone('thigh.' + side, 'shin.' + side, hip, foot.translation, knee, hip_delta, foot_delta)
        rig.pose.bones['foot.' + side].matrix = foot
        update()
    # Socket inherits the right hand exactly; keep the original local offset.
    rig.pose.bones['ClubSocket.R'].matrix_basis = Matrix.Identity(4)
    update()
    return club_delta


def evaluated():
    deps = bpy.context.evaluated_depsgraph_get()
    return {o.name: [o.evaluated_get(deps).matrix_world @ v.co
                     for v in o.evaluated_get(deps).data.vertices] for o in meshes}


def metrics(delta, p, label):
    data = evaluated()
    hand_error = 0
    glove_error = 0
    for side in ['R', 'L']:
        expected = delta @ rest['hand.' + side]
        actual = rig.pose.bones['hand.' + side].matrix
        hand_error = max(hand_error, max(abs(expected[i][j] - actual[i][j]) for i in range(4) for j in range(4)))
        # Test actual skinned glove vertices, not only control transforms.
        obj = bpy.data.objects['Golfer_Arm_' + ('Near' if side == 'R' else 'Far')]
        group = obj.vertex_groups['hand.' + side].index
        for v in obj.data.vertices:
            if len(v.groups) == 1 and v.groups[0].group == group:
                glove_error = max(glove_error, (data[obj.name][v.index] - delta @ raw_positions[obj.name][v.index]).length)
    require(hand_error < 1e-5 and glove_error < 1e-5, f'{label}: detached hand/glove')
    socket = rig.pose.bones['ClubSocket.R'].matrix
    expected_socket = delta @ rest['ClubSocket.R']
    socket_error = max(abs(socket[i][j] - expected_socket[i][j]) for i in range(4) for j in range(4))
    require(socket_error < 1e-5, f'{label}: club attachment frame changed')
    sole_slide = 0
    min_sole = 1e9
    for side, region in [('R', 'Near'), ('L', 'Far')]:
        name = 'Golfer_Leg_' + region
        for index, point in enumerate(raw_positions[name]):
            if point.z < .12:
                min_sole = min(min_sole, data[name][index].z)
                if side == 'L' or p['heel'] == 0:
                    sole_slide = max(sole_slide, (data[name][index] - point).length)
    require(sole_slide < 1e-5 and min_sole > -.002, f'{label}: foot slide or penetration {sole_slide}, {min_sole}')
    toe = rig.pose.bones['foot.R'].matrix @ rest['foot.R'].inverted() @ TOES['R']
    toe_error = (toe - TOES['R']).length
    require(toe_error < 1e-5, f'{label}: trailing toe slides')
    max_stretch = 0
    for obj in meshes:
        for edge in obj.data.edges:
            a, b = edge.vertices
            old = (raw_positions[obj.name][a] - raw_positions[obj.name][b]).length
            if old > .002:
                ratio = (data[obj.name][a] - data[obj.name][b]).length / old
                require(math.isfinite(ratio), f'{label}: nonfinite deformation')
                max_stretch = max(max_stretch, ratio)
    # Ray test the shaft against torso, head and legs; hands/arms are deliberately
    # excluded from this check because they are the intended gripping geometry.
    grip, face = delta @ GRIP, delta @ FACE
    direction = face - grip
    start = grip + direction.normalized() * .11
    shaft_hits = []
    for obj in meshes:
        if 'Arm_' in obj.name:
            continue
        tree = BVHTree.FromPolygons(data[obj.name], [list(f.vertices) for f in obj.data.polygons])
        hit = tree.ray_cast(start, direction.normalized(), (face - start).length)
        if hit[0] is not None:
            shaft_hits.append(obj.name)
    require(not shaft_hits, f'{label}: shaft intersects {shaft_hits}')
    return dict(hand_matrix_error=hand_error, skinned_glove_error_m=glove_error,
                socket_matrix_error=socket_error, planted_sole_displacement_m=sole_slide,
                minimum_sole_height_m=min_sole, trailing_toe_error_m=toe_error,
                maximum_edge_stretch=max_stretch, shaft_body_intersections=shaft_hits,
                club_face_position=list(face), right_heel_degrees=p['heel'],
                reach_correction_m=p['reach_correction'])


report = dict(phase='PR #3.2 Phase 2B', blender=bpy.app.version_string, fps=60,
              source_hashes=hashes, clips=[], samples=[], bones=21, notes=[
                  'Shared rigid club frame, analytic two-bone arm/leg solve, baked at 60 Hz.',
                  'No vertex/topology/material edits; jacket shoulder weights refined, no game runtime changes.',
                  'Shaft ray tests exclude intended hand/arm contact; visual inspection also required.',
              ])
report['driver_roll_correction_radians'] = club_roll
report['impact_face_normal'] = list(REST_FACE_NORMAL)
rig.animation_data_create()
actions = {}
last_quaternions = {}
for name, intervals in CLIPS:
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data.action = action
    actions[name] = action
    last_quaternions.clear()
    for index in range(intervals + 1):
        frame = index + 1
        scene.frame_set(frame)
        p = parameters(name, index / intervals)
        delta = pose(p)
        for bone in rig.pose.bones:
            q = bone.rotation_quaternion.copy()
            if bone.name in last_quaternions:
                q.make_compatible(last_quaternions[bone.name])
            bone.rotation_quaternion = q
            last_quaternions[bone.name] = q.copy()
            for path in ['location', 'rotation_quaternion', 'scale']:
                bone.keyframe_insert(data_path=path, frame=frame, group=bone.name)
        if index % 6 == 0 or index in [intervals // 2, intervals]:
            row = metrics(delta, p, name + ':' + str(frame))
            report['samples'].append(dict(clip=name, frame=frame, **row))
    # Explicit linear interpolation matches the every-frame bake. The designed
    # easing is already in the sampled motion; Bezier handles would overshoot IK.
    for layer in action.layers:
        for strip in layer.strips:
            for slot in action.slots:
                bag = strip.channelbag(slot)
                if bag:
                    for curve in bag.fcurves:
                        for key in curve.keyframe_points:
                            key.interpolation = 'LINEAR'
    action['clip_seconds'] = intervals / 60
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, action)
    strip.action_slot = rig.animation_data.action_slot
    track.mute = True
    report['clips'].append(dict(name=name, frames=[1, intervals + 1], seconds=intervals / 60,
                                loop=name == 'Idle'))
    print('AUTHORED', name, intervals / 60, flush=True)

rig.animation_data.action = actions['Idle']
scene.frame_set(1)
scene.frame_start, scene.frame_end = 1, 181
update()
require(topology == {o.name: (len(o.data.vertices), len(o.data.polygons)) for o in meshes}, 'Topology changed')
require(material_ids == {m.name for o in meshes for m in o.data.materials}, 'Materials changed')
require(len(bpy.data.actions) == 6, 'Unexpected additional animation actions')

# Export the character and original landmarks only; the reference driver remains
# separate, attached in the Blender source through the unchanged right-hand socket.
bpy.ops.object.select_all(action='DESELECT')
for obj in [rig, *meshes, *root_anchors]:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=str(GLB), export_format='GLB', use_selection=True,
    export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
    export_frame_step=1, export_frame_range=False, export_anim_slide_to_zero=True,
    export_skins=True, export_def_bones=False, export_apply=False, export_yup=True, export_extras=True)
raw = GLB.read_bytes()
gltf = json.loads(raw[20:20 + struct.unpack_from('<I', raw, 12)[0]])
require(set(a['name'] for a in gltf.get('animations', [])) == set(actions), 'Export did not contain the six named clips')
require(len(gltf['meshes']) == 6 and len(gltf['materials']) == 9 and len(gltf['skins']) == 1, 'Export changed asset structure')
report['candidate_sha256'] = sha(GLB)
report['candidate_bytes'] = len(raw)
scene.render.filepath = '//candidates/phase2b/preview.png'
scene.camera.data.ortho_scale = 3.6
scene.camera.location = (4, -6, 3)
scene.camera.rotation_euler = (Vector((.08, 0, 1.25)) - scene.camera.location).to_track_quat('-Z', 'Y').to_euler()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
for path in protected:
    require(hashes[str(path.relative_to(REPO))] == sha(path), f'Protected asset changed: {path}')
report['protected_assets_unchanged'] = True
report['status'] = 'AUTHORED_PENDING_REIMPORT'
(OUT / 'animation-validation.json').write_text(json.dumps(report, indent=2) + '\n')
print('ANIMATION_AUTHORING_COMPLETE', report['candidate_sha256'], flush=True)
