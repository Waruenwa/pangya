"""PR #3.2 Phase 2A: recover an authoring scene from the reviewed static GLB.

Run with Blender --background --factory-startup --python scripts/rig_golfer.py.
No runtime files are written. The address pose is the armature rest pose.
"""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

BASE = Path(__file__).resolve().parents[1]
REPO = BASE.parents[1]
OUTPUT = BASE / 'candidates' / 'phase2a'
SOURCE = REPO / 'public/assets/characters/golfer_male_01.glb'
CLUB = REPO / 'public/assets/clubs/driver_01.glb'
CANDIDATE = OUTPUT / 'golfer_male_01_rigged.candidate.glb'
BLEND = BASE / 'golfer_male_01_rigged.blend'
HASHES = {
    SOURCE: '28eeb3148e97b54ef1a726371dad41fa13b3cc15d9a8db66dd562695471c31dd',
    CLUB: '30a9cb8d54da12596c5282abd6391ecbf0e2ffea03c09f4bc05e0cfff46b3b86',
}
ARGS = argparse.ArgumentParser()
ARGS.add_argument('--skip-render', action='store_true')
args = ARGS.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def update():
    bpy.context.view_layer.update()


def points(meshes):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    result = {}
    for obj in meshes:
        evaluated = obj.evaluated_get(depsgraph)
        result[obj.name] = [evaluated.matrix_world @ v.co for v in evaluated.data.vertices]
    return result


def nearest_error(a, b):
    tree = KDTree(len(b))
    for i, point in enumerate(b):
        tree.insert(point, i)
    tree.balance()
    return max(tree.find(point)[2] for point in a)


def material_signature(material):
    shader = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    return tuple(round(v, 5) for v in shader.inputs['Base Color'].default_value) + (
        round(shader.inputs['Metallic'].default_value, 5),
        round(shader.inputs['Roughness'].default_value, 5), material.use_backface_culling)


