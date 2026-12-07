"""Append a planted, two-hand pendulum stroke; retain the six original clips."""
from pathlib import Path
import bpy, math, json, hashlib, shutil
from mathutils import Matrix, Vector
D=Path(__file__).resolve().parent
REPO=D.parents[4]
bpy.ops.wm.open_mainfile(filepath=str(D/'aster-rebuilt.blend'))
s=bpy.context.scene;rig=bpy.data.objects['Aster_Rig'];arm=rig.data
mesh=next(o for o in s.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
FPS=240;s.render.fps=FPS
for t in rig.animation_data.nla_tracks:t.mute=True
impact=bpy.data.actions['Impact'];rig.animation_data.action=impact;rig.animation_data.action_slot=impact.slots[0];s.frame_set(9);bpy.context.view_layer.update()
base={b.name:b.matrix.copy() for b in rig.pose.bones}
rest={b.name:b.matrix_local.copy() for b in arm.bones}
pivot=(base['upper_arm.R'].translation+base['upper_arm.L'].translation)/2
order=[b.name for b in arm.bones]
def update():bpy.context.view_layer.update()
def orient(name,head,tail,reference):
 y=(tail-head).normalized();x=reference.col[0].to_3d();x=(x-y*x.dot(y)).normalized();z=x.cross(y).normalized()
 m=Matrix((x,y,z)).transposed().to_4x4();m.translation=head;rig.pose.bones[name].matrix=m;update()
def pose(degrees):
 for n in order:rig.pose.bones[n].matrix=base[n];update()
 if abs(degrees)<1e-10:return
 delta=Matrix.Translation(pivot)@Matrix.Rotation(math.radians(degrees),4,'X')@Matrix.Translation(-pivot)
 # Keep a shared rigid grip while respecting both arm lengths at each sample.
 for _ in range(30):
  for side in ['R','L']:
   first='upper_arm.'+side;second='forearm.'+side
   start=base[first].translation;target=(delta@base['hand.'+side]).translation
   reach=arm.bones[first].length+arm.bones[second].length-.0001
   diff=target-start
   if diff.length>reach:delta.translation-=diff.normalized()*(diff.length-reach)
 for side in ['R','L']:
  first='upper_arm.'+side;second='forearm.'+side;hand='hand.'+side
  start=base[first].translation;end=(delta@base[hand]).translation
  a=arm.bones[first].length;b=arm.bones[second].length;d=end-start;length=d.length
  assert abs(a-b)<length<a+b,(side,degrees,length,a+b)
  direction=d.normalized();along=(a*a-b*b+length*length)/(2*length);height=math.sqrt(max(0,a*a-along*along))
  pole=base[second].translation-start;bend=pole-direction*pole.dot(direction);bend.normalize();joint=start+direction*along+bend*height
  orient(first,start,joint,base[first]);orient(second,joint,end,delta@base[second]);rig.pose.bones[hand].matrix=delta@base[hand];update()
 rig.pose.bones['ClubSocket.R'].matrix=delta@base['ClubSocket.R'];update()
clips=[('PuttBackswing',.6,lambda t:-7*t),('PuttImpact',.06,lambda t:0),('PuttFollowThrough',.55,lambda t:9*math.sin(t*math.pi/2))]
for name,seconds,angle in clips:
 old=bpy.data.actions.get(name)
 if old:bpy.data.actions.remove(old)
 action=bpy.data.actions.new(name);action.use_fake_user=True;previous={}
 for i in range(round(seconds*FPS)+1):
  rig.animation_data.action=None;s.frame_set(i+1);pose(angle(i/(seconds*FPS)))
  values={b.name:(b.location.copy(),b.rotation_quaternion.copy(),b.scale.copy()) for b in rig.pose.bones}
  rig.animation_data.action=action
  if action.slots:rig.animation_data.action_slot=action.slots[0]
  for b in rig.pose.bones:
   loc,q,scale=values[b.name]
   if b.name in previous:q.make_compatible(previous[b.name])
   b.location=loc;b.rotation_quaternion=q;b.scale=scale;previous[b.name]=q.copy()
   for path in ['location','rotation_quaternion','scale']:b.keyframe_insert(data_path=path,frame=i+1,group=b.name)
 for layer in action.layers:
  for strip in layer.strips:
   bag=strip.channelbag(action.slots[0])
   if bag:
    for curve in bag.fcurves:
     for key in curve.keyframe_points:key.interpolation='LINEAR'
 track=rig.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,1,action);strip.action_slot=action.slots[0];track.mute=True
 print('PUTT_BAKED',name,flush=True)
