"""Independent source/export/reimport checks and visual QA for Phase 2B.

Add -- --video for a 30 fps Blender-rendered MP4; --skip-render omits all renders.
"""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'candidates/phase2b'
parser = argparse.ArgumentParser()
parser.add_argument('--skip-render', action='store_true')
parser.add_argument('--video', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
report = json.loads((OUT / 'animation-validation.json').read_text())
glb = OUT / 'golfer_male_01_animated.candidate.glb'
require_hash = hashlib.sha256(glb.read_bytes()).hexdigest()
assert require_hash == report['candidate_sha256']


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def set_action(rig, name, frame):
    rig.animation_data.action = bpy.data.actions[name]
    rig.animation_data.action_slot = bpy.data.actions[name].slots[0]
    bpy.context.scene.frame_set(math.floor(frame), subframe=frame - math.floor(frame))
    bpy.context.view_layer.update()


def points(meshes):
    deps = bpy.context.evaluated_depsgraph_get()
    return [obj.evaluated_get(deps).matrix_world @ vertex.co for obj in meshes
            for vertex in obj.evaluated_get(deps).data.vertices]


def error(a, b):
    tree = KDTree(len(b))
    for i, p in enumerate(b):
        tree.insert(p, i)
    tree.balance()
    return max(tree.find(p)[2] for p in a)


def mat_signature(material):
    p = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    return tuple(round(x, 5) for x in p.inputs['Base Color'].default_value) + (
        round(p.inputs['Metallic'].default_value, 5), round(p.inputs['Roughness'].default_value, 5))


bpy.ops.wm.open_mainfile(filepath=str(BASE / 'golfer_male_01_animated.blend'))
scene = bpy.context.scene
rig = bpy.data.objects['Golfer_Rig']
meshes = [o for o in scene.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
require(len(rig.data.bones) == 21 and len(meshes) == 6, 'Source rig structure changed')
require(set(a.name for a in bpy.data.actions) == {c['name'] for c in report['clips']}, 'Source clip names changed')
source_materials = Counter(mat_signature(m) for m in {m for o in meshes for m in o.data.materials})
source_triangles = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
plate = bpy.data.objects['Face_Titanium_Striking_Plate']
local_face_normal = plate.matrix_world.to_3x3().inverted() @ Vector(report['impact_face_normal'])
socket_rest = rig.data.bones['ClubSocket.R'].matrix_local.copy()
reference_checks = []
samples = {}
for clip in report['clips']:
    for t in [0, .25, .5, .75, 1]:
        frame = 1 + (clip['frames'][1] - 1) * t
        set_action(rig, clip['name'], frame)
        samples[(clip['name'], t)] = points(meshes)
        delta = rig.pose.bones['ClubSocket.R'].matrix @ socket_rest.inverted()
        expected_grip = delta @ socket_rest.translation
        expected_face = delta @ Vector((.86, -.2033333333, .075))
        grip_error = (bpy.data.objects['Socket_Grip_Center'].matrix_world.translation - expected_grip).length
        face_error = (bpy.data.objects['Socket_Face_Center'].matrix_world.translation - expected_face).length
        expected_normal = (delta.to_3x3() @ Vector(report['impact_face_normal'])).normalized()
        actual_normal = (plate.matrix_world.to_3x3() @ local_face_normal).normalized()
        require(max(grip_error, face_error) < 1e-5, 'Reference club detached from socket')
        require((actual_normal - expected_normal).length < 1e-5, 'Reference club face orientation changed')
        reference_checks.append(dict(clip=clip['name'], fraction=t,
                                     grip_error_m=grip_error, face_center_error_m=face_error,
                                     face_normal_vector_error=(actual_normal - expected_normal).length))
report['reference_club_checks'] = reference_checks
seams = []
for a, b in zip(report['clips'], report['clips'][1:]):
    distance = error(samples[(a['name'], 1)], samples[(b['name'], 0)])
    require(distance < 1e-5, f'Clip transition discontinuity: {a["name"]} -> {b["name"]}: {distance}')
    seams.append(dict(from_clip=a['name'], to_clip=b['name'], maximum_vertex_error_m=distance))
idle_loop = error(samples[('Idle', 0)], samples[('Idle', 1)])
require(idle_loop < 1e-5, 'Idle does not loop seamlessly')
report['clip_seams'] = seams
report['idle_loop_vertex_error_m'] = idle_loop
report['source_blend_reopened'] = True
report['animated_source_sha256'] = hashlib.sha256((BASE / 'golfer_male_01_animated.blend').read_bytes()).hexdigest()

# Preview the original source with its fitted club. Helpers are not exported or
# written back to the authoring .blend; the white sphere is a static contact guide.
if not args.skip_render:
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x = scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    camera = scene.camera
    camera.data.ortho_scale = 3.6
    camera.location = (4, -6, 3)
    camera.rotation_euler = (Vector((.08, 0, 1.25)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=.22/3,
                                       location=(.86, -.0833333333, .0733333333))
    bpy.context.object.name = 'Ball_Contact_Guide_Not_Exported'
    scene.render.image_settings.file_format = 'PNG'
    for name, frame in [('Address', 49), ('Backswing', 73), ('Downswing', 13), ('Impact', 3), ('FollowThrough', 85)]:
        set_action(rig, name, frame)
        scene.render.filepath = str(OUT / ('pose-' + name + '.png'))
        bpy.ops.render.render(write_still=True)
    # A second angle catches hand/shoulder problems hidden in the main preview.
    camera.location = (5, 1.5, 2.6)
    camera.rotation_euler = (Vector((.08, 0, 1.25)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    for name, frame in [('Backswing', 73), ('Impact', 3), ('FollowThrough', 85)]:
        set_action(rig, name, frame)
        scene.render.filepath = str(OUT / ('front-' + name + '.png'))
        bpy.ops.render.render(write_still=True)
    if args.video:
        camera.location = (4, -6, 3)
        camera.rotation_euler = (Vector((.08, 0, 1.25)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        rig.animation_data.action = None
        sequence = rig.animation_data.nla_tracks.new()
        sequence.name = 'ValidationSequence_NotSaved'
        start = 1.
        for clip in report['clips']:
            action = bpy.data.actions[clip['name']]
            strip = sequence.strips.new(clip['name'], int(start), action)
            strip.action_slot = action.slots[0]
            strip.action_frame_start, strip.action_frame_end = clip['frames']
            strip.scale = .5
            strip.extrapolation = 'NOTHING'
            strip.blend_type = 'REPLACE'
            start = strip.frame_end
        scene.frame_start, scene.frame_end = 1, round(start)
        scene.render.fps = 30
        scene.render.resolution_x = scene.render.resolution_y = 640
        scene.render.image_settings.media_type = 'VIDEO'
        scene.render.image_settings.file_format = 'FFMPEG'
        scene.render.ffmpeg.format = 'MPEG4'
        scene.render.ffmpeg.codec = 'H264'
        scene.render.ffmpeg.constant_rate_factor = 'MEDIUM'
        scene.render.filepath = str(OUT / 'swing-preview.mp4')
        bpy.ops.render.render(animation=True)
        movie_files = list(OUT.glob('swing-preview*.mp4'))
        if not (OUT / 'swing-preview.mp4').exists() and len(movie_files) == 1:
            movie_files[0].rename(OUT / 'swing-preview.mp4')
        report['preview_video'] = 'swing-preview.mp4'

# Reimport in a clean scene at the same authoring rate. Blender defaults to 24
# fps in a factory scene, which otherwise changes the displayed action frames.
new_scene = bpy.data.scenes.new('IndependentAnimationReimport')
bpy.context.window.scene = new_scene
new_scene.render.fps = 60
bpy.ops.import_scene.gltf(filepath=str(glb))
import_rig = next(o for o in new_scene.objects if o.type == 'ARMATURE')
import_meshes = [o for o in new_scene.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
require(len(import_rig.data.bones) == 21 and len(import_meshes) == 6, 'Export lost skeleton/skin regions')
require(source_triangles == sum(len(p.vertices) - 2 for o in import_meshes for p in o.data.polygons), 'Triangle count changed')
require(source_materials == Counter(mat_signature(m) for m in {m for o in import_meshes for m in o.data.materials}), 'Material values changed')
import_actions = {track.name: track.strips[0].action for track in import_rig.animation_data.nla_tracks}
require(set(import_actions) == {c['name'] for c in report['clips']}, 'Missing reimported clip')
comparisons = []
for clip in report['clips']:
    action = import_actions[clip['name']]
    import_rig.animation_data.action = action
    import_rig.animation_data.action_slot = action.slots[0]
    lo, hi = action.frame_range
    require(abs((hi - lo) / 60 - clip['seconds']) < 1e-5, 'Clip duration changed')
    for t in [0, .25, .5, .75, 1]:
        frame = lo + (hi - lo) * t
        new_scene.frame_set(math.floor(frame), subframe=frame - math.floor(frame))
        bpy.context.view_layer.update()
        actual = points(import_meshes)
        expected = samples[(clip['name'], t)]
        distance = max(error(expected, actual), error(actual, expected))
        require(distance < .00002, f'{clip["name"]}: animation changed at reimport: {distance}')
        comparisons.append(dict(clip=clip['name'], fraction=t, maximum_nearest_vertex_error_m=distance))
report['blender_reimport'] = dict(status='PASS', comparisons=comparisons,
    maximum_vertex_error_m=max(c['maximum_nearest_vertex_error_m'] for c in comparisons),
    triangle_count=source_triangles, materials_preserved=True, clip_durations_preserved=True)
contact = next(s for s in report['samples'] if s['clip'] == 'Impact' and s['frame'] == 3)
target = Vector((.86, -.0833333333 - .22/3, .0733333333))
contact_error = (Vector(contact['club_face_position']) - target).length
require(contact_error < 1e-5, 'Impact does not meet the ball surface')
require(max(s['maximum_edge_stretch'] for s in report['samples']) < 2, 'Excessive skin stretch')
report['impact_contact_error_m'] = contact_error
report['impact_contact_local_seconds'] = 2 / 60
report['status'] = 'PASS'
(OUT / 'animation-validation.json').write_text(json.dumps(report, indent=2) + '\n')
print('BLENDER_ANIMATION_VALIDATION_PASS', report['blender_reimport']['maximum_vertex_error_m'], flush=True)