def smooth(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def blend_knots(value, knots):
    if value <= knots[0][0]:
        return {knots[0][1]: 1.0}
    for (lo, first), (hi, second) in zip(knots, knots[1:]):
        if value <= hi:
            t = smooth((value - lo) / (hi - lo))
            return {first: 1 - t, second: t}
    return {knots[-1][1]: 1.0}


def path_distance(point, joints):
    best = None
    distance = 0
    for start, end in zip(joints, joints[1:]):
        direction = end - start
        t = max(0, min(1, (point - start).dot(direction) / direction.length_squared))
        gap = (point - start - direction * t).length
        candidate = (gap, distance + t * direction.length)
        if best is None or candidate[0] < best[0]:
            best = candidate
        distance += direction.length
    return best[1]


def components(obj):
    """Find authored detail islands, welding split-normal duplicates logically only."""
    parents = list(range(len(obj.data.vertices)))

    def root(index):
        while parents[index] != index:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    def union(a, b):
        parents[root(a)] = root(b)

    positions = {}
    for vertex in obj.data.vertices:
        key = tuple(round(c, 5) for c in vertex.co)
        if key in positions:
            union(vertex.index, positions[key])
        positions[key] = vertex.index
    for edge in obj.data.edges:
        union(*edge.vertices)
    groups = {}
    for vertex in obj.data.vertices:
        groups.setdefault(root(vertex.index), []).append(vertex.index)
    return groups.values()


def reset_pose(rig):
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    update()


def probe(rig, meshes, bone_name, degrees, axis='X', planted=False):
    reset_pose(rig)
    before = points(meshes)
    socket_before = (rig.matrix_world @ rig.pose.bones['ClubSocket.R'].matrix).translation.copy()
    bone = rig.pose.bones[bone_name]
    bone.rotation_mode = 'XYZ'
    bone.rotation_euler['XYZ'.index(axis)] = math.radians(degrees)
    update()
    after = points(meshes)
    maximum = max((p - q).length for name in before for p, q in zip(before[name], after[name]))
    require(maximum > .005, f'{bone_name}: no meaningful deformation')
    foot_motion = max((p - q).length for obj in meshes if 'Leg_' in obj.name
                      for p, q, v in zip(before[obj.name], after[obj.name], obj.data.vertices)
                      if v.co.z < .12)
    if planted:
        require(foot_motion < 1e-6, f'{bone_name}: upper-body probe moved the feet')
    max_edge_ratio = 0
    for obj in meshes:
        for edge in obj.data.edges:
            i, j = edge.vertices
            old = (before[obj.name][i] - before[obj.name][j]).length
            new = (after[obj.name][i] - after[obj.name][j]).length
            require(math.isfinite(new), f'{bone_name}: nonfinite vertex')
            if old > .002:
                max_edge_ratio = max(max_edge_ratio, new / old)
    require(max_edge_ratio < 2, f'{bone_name}: excessive edge stretching: {max_edge_ratio}')
    socket_after = (rig.matrix_world @ rig.pose.bones['ClubSocket.R'].matrix).translation
    return dict(bone=bone_name, degrees=degrees, local_axis=axis,
                maximum_vertex_displacement_m=maximum, maximum_edge_stretch_ratio=max_edge_ratio,
                foot_displacement_m=foot_motion, feet_expected_planted=planted,
                socket_displacement_m=(socket_after - socket_before).length)


def setup_preview():
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.display.shading.background_type = 'WORLD'
    scene.world.color = (.14, .14, .14)
    scene.render.resolution_x = 960
    scene.render.resolution_y = 960
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    camera_data = bpy.data.cameras.new('RigValidationCamera')
    camera = bpy.data.objects.new('RigValidationCamera', camera_data)
    scene.collection.objects.link(camera)
    camera_data.type = 'ORTHO'
    camera_data.ortho_scale = 2.6
    scene.camera = camera
    camera.location = (4, -6, 2.8)
    camera.rotation_euler = (Vector((.17, 0, 1.02)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    return camera


def render(camera, filename, side=False):
    camera.location = (5, .0, 2.1) if side else (4, -6, 2.8)
    camera.rotation_euler = (Vector((.17, 0, 1.02)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.render.filepath = str(OUTPUT / filename)
    bpy.ops.render.render(write_still=True)


OUTPUT.mkdir(parents=True, exist_ok=True)
report = dict(phase='PR #3.2 Phase 2A', blender=bpy.app.version_string,
              blender_executable=bpy.app.binary_path, source=str(SOURCE.relative_to(REPO)),
              source_sha256=sha(SOURCE), candidate=str(CANDIDATE.relative_to(REPO)),
              blend=str(BLEND.relative_to(REPO)), checks={}, limitations=[
                  'Recovered authoring source from runtime GLB, not the missing original Blender scene.',
                  'Address is the rest pose; no actions, keyframes, swing animation or controller.',
                  'Analytic region weights, maximum two influences; no fingers or facial bones.',
                  'Knee flexion probe is unplanted FK; planted lower-body motion needs future IK/pose work.',
                  'Small independent probe rotations validate a candidate, not a full golf-swing range.',
                  'Runtime integration must retain the rig instead of merging skinned meshes.',
              ])
for path, expected in HASHES.items():
    require(sha(path) == expected, f'Unexpected runtime asset baseline: {path}')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(SOURCE))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
anchors = [o for o in bpy.context.scene.objects if o.type == 'EMPTY']
require(len(meshes) == 6, 'Expected six original mesh regions')
original = points(meshes)
topology = {o.name: (len(o.data.vertices), len(o.data.polygons)) for o in meshes}
materials = {m.name: material_signature(m) for o in meshes for m in o.data.materials}
require(len(materials) == 9, 'Expected original nine materials')
original_triangles = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)

armature = bpy.data.armatures.new('Golfer_Humanoid_Address_Rig')
rig = bpy.data.objects.new('Golfer_Rig', armature)
bpy.context.scene.collection.objects.link(rig)
rig.show_in_front = True
rig['phase'] = 'PR #3.2 Phase 2A candidate; address bind pose, no animations'
rig['coordinates'] = 'Blender metres: +Z up, +X facing; anatomical right = -Y (Near)'
rig['source_sha256'] = sha(SOURCE)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')


def bone(name, head, tail, parent=None, deform=True):
    item = armature.edit_bones.new(name)
    item.head, item.tail = head, tail
    item.use_deform = deform
    if parent:
        item.parent = armature.edit_bones[parent]
    return item


bone('root', (0, 0, 0), (0, 0, .2), deform=False)
bone('hips', (0, 0, .98), (0, 0, 1.10), 'root')
bone('spine', (0, 0, 1.10), (.04, 0, 1.28), 'hips')
bone('chest', (.04, 0, 1.28), (.07, 0, 1.44), 'spine')
bone('neck', (.07, 0, 1.44), (.09, 0, 1.55), 'chest')
bone('head', (.09, 0, 1.55), (.13, 0, 1.90), 'neck')
arm_paths = {}
for side, region, sign, elbow_x, wrist in [
    ('R', 'Near', -1, .16, (.405, -.025, 1.015)),
    ('L', 'Far', 1, .23, (.445, .025, .945)),
]:
    shoulder = (.05, sign * .19, 1.43)
    elbow = (elbow_x, sign * .24, 1.18)
    hand = (.43, -.003, .998) if side == 'R' else (.466, .004, .922)
    arm_paths[region] = [Vector(p) for p in (shoulder, elbow, wrist, hand)]
    bone('shoulder.' + side, (.07, 0, 1.44), shoulder, 'chest')
    bone('upper_arm.' + side, shoulder, elbow, 'shoulder.' + side)
    bone('forearm.' + side, elbow, wrist, 'upper_arm.' + side)
    bone('hand.' + side, wrist, hand, 'forearm.' + side)
    bone('thigh.' + side, (-.04, sign * .12, .99), (-.065, sign * .23, .55), 'hips')
    bone('shin.' + side, (-.065, sign * .23, .55), (0, sign * .24, .16), 'thigh.' + side)
    bone('foot.' + side, (0, sign * .24, .16), (.18, sign * .24, .07), 'shin.' + side)
grip = bpy.data.objects['Club_Grip_Anchor'].matrix_world.translation.copy()
face = Vector((.86, -.2033333333, .075))
bone('ClubSocket.R', grip, grip + (face - grip).normalized() * .08, 'hand.R', deform=False)
bpy.ops.object.mode_set(mode='OBJECT')

for obj in meshes:
    modifier = obj.modifiers.new('Humanoid skin (glTF linear blend)', 'ARMATURE')
    modifier.object = rig
    # glTF uses linear blend skinning; keep Blender and runtime deformation equal.
    modifier.use_deform_preserve_volume = False
    for name in [b.name for b in armature.bones if b.use_deform]:
        obj.vertex_groups.new(name=name)
    hand_vertices = set()
    if 'Arm_' in obj.name:
        region = 'Near' if 'Near' in obj.name else 'Far'
        wrist = arm_paths[region][2]
        for indices in components(obj):
            if max(obj.data.vertices[i].co.z for i in indices) < wrist.z + .07:
                hand_vertices.update(indices)
    for vertex in obj.data.vertices:
        p = obj.matrix_world @ vertex.co
        if obj.name == 'Golfer_Head':
            weights = {'head': 1}
        elif obj.name == 'Golfer_Body':
            weights = blend_knots(p.z, [(1.02, 'hips'), (1.16, 'spine'), (1.38, 'chest'),
                                        (1.49, 'neck'), (1.57, 'head')])
        elif 'Leg_' in obj.name:
            side = 'R' if 'Near' in obj.name else 'L'
            weights = blend_knots(p.z, [(.13, 'foot.' + side), (.25, 'shin.' + side),
                                        (.44, 'shin.' + side), (.68, 'thigh.' + side),
                                        (.86, 'thigh.' + side), (1.03, 'hips')])
        else:
            region = 'Near' if 'Near' in obj.name else 'Far'
            side = 'R' if region == 'Near' else 'L'
            path = arm_paths[region]
            upper = (path[1] - path[0]).length
            fore = (path[2] - path[1]).length
            distance = path_distance(p, path)
            # Whole glove/cuff detail islands stay rigid with the hand. Sleeve
            # and contrasting trim use one continuous field, avoiding a hard
            # per-vertex cutoff across a sleeve ring at the wrist.
            weights = ({'hand.' + side: 1} if vertex.index in hand_vertices else blend_knots(distance, [
                (0, 'shoulder.' + side), (.075, 'upper_arm.' + side),
                (upper - .085, 'upper_arm.' + side), (upper + .085, 'forearm.' + side),
                (upper + fore - .09, 'forearm.' + side), (upper + fore, 'hand.' + side)]))
        weights = {name: weight for name, weight in weights.items() if weight > 1e-8}
        total = sum(weights.values())
        for name, weight in weights.items():
            obj.vertex_groups[name].add([vertex.index], weight / total, 'REPLACE')
    obj['skin_method'] = 'Region-limited analytic smooth weights; rigid head/glove detail'
update()

neutral = points(meshes)
neutral_error = max((p - q).length for name in original for p, q in zip(original[name], neutral[name]))
require(neutral_error < 1e-6, f'Bind pose changed original vertices: {neutral_error}')
require(topology == {o.name: (len(o.data.vertices), len(o.data.polygons)) for o in meshes}, 'Topology changed')
require(materials == {m.name: material_signature(m) for o in meshes for m in o.data.materials}, 'Materials changed')
influences = [len(v.groups) for o in meshes for v in o.data.vertices]
normalization_error = max(abs(sum(g.weight for g in v.groups) - 1) for o in meshes for v in o.data.vertices)
require(min(influences) > 0 and max(influences) <= 4, 'Missing weights or excess influences')
require(normalization_error < 1e-6, 'Weights are not normalized')
foot_min = {o.name: min(p.z for p in neutral[o.name]) for o in meshes if 'Leg_' in o.name}
require(all(abs(z) < .01 for z in foot_min.values()), 'Feet not near source ground plane')
report['checks']['bind_pose'] = dict(maximum_vertex_error_m=neutral_error,
    topology_preserved=True, materials_preserved=True, original_triangles=original_triangles,
    vertex_count=sum(len(o.data.vertices) for o in meshes), maximum_influences=max(influences),
    maximum_normalization_error=normalization_error, foot_sole_heights_m=foot_min)
report['bones'] = [dict(name=b.name, parent=b.parent.name if b.parent else None,
                        deform=b.use_deform, head=list(b.head_local), tail=list(b.tail_local)) for b in armature.bones]

# Attach an unexported reference copy of the existing driver. It is a fitting aid,
# not part of the candidate character asset and never replaces the runtime club.
before_club = set(bpy.context.scene.objects)
bpy.ops.import_scene.gltf(filepath=str(CLUB))
reference = set(bpy.context.scene.objects) - before_club
club_grip = next(o for o in reference if o.name.startswith('Socket_Grip_Center'))
club_face = next(o for o in reference if o.name.startswith('Socket_Face_Center'))
direction = club_face.matrix_world.translation - club_grip.matrix_world.translation
rotation = direction.rotation_difference(face - grip)
fitting = Matrix.Translation(grip) @ rotation.to_matrix().to_4x4() @ Matrix.Scale((face - grip).length / direction.length, 4) @ Matrix.Translation(-club_grip.matrix_world.translation)
club_mount = bpy.data.objects.new('Club_Reference_Mount', None)
bpy.context.scene.collection.objects.link(club_mount)
club_mount.parent = rig
club_mount.parent_type = 'BONE'
club_mount.parent_bone = 'ClubSocket.R'
update()
club_mount.matrix_world = Matrix.Identity(4)
update()
for obj in reference:
    if obj.parent not in reference:
        world = fitting @ obj.matrix_world
        obj.parent = club_mount
        obj.matrix_world = world
update()
grip_error = (club_grip.matrix_world.translation - grip).length
face_error = (club_face.matrix_world.translation - face).length
socket_error = ((rig.matrix_world @ rig.pose.bones['ClubSocket.R'].matrix).translation - grip).length
require(max(grip_error, face_error, socket_error) < 1e-6, 'Club reference/socket fitting failed')
report['checks']['club_socket'] = dict(bone='ClubSocket.R', parent='hand.R',
    rest_position_blender_m=list(grip), local_y_axis='towards existing club-face target',
    grip_error_m=grip_error, face_error_m=face_error, socket_error_m=socket_error,
    preview_club_exported=False)

camera = setup_preview()
if not args.skip_render:
    render(camera, 'address-three-quarter.png')
    render(camera, 'address-front.png', side=True)
probes = []
for name, degrees, axis, planted in [
    ('hips', 8, 'Z', False), ('spine', 10, 'Y', True), ('neck', 10, 'Y', True),
    ('shoulder.R', 12, 'Z', True), ('shoulder.L', 12, 'Z', True),
    ('forearm.R', 30, 'X', True), ('forearm.L', 30, 'X', True),
    ('upper_arm.R', 15, 'Z', True), ('upper_arm.L', 15, 'Z', True),
    ('hand.R', 12, 'Y', True), ('hand.L', 12, 'Y', True),
    ('chest', 12, 'Y', True), ('head', 15, 'Y', True),
    ('thigh.R', 15, 'X', False), ('thigh.L', 15, 'X', False),
    ('shin.R', 25, 'X', False), ('shin.L', 25, 'X', False),
    ('foot.R', 10, 'X', False), ('foot.L', 10, 'X', False),
]:
    row = probe(rig, meshes, name, degrees, axis, planted)
    # Confirm the preview club socket follows the hand, including its fixed offset.
    update()
    expected_grip = (rig.matrix_world @ rig.pose.bones['ClubSocket.R'].matrix).translation
    row['preview_grip_error_m'] = (club_grip.matrix_world.translation - expected_grip).length
    require(row['preview_grip_error_m'] < 1e-6, 'Preview club detached during pose probe')
    probes.append(row)
    if not args.skip_render and name in ['forearm.R', 'chest', 'shin.R']:
        render(camera, 'probe-' + name.replace('.', '-') + '.png')
reset_pose(rig)
report['checks']['deformation_probes'] = probes
require(not bpy.data.actions, 'Phase 2A must not create animations')

bpy.ops.object.select_all(action='DESELECT')
for obj in [rig, *meshes, *anchors]:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=str(CANDIDATE), export_format='GLB', use_selection=True,
    export_animations=False, export_skins=True, export_def_bones=False,
    export_apply=False, export_yup=True, export_extras=True)
bpy.context.scene.render.filepath = '//candidates/phase2a/address-three-quarter.png'
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_location = Vector((.17, 0, 1.02))
            area.spaces.active.region_3d.view_distance = 3.2
            area.spaces.active.region_3d.view_rotation = camera.rotation_euler.to_quaternion()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))

