import bpy,numpy as np,json
from pathlib import Path
from mathutils import Matrix,Vector
D=Path(__file__).resolve().parent;src=D/'aster-visual.blend';bpy.ops.wm.open_mainfile(filepath=str(src));s=bpy.context.scene;r=bpy.data.objects['Aster_Rig'];m=bpy.data.objects['Aster_Vale_Skinned'];raw=np.array([v.co[:]for v in m.data.vertices]);rest={b.name:b.matrix_local.copy()for b in r.data.bones}
regions={'torso':(raw[:,2]>1.15)&(raw[:,2]<1.5)&(abs(raw[:,1])<.19),'head':raw[:,2]>1.665,'legs':raw[:,2]<.9}
report={'geometry':{'vertices':len(raw),'triangles':len(m.data.polygons)},'regions':{},'poses':{}}
for region,ids in regions.items():
 names={}
 for v in m.data.vertices:
  if ids[v.index]:
   for g in v.groups:n=m.vertex_groups[g.group].name;names[n]=names.get(n,0)+g.weight
 report['regions'][region]={'count':int(ids.sum()),'bounds':(raw[ids].max(0)-raw[ids].min(0)).tolist(),'weight_totals':names}
for name,frame in [('Idle',1),('Address',97),('Backswing',145),('Impact',5),('FollowThrough',169)]:
 a=bpy.data.actions[name];r.animation_data.action=a;r.animation_data.action_slot=a.slots[0];s.frame_set(frame);bpy.context.view_layer.update();ev=m.evaluated_get(bpy.context.evaluated_depsgraph_get());p=np.array([v.co[:]for v in ev.data.vertices]);d=r.pose.bones['chest'].matrix@rest['chest'].inverted();unpose=np.array([d.inverted()@Vector(v)for v in p]);ids=regions['torso'];edges=np.array([e.vertices[:]for e in m.data.edges]);lens=np.linalg.norm(raw[edges[:,0]]-raw[edges[:,1]],axis=1);ratios=np.linalg.norm(p[edges[:,0]]-p[edges[:,1]],axis=1)/np.maximum(lens,1e-9);ratios[lens<.004]=0
 for idx in np.argsort(ratios)[-2:]:print('WORST_EDGE',name,ratios[idx],[(list(raw[v]),[(m.vertex_groups[g.group].name,g.weight)for g in m.data.vertices[v].groups])for v in edges[idx]],flush=True)
 report['poses'][name]={'torso_in_chest_frame_extents':(unpose[ids].max(0)-unpose[ids].min(0)).tolist(),'torso_rms_nonrigid':float(np.sqrt(np.mean((unpose[ids]-raw[ids])**2))),'bone_scales':{b.name:list(b.scale)for b in r.pose.bones}}
(D/'quality-diagnosis.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
