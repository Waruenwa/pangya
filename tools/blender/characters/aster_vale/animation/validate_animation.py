"""Reopen source, sample skin/club/feet, reimport GLB, compare deformed geometry."""
import bpy,numpy as np,json,hashlib,math
from pathlib import Path
from mathutils import Matrix,Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
D=Path(__file__).resolve().parent;BASE=D.parents[2];REPO=BASE.parents[1];j=json.loads((D/'animation-build.json').read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(D/'aster-animated.candidate.glb')==j['candidate_sha256']
bpy.ops.wm.open_mainfile(filepath=str(D/'aster-animated.blend'));s=bpy.context.scene;r=bpy.data.objects['Aster_Rig'];m=bpy.data.objects['Aster_Vale_Skinned'];raw=np.array([v.co[:]for v in m.data.vertices]);rest={n:Matrix(v)for n,v in j['rest_bones'].items()};hands={n:Matrix(v)for n,v in j['hand_base_frames'].items()};edges=np.array([e.vertices[:]for e in m.data.edges]);edgelen=np.linalg.norm(raw[edges[:,0]]-raw[edges[:,1]],axis=1);valid=edgelen>.004
assert len(r.data.bones)==21;assert len(m.data.polygons)==10424;assert set(a.name for a in bpy.data.actions)=={c['name']for c in j['clips']}
weights=[sum(g.weight for g in v.groups)for v in m.data.vertices];assert max(abs(w-1)for w in weights)<1e-6;assert all(0<len(v.groups)<=4 for v in m.data.vertices)
# Check the unchanged bind shape and exact source UV/material textures independently.
actions={c['name']:bpy.data.actions[c['name']]for c in j['clips']}
r.animation_data.action=None
for b in r.pose.bones:b.matrix_basis=Matrix.Identity(4)
s.frame_set(1);bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();ev=m.evaluated_get(deps);bind=np.array([v.co[:]for v in ev.data.vertices]);binderr=float(np.linalg.norm(bind-raw,axis=1).max());assert binderr<1e-6
# A fresh scene imports original refined GLB; compare geometry under the declared source transform.
orig_scene=bpy.data.scenes.new('Original_Refined_Comparison');bpy.context.window.scene=orig_scene;bpy.ops.import_scene.gltf(filepath=str(D.parent/'aster-reference.candidate.glb'));orig=next(o for o in orig_scene.objects if o.type=='MESH');T=Matrix(j['source_transform']);original_points=[T@(orig.matrix_world@v.co)for v in orig.data.vertices]
def near(a,b):
 tree=KDTree(len(b))
 for i,p in enumerate(b):tree.insert(Vector(p),i)
 tree.balance();return max(tree.find(Vector(p))[2]for p in a)
shapeerr=max(near(bind,original_points),near(original_points,bind));assert shapeerr<2e-6

def textures(mat):
 result=[]
 for n in mat.node_tree.nodes:
  if n.type=='TEX_IMAGE':
   im=n.image;px=np.array(im.pixels[:],dtype=np.float32);assert im.has_data and np.isfinite(px).all();result.append({'size':list(im.size),'colorspace':im.colorspace_settings.name,'pixel_sha256':hashlib.sha256(px.tobytes()).hexdigest()})
 return sorted(result,key=lambda v:v['size'][0])
origtex=textures(orig.data.materials[0]);srctex=textures(m.data.materials[0]);assert origtex==srctex,'Refined textures changed'
bpy.context.window.scene=s

def action(name,frame):
 a=actions[name];r.animation_data.action=a;r.animation_data.action_slot=a.slots[0];s.frame_set(math.floor(frame),subframe=frame-math.floor(frame));bpy.context.view_layer.update()
def points(obj=m):return np.array([v.co[:]for v in obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices])
endpoints={};samples={};metrics=[];clubs=[]
footids={side:np.where((raw[:,2]<.23)&(raw[:,1]*sgn>0))[0]for side,sgn in [('R',-1),('L',1)]}
gloveids={side:[v.index for v in m.data.vertices if len(v.groups)==1 and m.vertex_groups[v.groups[0].group].name=='hand.'+side]for side in ['R','L']}
headids=[v.index for v in m.data.vertices if v.co.z>1.665];assert all(len(v)>5 for v in gloveids.values())
face=Vector(j['face_rest']);grip=Vector(j['grip_rest']);plate=bpy.data.objects['Face_Titanium_Striking_Plate'];front_local=None;impact_face_normal=None;toes={n:Vector(v)for n,v in j['toe_rest'].items()};cg=bpy.data.objects['Socket_Grip_Center'];cf=bpy.data.objects['Socket_Face_Center']
# Torso/head/legs subset for shaft collision checks excludes the intended arms.
bodyfaces=[list(f.vertices)for f in m.data.polygons if all(raw[v,2]<.86 or abs(raw[v,1])<.16 or raw[v,2]>1.665 for v in f.vertices)]
for clip in j['clips']:
 name=clip['name'];intervals=clip['frames'][1]-1
 frames=sorted(set(list(range(1,intervals+2,12))+[1,intervals/4+1,intervals/2+1,3*intervals/4+1,intervals+1]))
 for frame in frames:
  action(name,frame);p=points();assert np.isfinite(p).all();socket=r.pose.bones['ClubSocket.R'].matrix;delta=socket@rest['ClubSocket.R'].inverted();handerr=0.;gloveerr=0.;footerr=0.;toeerr=0.;planted=0.;headerr=0.;minsole=9.
  for side in ['R','L']:
   expected=delta@hands[side];actual=r.pose.bones['hand.'+side].matrix;handerr=max(handerr,max(abs(expected[i][k]-actual[i][k])for i in range(4)for k in range(4)))
   hd=actual@rest['hand.'+side].inverted();ids=gloveids[side];gp=np.array([hd@Vector(raw[v])for v in ids]);gloveerr=max(gloveerr,float(np.linalg.norm(p[ids]-gp,axis=1).max()))
   fd=r.pose.bones['foot.'+side].matrix@rest['foot.'+side].inverted();ids=footids[side];fp=np.array([fd@Vector(raw[v])for v in ids]);footerr=max(footerr,float(np.linalg.norm(p[ids]-fp,axis=1).max()));minsole=min(minsole,float(p[ids,2].min()));toeerr=max(toeerr,(fd@toes[side]-toes[side]).length)
   if side=='L'or name!='FollowThrough' or (frame-1)/intervals<=.12:planted=max(planted,float(np.linalg.norm(p[ids]-raw[ids],axis=1).max()))
  hd=r.pose.bones['head'].matrix@rest['head'].inverted();hp=np.array([hd@Vector(raw[v])for v in headids]);headerr=float(np.linalg.norm(p[headids]-hp,axis=1).max())
  stretch=np.linalg.norm(p[edges[:,0]]-p[edges[:,1]],axis=1)[valid]/edgelen[valid]
  griperr=(cg.matrix_world.translation-delta@grip).length;faceerr=(cf.matrix_world.translation-delta@face).length
  if front_local is None:
   # Identify the semantic striking face before the fitted shaft-roll correction.
   shaft=(face-grip).normalized();undo_roll=Matrix.Rotation(-j['driver_roll_radians'],4,shaft);before=undo_roll.to_3x3()@(delta.inverted()@plate.matrix_world).to_3x3()
   normals=[f.normal*f.area for f in plate.data.polygons if (before@f.normal).normalized().y<-.5];assert normals
   front_local=sum(normals,Vector()).normalized()
  actual_face_normal=(plate.matrix_world.to_3x3()@front_local).normalized()
  shaftvec=delta@face-delta@grip;start=delta@grip+shaftvec.normalized()*.16;tree=BVHTree.FromPolygons([Vector(v)for v in p],bodyfaces);hit=tree.ray_cast(start,shaftvec.normalized(),(delta@face-start).length)
  row={'clip':name,'frame':frame,'hand_frame_max_error':handerr,'rigid_glove_error_m':gloveerr,'rigid_head_error_m':headerr,'foot_skin_error_m':footerr,'planted_sole_displacement_m':planted,'trailing_toe_error_m':toeerr,'minimum_sole_height_m':minsole,'max_edge_stretch':float(stretch.max()),'edge_stretch_p99':float(np.quantile(stretch,.99)),'reference_grip_error_m':griperr,'reference_face_error_m':faceerr,'shaft_body_hit':hit[0] is not None}
  assert handerr<1e-5 and gloveerr<1e-5 and headerr<1e-5;assert max(footerr,toeerr,planted)<1e-5 and minsole>-.002;assert max(griperr,faceerr)<1e-5
  metrics.append(row)
  if frame in [1,intervals/4+1,intervals/2+1,3*intervals/4+1,intervals+1]:samples[(name,(frame-1)/intervals)]=p.copy()
  if frame in [1,intervals+1]:endpoints[(name,'start'if frame==1 else'end')]={b.name:b.matrix.copy()for b in r.pose.bones}
  if name=='Impact'and frame==intervals/2+1:
   contacterr=(delta@face-Vector((.86,-.1566666667,.0733333333))).length;assert contacterr<1e-5;impact_face_normal=list(actual_face_normal);assert actual_face_normal.y>.90
seams=[]
for first,second in zip(j['clips'],j['clips'][1:]):
 a=endpoints[(first['name'],'end')];b=endpoints[(second['name'],'start')];err=max(abs(a[n][i][k]-b[n][i][k])for n in a for i in range(4)for k in range(4));assert err<2e-5;seams.append({'from':first['name'],'to':second['name'],'max_bone_matrix_error':err})
a=endpoints[('Idle','start')];b=endpoints[('Idle','end')];idleerr=max(abs(a[n][i][k]-b[n][i][k])for n in a for i in range(4)for k in range(4));assert idleerr<2e-5
# Independent GLB import at authoring sample rate, then compare all mesh points.
new=bpy.data.scenes.new('Independent_Aster_GLB_Reimport');new.render.fps=j['fps'];bpy.context.window.scene=new;bpy.ops.import_scene.gltf(filepath=str(D/'aster-animated.candidate.glb'));ir=next(o for o in new.objects if o.type=='ARMATURE');im=next(o for o in new.objects if o.type=='MESH');assert len(ir.data.bones)==21;assert len(im.data.polygons)==10424;assert len(im.data.materials)==1
assert textures(im.data.materials[0])==srctex
importactions={track.name:track.strips[0].action for track in ir.animation_data.nla_tracks};assert set(importactions)==set(actions);comparisons=[]
for clip in j['clips']:
 a=importactions[clip['name']];ir.animation_data.action=a;ir.animation_data.action_slot=a.slots[0];lo,hi=a.frame_range;assert abs((hi-lo)/j['fps']-clip['seconds'])<1e-5
 for t in [0,.25,.5,.75,1]:
  f=lo+(hi-lo)*t;new.frame_set(math.floor(f),subframe=f-math.floor(f));bpy.context.view_layer.update();actual=np.array([im.matrix_world@v.co for v in im.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices]);expected=samples[(clip['name'],t)];err=max(near(actual,expected),near(expected,actual));assert err<2e-5,(clip['name'],t,err);comparisons.append({'clip':clip['name'],'fraction':t,'max_vertex_error_m':err})
assert all(sha(REPO/p)==h for p,h in j['protected_hashes'].items())
result={'status':'PASS','candidate_sha256':j['candidate_sha256'],'blender':bpy.app.version_string,'source_vertices':len(raw),'export_vertices':len(im.data.vertices),'triangles':10424,'bones':21,'materials':1,'normalized_weights_max_error':max(abs(w-1)for w in weights),'max_influences':max(len(v.groups)for v in m.data.vertices),'bind_deformation_error_m':binderr,'refined_bind_shape_error_m':shapeerr,'refined_texture_pixels_preserved':True,'textures':srctex,'sampled_poses':len(metrics),'metrics':metrics,'transitions':seams,'idle_loop_matrix_error':idleerr,'impact_face_normal':impact_face_normal,'impact_contact_error_m':contacterr,'impact_contact_local_seconds':2/60,'reimport_comparisons':comparisons,'reimport_max_vertex_error_m':max(c['max_vertex_error_m']for c in comparisons),'protected_assets_unchanged':True,'shaft_body_hit_samples':sum(v['shaft_body_hit']for v in metrics),'maximum_edge_stretch':max(v['max_edge_stretch']for v in metrics),'maximum_edge_stretch_p99':max(v['edge_stretch_p99']for v in metrics)}
(D/'blender-validation.json').write_text(json.dumps(result,indent=2)+'\n');print('BLENDER_VALIDATION_PASS',json.dumps({k:v for k,v in result.items()if k not in ['metrics','reimport_comparisons','textures']}),flush=True)
