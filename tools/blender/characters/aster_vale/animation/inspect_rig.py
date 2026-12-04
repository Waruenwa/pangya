import bpy,numpy as np,json
from pathlib import Path
D=Path(__file__).resolve().parent;B=D.parents[2]
bpy.ops.wm.open_mainfile(filepath=str(D.parent/'aster-reference.blend'))
o=next(o for o in bpy.context.scene.objects if o.type=='MESH');v=np.array([v.co[:] for v in o.data.vertices]);p=np.stack([v[:,1],-v[:,0],v[:,2]-v[:,2].min()],1)*2.05;p[:,2]+=.005
r={'aster_bounds':[p.min(0).tolist(),p.max(0).tolist()],'slices':[]}
for z in np.arange(.1,1.95,.1):
 q=p[abs(p[:,2]-z)<.035];r['slices'].append({'z':round(z,2),'bounds':[q.min(0).tolist(),q.max(0).tolist()] if len(q) else []})
bpy.ops.wm.open_mainfile(filepath=str(B/'golfer_male_01_animated.blend'))
rig=bpy.data.objects['Golfer_Rig'];r['old_rig']=[{'name':b.name,'head':list(b.head_local),'tail':list(b.tail_local),'parent':b.parent.name if b.parent else None}for b in rig.data.bones]
r['old_objects']=[{'name':o.name,'type':o.type} for o in bpy.context.scene.objects];r['old_actions']=[{'name':a.name,'frames':list(a.frame_range)} for a in bpy.data.actions];(D/'inspection.json').write_text(json.dumps(r,indent=2));print(json.dumps(r,indent=2))