rig.animation_data.action=bpy.data.actions['Idle'];rig.animation_data.action_slot=rig.animation_data.action.slots[0];s.frame_set(1)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);mesh.select_set(True);bpy.context.view_layer.objects.active=rig
output=D/'aster-rebuilt.glb'
bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=1,export_frame_range=False,export_anim_slide_to_zero=True,export_skins=True,export_def_bones=False,export_apply=False,export_yup=True,export_extras=True)
report=json.loads((D/'animation-build.json').read_text());report['candidate_sha256']=hashlib.sha256(output.read_bytes()).hexdigest();report['clips']=[c for c in report['clips'] if not c['name'].startswith('Putt')]+[{'name':n,'frames':[1,round(seconds*FPS)+1],'seconds':round(seconds*FPS)/FPS,'loop':False} for n,seconds,_ in clips]
(D/'animation-build.json').write_text(json.dumps(report,indent=2)+'\n')
contract=json.loads((D/'integration-contract.json').read_text());contract['candidate_sha256']=report['candidate_sha256'];contract['clips']=report['clips'];(D/'integration-contract.json').write_text(json.dumps(contract,indent=2)+'\n')
shutil.copyfile(output,REPO/'public/assets/characters/aster_vale_rebuilt.glb')
config_path=REPO/'game/config/asterAnimation.js';text=config_path.read_text();config=json.loads(text[text.index('{'):text.rindex('}')+1]);config['sha256']=report['candidate_sha256'];config['durations']={c['name']:c['seconds'] for c in report['clips']}
config_path.write_text('// Baked flight clips and a separate planted putting stroke.\nexport const ASTER_ANIMATION = Object.freeze('+json.dumps(config,indent=2)+');\n')
# Build a blade putter from the existing grip/shaft, with identical grip and face sockets.
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(REPO/'public/assets/clubs/driver_01.glb'))
face=bpy.data.objects['Socket_Face_Center'].matrix_world.translation.copy()
for obj in list(bpy.data.objects):
 if obj.type=='MESH' and not obj.name.startswith(('Grip_','Shaft_','Hosel_')):bpy.data.objects.remove(obj,do_unlink=True)
metal=bpy.data.materials.new('Putter_brushed_steel');metal.diffuse_color=(.65,.74,.8,1);metal.use_nodes=True
bsdf=metal.node_tree.nodes.get('Principled BSDF');bsdf.inputs['Base Color'].default_value=metal.diffuse_color;bsdf.inputs['Metallic'].default_value=.65;bsdf.inputs['Roughness'].default_value=.34
bpy.ops.mesh.primitive_cube_add(size=1,location=face+Vector((0,.019,0)));blade=bpy.context.object;blade.name='Putter_Blade';blade.dimensions=(.22,.038,.055);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);blade.data.materials.append(metal)
bevel=blade.modifiers.new('Soft_metal_edges','BEVEL');bevel.width=.005;bevel.segments=3;bpy.context.view_layer.objects.active=blade;bpy.ops.object.modifier_apply(modifier=bevel.name)
bpy.ops.export_scene.gltf(filepath=str(REPO/'public/assets/clubs/putter_01.glb'),export_format='GLB',export_animations=False,export_yup=True)
print('PUTTING_COMPLETE',report['candidate_sha256'],flush=True)
