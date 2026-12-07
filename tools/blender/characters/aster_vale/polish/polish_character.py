"""Refine the existing Aster mesh; preserve its identity, rig, actions and club socket."""
import bpy, bmesh, json, hashlib, math
from pathlib import Path
from mathutils import Vector
D=Path(__file__).resolve().parent
REPO=D.parents[4]
SOURCE=D.parent/'address_v2/aster-address-v2.blend'
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
s=bpy.context.scene
rig=bpy.data.objects['Aster_Rig']
mesh=bpy.data.objects['Aster_Vale_Skinned']
before={'vertices':len(mesh.data.vertices),'triangles':sum(len(p.vertices)-2 for p in mesh.data.polygons)}
# Refine the bind mesh, never bake a posed armature into the geometry.
bpy.ops.object.select_all(action='DESELECT');mesh.select_set(True);bpy.context.view_layer.objects.active=mesh
armature=next(m for m in mesh.modifiers if m.type=='ARMATURE')
armature.show_viewport=False
# Reduce the bulky reconstructed glove silhouette around each existing hand axis.
for side in ['R','L']:
 group=mesh.vertex_groups.get('hand.'+side)
 bone=rig.data.bones['hand.'+side]
 center=(bone.head_local+bone.tail_local)*.5
 axis=(bone.tail_local-bone.head_local).normalized()
 for vertex in mesh.data.vertices:
  weight=next((g.weight for g in vertex.groups if g.group==group.index),0)
  if weight<.8:continue
  delta=vertex.co-center
  along=axis*delta.dot(axis)
  vertex.co=center+along*(1-.06*weight)+(delta-along)*(1-.14*weight)
mesh.data.update()
# Join coincident import splits while retaining the per-corner UV atlas.
bm=bmesh.new();bm.from_mesh(mesh.data)
bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000002)
bm.to_mesh(mesh.data);bm.free();mesh.data.update()
# Protect the shoe soles, grip silhouette and sharp hair tips during refinement.
crease=mesh.data.attributes.get('crease_edge') or mesh.data.attributes.new('crease_edge','FLOAT','EDGE')
for edge in mesh.data.edges:
 a,b=[mesh.data.vertices[i].co for i in edge.vertices]
 sole=max(a.z,b.z)<.23
 hand=max(abs(a.y),abs(b.y))>.31 and max(a.z,b.z)<1.16
 hair=min(a.z,b.z)>1.83
 crease.data[edge.index].value=1.0 if sole or hand else .65 if hair else 0.0
sub=mesh.modifiers.new('Refined existing silhouette','SUBSURF');sub.subdivision_type='CATMULL_CLARK';sub.levels=1;sub.render_levels=1
bpy.ops.object.modifier_move_up(modifier=sub.name)
bpy.ops.object.modifier_apply(modifier=sub.name)
armature.show_viewport=True
# Smooth geometric normals replace reconstruction faceting; textures stay intact.
mesh.data.normals_split_custom_set([(0,0,0)] * len(mesh.data.loops))
for poly in mesh.data.polygons:poly.use_smooth=True
for mat in mesh.data.materials:
 bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
 bs.inputs['Roughness'].default_value=.66
 bs.inputs['Metallic'].default_value=0
 bs.inputs['Specular IOR Level'].default_value=.28
 for node in mat.node_tree.nodes:
  if node.type=='NORMAL_MAP':node.inputs['Strength'].default_value=.04
# Existing rig and baked clips remain unchanged; only the character is exported.
for name in ['Idle','Address','Backswing','Downswing','Impact','FollowThrough']:
 assert bpy.data.actions.get(name),name
assert len(rig.data.bones)==21
rig.animation_data.action=bpy.data.actions['Idle'];rig.animation_data.action_slot=rig.animation_data.action.slots[0]
s.frame_set(1);bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);mesh.select_set(True);bpy.context.view_layer.objects.active=rig
out=D/'aster-polished.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=1,export_frame_range=False,export_anim_slide_to_zero=True,export_skins=True,export_def_bones=False,export_apply=False,export_yup=True,export_extras=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(D/'aster-polished.blend'))
report={'source':str(SOURCE.relative_to(REPO)),'candidate_sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'before':before,'after':{'vertices':len(mesh.data.vertices),'triangles':sum(len(p.vertices)-2 for p in mesh.data.polygons)},'bones':len(rig.data.bones),'clips':{a.name:round((a.frame_range[1]-a.frame_range[0])/120,8)for a in bpy.data.actions},'scope':'existing mesh refinement, original artwork, extended existing arm mesh, smaller gloves, forward hip-hinge address and matched grip'}
(D/'polish-build.json').write_text(json.dumps(report,indent=2)+'\n')
contract=json.loads((D.parent/'animation/integration-contract.json').read_text())
authored=json.loads((D.parent/'address_v2/animation-build.json').read_text())
contract.update(candidate_sha256=report['candidate_sha256'],driver_fitting_matrix_blender_rows=authored['driver_fitting_matrix'],grip_rest_source_m=authored['grip_rest'],face_rest_source_m=authored['face_rest'])
(D/'integration-contract.json').write_text(json.dumps(contract,indent=2)+'\n')

# Render the same existing model in address and at impact for visual comparison.
s.render.resolution_x=s.render.resolution_y=800;s.render.resolution_percentage=100;s.cycles.samples=16
for name,frame in [('Address',97),('Impact',5)]:
 a=bpy.data.actions[name];rig.animation_data.action=a;rig.animation_data.action_slot=a.slots[0];s.frame_set(frame)
 s.render.filepath=str(D/f'polished-{name}.png');bpy.ops.render.render(write_still=True)
print('POLISHED',json.dumps(report),flush=True)
