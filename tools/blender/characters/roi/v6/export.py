"""Run in background Blender on the v6 master. Never save the open file."""
import bpy
import json
import sys
from pathlib import Path

out, reference = map(Path, sys.argv[sys.argv.index("--") + 1:])
scene = bpy.context.scene
rig = scene.objects["ROI_Armature"]
club = scene.objects["Golf_Club_Rig"]
face = scene.objects["Club_Face_Point"]
ball = scene.objects["Golf_Ball"]
assert (scene.frame_start, scene.frame_end, scene.render.fps, scene.render.fps_base) == (1, 90, 30, 1)
data = {"fps": 30, "ball": list(ball.matrix_world.translation), "bones": {}, "frames": [],
        "actions": {o.name:o.animation_data.action.name for o in (rig,club)},
        "materials": {o.name:[m.name for m in o.data.materials] for o in scene.objects if o.type=="MESH" and o.parent in (rig,club)}}
for obj in (rig, club):
    for bone in obj.data.bones:
        data["bones"][bone.name] = bone.parent.name if bone.parent else None
for frame in range(1, 91):
    scene.frame_set(frame)
    nodes = {b.name: list((o.matrix_world @ b.matrix).translation) for o in (rig, club) for b in o.pose.bones}
    nodes[face.name] = list(face.matrix_world.translation)
    data["frames"].append(nodes)
reference.write_text(json.dumps(data, separators=(",", ":")))
scene.frame_set(1)
scene.name = "FullSwing"
bpy.ops.object.select_all(action="DESELECT")
for obj in [rig, club, face, *(o for o in scene.objects if o.type=="MESH" and o.parent in (rig,club))]:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out), use_selection=True, export_format="GLB",
    export_animation_mode="SCENE", export_anim_scene_split_object=False, export_anim_slide_to_zero=True,
    export_force_sampling=True, export_all_influences=True, export_optimize_animation_size=False,
    export_frame_range=True, export_frame_step=1)
