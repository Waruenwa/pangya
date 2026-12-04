"""Local Blender 5.3 reference projection; no generated/replacement character assets."""
import bpy, numpy as np, json, hashlib, math
from pathlib import Path
from mathutils import Vector
D=Path(__file__).resolve().parent
source=D/'tmpso715sfp.glb'; original_hash=hashlib.sha256(source.read_bytes()).hexdigest()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
s=bpy.context.scene;o=next(o for o in s.objects if o.type=='MESH');o.name='Aster_Vale_Reference_Candidate';m=o.data
original_positions=np.array([v.co[:] for v in m.vertices]);original_triangles=len(m.polygons)
# Slightly fuller head, blended continuously into the neck. Native dimensions retained.
for v in m.vertices:
 t=np.clip((v.co.z-.285)/.075,0,1);v.co.x*=1+.055*t*t*(3-2*t)
m.update()
# Average geometric normals across coincident UV-seam vertices without welding topology.
p=np.array([v.co[:] for v in m.vertices]);keys=np.round(p,6);_,inv=np.unique(keys,axis=0,return_inverse=True)
acc=np.zeros((inv.max()+1,3))
for f in m.polygons:
 for vi in f.vertices:acc[inv[vi]]+=np.array(f.normal[:])*f.area
acc/=np.maximum(np.linalg.norm(acc,axis=1)[:,None],1e-12);normals=acc[inv]
for f in m.polygons:f.use_smooth=True
m.normals_split_custom_set([normals[l.vertex_index].tolist() for l in m.loops])
mat=o.data.materials[0];mat.name='Aster_Reference_PBR';nodes=mat.node_tree.nodes
bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
base=next(n for n in nodes if n.type=='TEX_IMAGE' and n.image.colorspace_settings.name=='sRGB')
ref=bpy.data.images.load(str(D/'tooop.png'),check_existing=True)
rw,rh=ref.size;refdata=np.array(ref.pixels[:],dtype=np.float32).reshape(rh,rw,4)
# Row silhouettes exclude the white reference background while preserving white clothing.
left=np.full(rh,rw,dtype=np.float32);right=np.full(rh,-1,dtype=np.float32)
for row in range(rh):
 hits=np.flatnonzero(np.min(refdata[row,:,:3],axis=1)<.80)
 if len(hits):left[row]=hits[0]+2;right[row]=hits[-1]-2
old=base.image;ow,oh=old.size;olddata=np.array(old.pixels[:],dtype=np.float32).reshape(oh,ow,4)
N=4096
# Blender pixel arrays have a bottom-left origin. Reference coordinate is also bottom-left.
def sample(a,x,y):
 h,w=a.shape[:2];x=np.clip(x,0,w-1.001);y=np.clip(y,0,h-1.001);ix=x.astype(int);iy=y.astype(int);dx=(x-ix)[...,None];dy=(y-iy)[...,None]
 return (a[iy,ix]*(1-dx)*(1-dy)+a[iy,ix+1]*dx*(1-dy)+a[iy+1,ix]*(1-dx)*dy+a[iy+1,ix+1]*dx*dy)
# Up-sample original; reference supplies new detail only on visible front surfaces.
out=np.empty((N,N,4),np.float32)
for y in range(N):out[y]=sample(olddata,np.arange(N)*ow/N,np.full(N,y*oh/N))
uv=np.array([l.uv[:] for l in m.uv_layers.active.data]);scale=1564.;center=512.;top=15.;zmax=.4848778248
# Orthographic depth raster prevents projection through foreground parts.
depth=np.full((rh,rw),-1e6,np.float32)
def raster(tri,width,height):
 lo=np.maximum(np.floor(tri.min(axis=0)).astype(int),0);hi=np.minimum(np.ceil(tri.max(axis=0)).astype(int),[width-1,height-1])
 if np.any(hi<lo):return None
 xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));q=np.stack([xx,yy],-1)
 a,b,c=tri;den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
 if abs(den)<1e-9:return None
 w0=((b[1]-c[1])*(q[...,0]-c[0])+(c[0]-b[0])*(q[...,1]-c[1]))/den
 w1=((c[1]-a[1])*(q[...,0]-c[0])+(a[0]-c[0])*(q[...,1]-c[1]))/den
 weights=np.stack([w0,w1,1-w0-w1],-1);mask=np.min(weights,axis=-1)>=-.001
 return xx[mask],yy[mask],weights[mask]
def project(pos):return np.stack([center-pos[...,0]*scale,rh-1-(top+(zmax-pos[...,2])*scale)],-1)
for f in m.polygons:
 ids=list(f.vertices);r=raster(project(p[ids]),rw,rh)
 if r is None:continue
 x,y,w=r;d=w@p[ids,1];depth[y,x]=np.maximum(depth[y,x],d)