raw = CANDIDATE.read_bytes()
gltf = json.loads(raw[20:20 + struct.unpack_from('<I', raw, 12)[0]])
require(len(gltf.get('skins', [])) > 0, 'Export lost skins')
require(len(gltf['meshes']) == 6 and len(gltf['materials']) == 9, 'Export changed character regions/materials or included reference club')
require(not gltf.get('animations'), 'Export unexpectedly contains animations')
for mesh in gltf['meshes']:
    for primitive in mesh['primitives']:
        require('JOINTS_0' in primitive['attributes'] and 'WEIGHTS_0' in primitive['attributes'], 'Missing skin attributes')
require(any(n.get('name') == 'ClubSocket.R' for n in gltf['nodes']), 'Socket lost at export')
report['checks']['export'] = dict(skins=len(gltf['skins']),
    joints_per_skin=[len(s['joints']) for s in gltf['skins']], meshes=len(gltf['meshes']),
    materials=len(gltf['materials']), animations=len(gltf.get('animations', [])),
    sha256=sha(CANDIDATE), bytes=len(raw))

# Independently reimport the GLB to catch exporter/bind-matrix mistakes.
reimport_scene = bpy.data.scenes.new('CandidateReimportValidation')
bpy.context.window.scene = reimport_scene
bpy.ops.import_scene.gltf(filepath=str(CANDIDATE))
# Blender's importer adds an Icosphere custom bone display shape; it is not a
# character mesh and is not present in the GLB. Select the actual skinned regions.
reimport_meshes = [o for o in reimport_scene.objects if o.type == 'MESH'
                  and any(m.type == 'ARMATURE' for m in o.modifiers)]
