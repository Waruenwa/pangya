"""Aster Vale candidate-only rig and Phase 2B motion adaptation, Blender 5.3."""
import bpy, numpy as np, json, math, hashlib, struct
from pathlib import Path
from mathutils import Vector, Matrix
D=Path(__file__).resolve().parent;BASE=D.parents[2];REPO=BASE.parents[1]
FPS=120
CLIPS=[('Idle',180),('Address',48),('Backswing',72),('Downswing',24),('Impact',4),('FollowThrough',84)]
CLIPS=[(name,intervals*2) for name,intervals in CLIPS]
protected=[D.parent/'aster-reference.blend',D.parent/'aster-reference.candidate.glb',D.parent/'tmpso715sfp.glb',BASE/'golfer_male_01_animated.blend',BASE/'candidates/phase2b/golfer_male_01_animated.candidate.glb',REPO/'public/assets/characters/golfer_male_01.glb',REPO/'public/assets/clubs/driver_01.glb']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
hashes={str(p.relative_to(REPO)):sha(p) for p in protected}
def update():bpy.context.view_layer.update()
def smooth(t):t=max(0,min(1,t));return t*t*(3-2*t)
def around(p,r):return Matrix.Translation(p)@r@Matrix.Translation(-p)
def rot(p,deg,axis='Y'):return around(p,Matrix.Rotation(math.radians(deg),4,axis))
# Read actual validated animation matrices before opening the refined source.
bpy.ops.wm.open_mainfile(filepath=str(BASE/'golfer_male_01_animated.blend'))
old=bpy.data.objects['Golfer_Rig'];oldrest={b.name:b.matrix_local.copy()for b in old.data.bones};motion={};oldroll=float(old['driver_shaft_roll_correction_radians'])
for name,intervals in CLIPS:
 a=bpy.data.actions[name];old.animation_data.action=a;old.animation_data.action_slot=a.slots[0]
 motion[name]=[]
 for i in range(intervals+1):
  bpy.context.scene.frame_set(i//2+1,subframe=(i%2)/2);update();motion[name].append({b.name:b.matrix.copy()for b in old.pose.bones})
# Preserve reference club hierarchy, already corrected for driver face roll.
club_names=[];mount=bpy.data.objects['Club_Reference_Mount']
def descendants(o):
 for c in o.children:yield c;yield from descendants(c)
club_names=[mount.name]+[o.name for o in descendants(mount)]
bpy.ops.wm.open_mainfile(filepath=str(D.parent/'aster-reference.blend'))
s=bpy.context.scene;mesh=next(o for o in s.objects if o.type=='MESH');mesh.name='Aster_Vale_Skinned'
# Orient and scale into the existing pipeline's metre convention: +X forward, -Y right.
zmin=min(v.co.z for v in mesh.data.vertices);S=2.05
T=Matrix(((0,S,0,.10),(-S,0,0,0),(0,0,S,.005-S*zmin),(0,0,0,1)))
mesh.data.transform(T);mesh.matrix_world=Matrix.Identity(4);mesh.data.update()
raw=np.array([v.co[:]for v in mesh.data.vertices]);topology=(len(raw),len(mesh.data.polygons));uv_before=np.array([l.uv[:]for l in mesh.data.uv_layers.active.data])
# Remove preview-only reference guide/cameras/lights; create a tailored studio below.
for o in list(s.objects):
 if o!=mesh:bpy.data.objects.remove(o,do_unlink=True)
arm=bpy.data.armatures.new('Aster_Humanoid');rig=bpy.data.objects.new('Aster_Rig',arm);s.collection.objects.link(rig);rig.show_in_front=True
bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
def bone(n,h,t,parent=None,deform=True):
 b=arm.edit_bones.new(n);b.head=h;b.tail=t;b.use_deform=deform
 if parent:b.parent=arm.edit_bones[parent]
 return b
bone('root',(0,0,0),(0,0,.2),deform=False)
bone('hips',(.04,0,1.02),(.035,0,1.16),'root');bone('spine',(.035,0,1.16),(.025,0,1.35),'hips');bone('chest',(.025,0,1.35),(.015,0,1.55),'spine');bone('neck',(.015,0,1.55),(.025,0,1.65),'chest');bone('head',(.025,0,1.65),(.035,0,1.95),'neck')
for side,sgn in [('R',-1),('L',1)]:
 sh=(.02,sgn*.225,1.49);el=(.035,sgn*.300,1.245);wr=(.035,sgn*.357,1.070);tip=(.045,sgn*.365,.945)
 bone('shoulder.'+side,(.015,0,1.52),sh,'chest');bone('upper_arm.'+side,sh,el,'shoulder.'+side);bone('forearm.'+side,el,wr,'upper_arm.'+side);bone('hand.'+side,wr,tip,'forearm.'+side)
 bone('thigh.'+side,(.05,sgn*.110,1.04),(.055,sgn*.165,.61),'hips');bone('shin.'+side,(.055,sgn*.165,.61),(.065,sgn*.255,.19),'thigh.'+side);bone('foot.'+side,(.065,sgn*.255,.19),(.29,sgn*.275,.075),'shin.'+side)
GRIP=Vector((.36,0,1.12));FACE=Vector((.86,-.2033333333,.075));shaft=(FACE-GRIP).normalized()
bone('ClubSocket.R',GRIP,GRIP+shaft*.08,'hand.R',False)
bpy.ops.object.mode_set(mode='OBJECT');rest={b.name:b.matrix_local.copy()for b in arm.bones}
# Smooth analytic weights restricted to anatomical regions. No topology edits.
def knots(z,values):
 if z<=values[0][0]:return{values[0][1]:1.}
 for (a,n),(b,k)in zip(values,values[1:]):
  if z<=b:
   if n==k:return{n:1.}
   t=smooth((z-a)/(b-a));return{n:1-t,k:t}
 return{values[-1][1]:1.}
def blend(a,b,t):
 result={n:w*(1-t)for n,w in a.items()}
 for n,w in b.items():result[n]=result.get(n,0)+w*t
 return result
for b in arm.bones:
 if b.use_deform:mesh.vertex_groups.new(name=b.name)
for v in mesh.data.vertices:
 x,y,z=v.co;side='R'if y<0 else'L'
 if z>1.60:
  weights=knots(z,[(1.60,'neck'),(1.665,'head')])
 elif z<1.07:
  leg=knots(z,[(.235,'foot.'+side),(.31,'shin.'+side),(.48,'shin.'+side),(.72,'thigh.'+side),(.90,'thigh.'+side),(1.07,'hips')])
  body=leg
  a=smooth((abs(y)-(.19+.05*(1.4-z)))/.075)*smooth((z-.78)/.09)
  hand=knots(z,[(1.065,'hand.'+side),(1.14,'forearm.'+side)])
  weights=blend(body,hand,a)
 else:
  body=knots(z,[(1.07,'hips'),(1.20,'spine'),(1.38,'chest'),(1.56,'neck'),(1.665,'head')])
  limb=knots(z,[(1.065,'hand.'+side),(1.14,'forearm.'+side),(1.19,'forearm.'+side),(1.30,'upper_arm.'+side),(1.43,'upper_arm.'+side),(1.53,'shoulder.'+side)])
  a=smooth((abs(y)-(.15+.11*max(0,1.48-z)))/.10)* (1-smooth((z-1.51)/.10))
  weights=blend(body,limb,a)
 weights={n:w for n,w in weights.items()if w>1e-6};weights=dict(sorted(weights.items(),key=lambda q:-q[1])[:4]);total=sum(weights.values())
 for n,w in weights.items():mesh.vertex_groups[n].add([v.index],w/total,'REPLACE')
import runpy
runpy.run_path(str(D/'heat_weights.py'))['apply'](bpy,mesh,rig)
mod=mesh.modifiers.new('Aster linear blend skin','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=False
# Hand frames align the reconstructed hand length with the grip shaft.
handbase={}
for side in ['R','L']:
 axis=(arm.bones['hand.'+side].tail_local-arm.bones['hand.'+side].head_local).normalized();q=axis.rotation_difference(shaft)
 h=q.to_matrix().to_4x4()@rest['hand.'+side];h.translation=GRIP+shaft*(-.065 if side=='R'else -.005)+Vector((0,-.025 if side=='R'else .025,0));handbase[side]=h
TOES={}
for side,sgn in [('R',-1),('L',1)]:
 foot=raw[(raw[:,2]<.025)&(raw[:,1]*sgn>0)];front=foot[:,0].max();TOES[side]=Vector(foot[foot[:,0]>front-.005].mean(0))
def orient(name,head,tail,roll):
 y=(tail-head).normalized();x=(roll@rest[name]).col[0].to_3d();x=(x-y*x.dot(y)).normalized();z=x.cross(y).normalized();m=Matrix((x,y,z)).transposed().to_4x4();m.translation=head;rig.pose.bones[name].matrix=m;update()
def solve(first,second,start,end,pole,roll1,roll2):
 a=arm.bones[first].length;b=arm.bones[second].length;d=end-start;length=d.length
 assert abs(a-b)+1e-5<length<a+b-1e-5,(first,length,a+b)
 direction=d.normalized();along=(a*a-b*b+length*length)/(2*length);height=math.sqrt(max(0,a*a-along*along));bend=pole-start;bend-=direction*bend.dot(direction);bend.normalize();joint=start+direction*along+bend*height
 orient(first,start,joint,roll1);orient(second,joint,end,roll2)
# Import a separate unchanged runtime driver solely as an authoring reference.
before=set(s.objects);bpy.ops.import_scene.gltf(filepath=str(REPO/'public/assets/clubs/driver_01.glb'));club=set(s.objects)-before
cg=next(o for o in club if o.name.startswith('Socket_Grip_Center'));cf=next(o for o in club if o.name.startswith('Socket_Face_Center'));direction=cf.matrix_world.translation-cg.matrix_world.translation
fitting=Matrix.Translation(GRIP)@direction.rotation_difference(FACE-GRIP).to_matrix().to_4x4()@Matrix.Scale((FACE-GRIP).length/direction.length,4)@Matrix.Translation(-cg.matrix_world.translation)
# Align striking plate to +Y about the shaft, preserving grip/face centres.
plate=next(o for o in club if o.name=='Face_Titanium_Striking_Plate');plate_normal=sum([((fitting@plate.matrix_world).to_3x3()@p.normal).normalized()*p.area for p in plate.data.polygons if ((fitting@plate.matrix_world).to_3x3()@p.normal).normalized().y<-.5],Vector()).normalized()
pa=(plate_normal-shaft*plate_normal.dot(shaft)).normalized();pb=(Vector((0,1,0))-shaft*shaft.y).normalized();roll=math.atan2(shaft.dot(pa.cross(pb)),pa.dot(pb));fitting=around(GRIP,Matrix.Rotation(roll,4,shaft))@fitting
mount=bpy.data.objects.new('Aster_Club_Preview_Mount',None);s.collection.objects.link(mount);mount.parent=rig;mount.parent_type='BONE';mount.parent_bone='ClubSocket.R';update();mount.matrix_world=Matrix.Identity(4);update()
for obj in club:
 if obj.parent not in club:
  world=fitting@obj.matrix_world;obj.parent=mount;obj.matrix_world=world
update()
rig['coordinates']='Blender metres: +X forward, +Z up, right=-Y';rig['phase']='PR #3.2 Aster Vale candidate only';rig['driver_shaft_roll_correction_radians']=roll;rig['source_driver_roll_radians']=oldroll;rig['impact_contact_local_seconds']=2/60
rig['socket_contract']='ClubSocket.R origin is grip centre; local +Y points down shaft. Separate reference driver is NOT exported.'
rig['reference_driver_fitting_matrix']=list(fitting.transposed()[0])+list(fitting.transposed()[1])+list(fitting.transposed()[2])+list(fitting.transposed()[3])
rig['source_to_pipeline_scale']=S
# Retarget actual Phase 2B torso and rigid club transforms; adapt limbs to Aster lengths.
s.render.fps=FPS;s.render.fps_base=1;rig.animation_data_create();stats=[];actions={};samples={};maxcorr=0
for b in rig.pose.bones:b.rotation_mode='QUATERNION'
for name,intervals in CLIPS:
 action=bpy.data.actions.new(name);action.use_fake_user=True;actions[name]=action;rig.animation_data.action=action;previous={}
 for i,oldpose in enumerate(motion[name]):
  rig.animation_data.action=None
  s.frame_set(i+1)
  # Fixed forward address lean plus old twist/weight-transfer intent.
  torso={n:oldpose[n]@oldrest[n].inverted() for n in ['root','hips','spine','chest','neck','head']}
  lean=rot(rest['hips'].translation,26)
  for n in ['root','hips','spine','chest','neck','head']:
   delta=torso[n]@(Matrix.Identity(4)if n in ['root','hips']else lean)
   if n in ['neck','head']:delta=delta@rot(rest['neck'].translation,-12)
   rig.pose.bones[n].matrix=delta@rest[n];update()
  chestdelta=rig.pose.bones['chest'].matrix@rest['chest'].inverted()
  cd=oldpose['ClubSocket.R']@oldrest['ClubSocket.R'].inverted();requested=cd.translation.copy()
  clav={side:chestdelta@(oldpose['chest']@oldrest['chest'].inverted()).inverted()@(oldpose['shoulder.'+side]@oldrest['shoulder.'+side].inverted()) for side in ['R','L']}
  for _ in range(20):
   for side in ['R','L']:
    start=clav[side]@arm.bones['upper_arm.'+side].head_local;target=(cd@handbase[side]).translation;reach=arm.bones['upper_arm.'+side].length+arm.bones['forearm.'+side].length-.008;diff=target-start
    if diff.length>reach:cd.translation-=diff.normalized()*(diff.length-reach)
    near=abs(arm.bones['upper_arm.'+side].length-arm.bones['forearm.'+side].length)+.015
    if diff.length<near:cd.translation+=diff.normalized()*(near-diff.length)
  correction=(cd.translation-requested).length;maxcorr=max(maxcorr,correction)
  for side in ['R','L']:
   rig.pose.bones['shoulder.'+side].matrix=clav[side]@rest['shoulder.'+side];update();hand=cd@handbase[side];start=clav[side]@arm.bones['upper_arm.'+side].head_local
   pole=start+Vector((-.15,-.28 if side=='R'else .28,-.25));solve('upper_arm.'+side,'forearm.'+side,start,hand.translation,pole,clav[side],cd);rig.pose.bones['hand.'+side].matrix=hand;update()
   od=oldpose['foot.'+side]@oldrest['foot.'+side].inverted();angle=math.atan2(od[0][2],od[0][0]);fd=around(TOES[side],Matrix.Rotation(angle,4,'Y'));foot=fd@rest['foot.'+side];hipdelta=rig.pose.bones['hips'].matrix@rest['hips'].inverted();hip=hipdelta@arm.bones['thigh.'+side].head_local
   pole=hipdelta@arm.bones['shin.'+side].head_local+Vector((.18,0,0));solve('thigh.'+side,'shin.'+side,hip,foot.translation,pole,hipdelta,fd);rig.pose.bones['foot.'+side].matrix=foot;update()
  # Socket's rest position is different from the unposed hand: explicitly derive
  # its constant hand-local bind offset from the designed shared-grip hand frame.
  rig.pose.bones['ClubSocket.R'].matrix=cd@rest['ClubSocket.R'];update()
  captured={b.name:(b.location.copy(),b.rotation_quaternion.copy(),b.scale.copy()) for b in rig.pose.bones}
  rig.animation_data.action=action
  if action.slots:rig.animation_data.action_slot=action.slots[0]
  for b in rig.pose.bones:
   loc,q,scale=captured[b.name];b.location=loc;b.scale=scale
   if b.name in previous:q.make_compatible(previous[b.name])
   b.rotation_quaternion=q;previous[b.name]=q.copy()
   for path in ['location','rotation_quaternion','scale']:b.keyframe_insert(data_path=path,frame=i+1,group=b.name)
  update()
  if i%6==0 or i in [intervals//2,intervals]:
   deps=bpy.context.evaluated_depsgraph_get();ev=mesh.evaluated_get(deps);points=np.array([v.co[:] for v in ev.data.vertices]);assert np.isfinite(points).all();handerr=max((rig.pose.bones['hand.'+side].matrix.translation-(cd@handbase[side]).translation).length for side in ['R','L'])
   footerr=0;minsole=9
   for side,sgn in [('R',-1),('L',1)]:
    ids=np.where((raw[:,2]<.23)&(raw[:,1]*sgn>0))[0];fd=rig.pose.bones['foot.'+side].matrix@rest['foot.'+side].inverted();expect=np.array([fd@Vector(raw[j])for j in ids]);footerr=max(footerr,float(np.linalg.norm(points[ids]-expect,axis=1).max()));minsole=min(minsole,float(points[ids,2].min()))
   gloveerr=0
   for side in ['R','L']:
    gi=mesh.vertex_groups['hand.'+side].index;ids=[v.index for v in mesh.data.vertices if len(v.groups)==1 and v.groups[0].group==gi];hd=rig.pose.bones['hand.'+side].matrix@rest['hand.'+side].inverted();expected=np.array([hd@Vector(raw[j])for j in ids]);gloveerr=max(gloveerr,float(np.linalg.norm(points[ids]-expected,axis=1).max()))
   edges=np.array([e.vertices[:]for e in mesh.data.edges]);base=np.linalg.norm(raw[edges[:,0]]-raw[edges[:,1]],axis=1);valid=base>.004;stretch=np.linalg.norm(points[edges[:,0]]-points[edges[:,1]],axis=1)[valid]/base[valid]
   row={'clip':name,'frame':i+1,'hand_position_error_m':handerr,'rigid_glove_error_m':gloveerr,'foot_skin_error_m':footerr,'min_sole_z':minsole,'max_edge_stretch':float(stretch.max()),'edge_stretch_p99':float(np.quantile(stretch,.99)),'reach_correction_m':correction,'club_face_position':list(cd@FACE)};stats.append(row)
   print('SAMPLE',json.dumps(row),flush=True)
  if i in [0,intervals//4,intervals//2,3*intervals//4,intervals]:samples[f'{name}:{i}']={'bones':{b.name:[list(r)for r in b.matrix]for b in rig.pose.bones}}
 for layer in action.layers:
  for strip in layer.strips:
   bag=strip.channelbag(action.slots[0])
   if bag:
    for f in bag.fcurves:
     for k in f.keyframe_points:k.interpolation='LINEAR'
 action['clip_seconds']=intervals/FPS;track=rig.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,1,action);strip.action_slot=action.slots[0];track.mute=True
 print('BAKED',name,flush=True)
# Studio preserves texture visibility; club and ground are preview aids only.
s.render.engine='CYCLES';s.cycles.samples=24;s.cycles.use_denoising=True;s.render.resolution_x=960;s.render.resolution_y=960;s.render.resolution_percentage=100;s.view_settings.view_transform='AgX'
s.world=bpy.data.worlds.new('Aster_Animation_Studio');s.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.6,.66,.75,1);s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.65
for n,loc,power,size in [('Key',(4,-4,5),400,4),('Fill',(3,4,3),300,4),('Rim',(-3,1,4),350,3)]:
 data=bpy.data.lights.new(n,'AREA');data.energy=power;data.shape='DISK';data.size=size;obj=bpy.data.objects.new(n,data);s.collection.objects.link(obj);obj.location=loc;obj.rotation_euler=(Vector((.2,0,1))-obj.location).to_track_quat('-Z','Y').to_euler()
data=bpy.data.cameras.new('Aster_Preview');camera=bpy.data.objects.new('Aster_Preview',data);s.collection.objects.link(camera);s.camera=camera;data.type='ORTHO';data.ortho_scale=3.3;camera.location=(4,-6,3);camera.rotation_euler=(Vector((.25,0,1.25))-camera.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=8,radius=.22/3,location=(.86,-.0833333333,.0733333333));ball=bpy.context.object;ball.name='Ball_Contact_Guide_Not_Exported'
# Export selected candidate only, retaining helper socket and all six actions.
rig.animation_data.action=actions['Idle'];rig.animation_data.action_slot=actions['Idle'].slots[0];s.frame_set(1);s.frame_start=1;s.frame_end=361;update()
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);mesh.select_set(True);bpy.context.view_layer.objects.active=rig
output=D/'aster-animated.candidate.glb'
bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=1,export_frame_range=False,export_anim_slide_to_zero=True,export_skins=True,export_def_bones=False,export_apply=False,export_yup=True,export_extras=True)
assert set(a.name for a in bpy.data.actions)==set(n for n,k in CLIPS)
assert topology==(len(mesh.data.vertices),len(mesh.data.polygons));assert np.array_equal(uv_before,np.array([l.uv[:]for l in mesh.data.uv_layers.active.data]));assert all(sha(REPO/p)==h for p,h in hashes.items())
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(D/'aster-animated.blend'))
report={'status':'BUILT_PENDING_VALIDATION','fps':FPS,'blender':bpy.app.version_string,'candidate_sha256':sha(output),'protected_hashes':hashes,'clips':[{'name':n,'frames':[1,k+1],'seconds':k/FPS,'loop':n=='Idle'}for n,k in CLIPS],'bones':21,'source_vertices':len(raw),'triangles':topology[1],'material_count':len(mesh.data.materials),'source_transform':[list(r)for r in T],'rest_bones':{n:[list(r)for r in v]for n,v in rest.items()},'hand_base_frames':{n:[list(r)for r in v]for n,v in handbase.items()},'grip_rest':list(GRIP),'face_rest':list(FACE),'toe_rest':{n:list(v)for n,v in TOES.items()},'driver_fitting_matrix':[list(r)for r in fitting],'driver_roll_radians':roll,'max_reach_correction_m':maxcorr,'samples':stats,'impact_contact_local_seconds':2/60}
(D/'animation-build.json').write_text(json.dumps(report,indent=2)+'\n');print('BUILD_COMPLETE',maxcorr,flush=True)