changed=0
occupied=np.zeros((N,N),bool)
for f in m.polygons:
 ids=list(f.vertices);r=raster(uv[list(f.loop_indices)]*N-.5,N,N)
 if r is None:continue
 x,y,w=r;occupied[y,x]=True;pos=w@p[ids];normal=w@normals[ids];q=project(pos)
 inside=(q[:,0]>=1)&(q[:,0]<rw-2)&(q[:,1]>=1)&(q[:,1]<rh-2)
 rx=np.clip(q[:,0].astype(int),0,rw-1);ry=np.clip(q[:,1].astype(int),0,rh-1)
 visible=pos[:,1]>=depth[ry,rx]-.006
 weight=np.clip((normal[:,1]-.12)/.55,0,1);weight=weight*weight*(3-2*weight)
 color=sample(refdata,q[:,0],q[:,1]);foreground=(q[:,0]>=left[ry])&(q[:,0]<=right[ry])
 weight*=inside*visible*foreground
 # Keep 8% original to avoid abrupt tonal changes between view directions.
 weight*=.92
 out[y,x,:3]=out[y,x,:3]*(1-weight[:,None])+color[:,:3]*weight[:,None]
 changed+=int((weight>.05).sum())
# Extend valid atlas texels into UV gutters for stable filtering and mipmaps.
for _ in range(12):
 prior=occupied.copy()
 for axis,delta in [(0,1),(0,-1),(1,1),(1,-1)]:
  neighbor=np.roll(prior,delta,axis=axis);take=(~occupied)&neighbor
  shifted=np.roll(out,delta,axis=axis);out[take]=shifted[take];occupied[take]=True
tex=bpy.data.images.new('Aster_Reference_BaseColor_4K',width=N,height=N,alpha=True);tex.colorspace_settings.name='sRGB';tex.pixels.foreach_set(out.ravel());tex.filepath_raw=str(D/'aster-reference-basecolor.png');tex.file_format='PNG';tex.save();tex.pack();base.image=tex
bs.inputs['Metallic'].default_value=0.;bs.inputs['Roughness'].default_value=.7
for n in nodes:
 if n.type=='NORMAL_MAP':n.inputs['Strength'].default_value=.12
for im in bpy.data.images:
 if im!=ref and im.source=='FILE':im.pack()
# Reference included as an editable front-view image guide, hidden from renders/export.
bpy.ops.object.empty_add(type='IMAGE',location=(0,-.22,.01));guide=bpy.context.object;guide.name='REFERENCE_tooop_front';guide.data=ref;guide.empty_display_size=.98;guide.rotation_euler=(math.pi/2,0,0);guide.hide_render=True;guide.hide_set(True);ref.pack()
s.render.engine='CYCLES';s.cycles.samples=48;s.cycles.use_denoising=True;s.render.resolution_x=900;s.render.resolution_y=1200;s.render.resolution_percentage=100
s.world=bpy.data.worlds.new('Neutral_Studio');s.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.75,.78,.85,1);s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.6
s.view_settings.view_transform='AgX'
def aim(obj,target):obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
for name,loc,power,size in [('Key',(-1,1.5,2),65,1.5),('Fill',(1,1,1),45,1.3),('Rim',(.5,-1,1.6),55,1)]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;ob=bpy.data.objects.new(name,d);s.collection.objects.link(ob);ob.location=loc;aim(ob,(0,0,.15))
d=bpy.data.cameras.new('Preview_Camera');cam=bpy.data.objects.new('Preview_Camera',d);s.collection.objects.link(cam);s.camera=cam;d.type='ORTHO';d.ortho_scale=1.12
for label,loc in [('front',(0,2,.05)),('three-quarter',(.95,1.75,.08)),('side',(2,0,.05))]:
 cam.location=loc;aim(cam,(0,0,.01));s.render.filepath=str(D/f'aster-reference-{label}.png');bpy.ops.render.render(write_still=True)
d.ortho_scale=.36;cam.location=(0,2,.35);aim(cam,(0,0,.35));s.render.filepath=str(D/'aster-reference-face.png');bpy.ops.render.render(write_still=True)
d.ortho_scale=1.12;cam.location=(0,2,.05);aim(cam,(0,0,.01))
bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
bpy.ops.export_scene.gltf(filepath=str(D/'aster-reference.candidate.glb'),export_format='GLB',use_selection=True,export_animations=False,export_cameras=False,export_lights=False,export_image_format='AUTO',export_extras=True)
bpy.ops.wm.save_as_mainfile(filepath=str(D/'aster-reference.blend'))
report={'blender':bpy.app.version_string,'original_sha256':original_hash,'candidate_sha256':hashlib.sha256((D/'aster-reference.candidate.glb').read_bytes()).hexdigest(),'source_vertices':len(p),'triangles':original_triangles,'reference_projected_texels':changed,'normal_map_strength':.12,'head_width_increase_percent':5.5,'geometry_topology_preserved':True,'rigs':0,'animations':0}
(D/'aster-reference-build.json').write_text(json.dumps(report,indent=2)+'\n')
assert hashlib.sha256(source.read_bytes()).hexdigest()==original_hash
print('BUILD_REPORT',json.dumps(report))