require(len(reimport_meshes) == 6, 'Reimport lost a skinned mesh region')
reimport_rig = next(o for o in reimport_scene.objects if o.type == 'ARMATURE')
update()
before_points = [p for group in neutral.values() for p in group]
after_points = [p for group in points(reimport_meshes).values() for p in group]
error = max(nearest_error(before_points, after_points), nearest_error(after_points, before_points))
require(error < 1e-5, f'Reimport changed bind pose: {error}')
require(Counter(materials.values()) == Counter(material_signature(m) for m in {m for o in reimport_meshes for m in o.data.materials}), 'Reimport changed material values')
require(original_triangles == sum(len(p.vertices) - 2 for o in reimport_meshes for p in o.data.polygons), 'Reimport changed triangle count')
reimport_grip = (reimport_rig.matrix_world @ reimport_rig.pose.bones['ClubSocket.R'].matrix).translation
require((reimport_grip - grip).length < 1e-5, 'Reimport moved socket')
reimport_probe = probe(reimport_rig, reimport_meshes, 'forearm.R', 30, 'X', True)
require(reimport_probe['socket_displacement_m'] > .01, 'Exported socket does not follow hand')
report['checks']['reimport'] = dict(maximum_nearest_vertex_error_m=error,
    material_values_preserved=True, triangle_count_preserved=True,
    socket_error_m=(reimport_grip - grip).length, probe=reimport_probe)
for path, expected in HASHES.items():
    require(sha(path) == expected, 'Runtime fallback was overwritten')
report['checks']['runtime_fallbacks_unchanged'] = True
report['status'] = 'PASS'
(OUTPUT / 'rig-validation.json').write_text(json.dumps(report, indent=2) + '\n')
print('RIG_VALIDATION_PASS', json.dumps(report['checks']))
