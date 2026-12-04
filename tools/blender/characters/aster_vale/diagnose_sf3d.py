import bpy,numpy as np,json
from pathlib import Path
D=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(D/'sf3d-inspection.blend'))
o=next(o for o in bpy.data.objects if o.type=='MESH');m=o.data
p=np.array([v.co[:] for v in m.vertices]); n=np.array([v.normal[:] for v in m.vertices]); area=np.zeros_like(n)
for f in m.polygons:
 for v in f.vertices: area[v]+=np.array(f.normal[:])*f.area
area/=np.maximum(np.linalg.norm(area,axis=1)[:,None],1e-10)
print('DIAG',json.dumps({'custom':m.has_custom_normals,'smooth_faces':sum(f.use_smooth for f in m.polygons),'vertices':len(p),'unique_positions':len(np.unique(np.round(p,6),axis=0)),'normal_agreement_median':float(np.median((area*n).sum(axis=1))),'opposed_normals':int(((area*n).sum(axis=1)<0).sum())}))
