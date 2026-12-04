import bpy,json,hashlib,numpy as np
from pathlib import Path
D=Path(__file__).resolve().parent
build=json.loads((D/'aster-reference-build.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(D/'aster-reference.candidate.glb'))
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH'];assert len(meshes)==1
m=meshes[0].data;assert len(m.polygons)==build['triangles'];assert all(len(f.vertices)==3 for f in m.polygons)
assert all(np.isfinite(v.co[:]).all() for v in m.vertices)
assert all(np.isfinite(l.uv[:]).all() for l in m.uv_layers.active.data)
assert all(np.isfinite(n.vector[:]).all() and n.vector.length>.9 for n in m.corner_normals)
assert not bpy.data.armatures and not bpy.data.actions
mat=meshes[0].data.materials[0];texnodes=[n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE']
assert len(texnodes)==2
images=[]
for n in texnodes:
 im=n.image;px=np.array(im.pixels[:]);assert im.has_data and min(im.size)>0
 assert np.isfinite(px).all() and px.max()>0
 images.append({'name':im.name,'size':list(im.size),'colorspace':im.colorspace_settings.name,'pixel_sha256':hashlib.sha256(px.tobytes()).hexdigest()})
normal=next(n for n in mat.node_tree.nodes if n.type=='NORMAL_MAP');assert abs(normal.inputs['Strength'].default_value-.12)<1e-6
assert hashlib.sha256((D/'tmpso715sfp.glb').read_bytes()).hexdigest()==build['original_sha256']
# Render the actual reimport with the saved studio to reveal export/material regressions.
s=bpy.context.scene;mesh=meshes[0]
with bpy.data.libraries.load(str(D/'aster-reference.blend'),link=False) as (src,dst):dst.objects=[n for n in src.objects if n in ['Key','Fill','Rim','Preview_Camera']];dst.worlds=['Neutral_Studio']
for o in dst.objects:s.collection.objects.link(o)
s.camera=bpy.data.objects['Preview_Camera'];s.world=dst.worlds[0];s.render.engine='CYCLES';s.cycles.samples=48;s.cycles.use_denoising=True;s.view_settings.view_transform='AgX';s.render.resolution_x=900;s.render.resolution_y=1200;s.render.resolution_percentage=100;s.render.filepath=str(D/'aster-reference-reimport-front.png');bpy.ops.render.render(write_still=True)
result={'status':'PASS','candidate_sha256':hashlib.sha256((D/'aster-reference.candidate.glb').read_bytes()).hexdigest(),'blender':bpy.app.version_string,'mesh_count':len(meshes),'vertices':len(m.vertices),'triangles':len(m.polygons),'materials':len(mesh.data.materials),'finite_positions_normals_uvs':True,'images_decoded':images,'normal_scale':normal.inputs['Strength'].default_value,'armatures':0,'actions':0,'original_unchanged':True}
# Validate render equivalence, not merely a successful file load.
a=bpy.data.images.load(str(D/'aster-reference-front.png'));b=bpy.data.images.load(str(D/'aster-reference-reimport-front.png'));pa=np.array(a.pixels[:]);pb=np.array(b.pixels[:]);result['reimport_render_mae']=float(np.mean(np.abs(pa-pb)));result['reimport_render_p99_error']=float(np.quantile(np.abs(pa-pb),.99));assert result['reimport_render_mae']<.015
(D/'aster-reference-blender-validation.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result,indent=2))
# Reference | original | candidate, fitted without changing aspect ratios.
canvas=np.ones((900,1800,4),np.float32)
for col,name in enumerate(['tooop.png','sf3d-before-front.png','aster-reference-front.png']):
 im=bpy.data.images.load(str(D/name),check_existing=False);w,h=im.size;factor=min(590/w,890/h);nw,nh=round(w*factor),round(h*factor);im.scale(nw,nh);pixels=np.array(im.pixels[:],dtype=np.float32).reshape(nh,nw,4);x=600*col+(600-nw)//2;y=(900-nh)//2;canvas[y:y+nh,x:x+nw]=pixels
im=bpy.data.images.new('Reference_Original_Candidate_Comparison',width=1800,height=900,alpha=True);im.pixels.foreach_set(canvas.ravel());im.filepath_raw=str(D/'aster-reference-comparison.png');im.file_format='PNG';im.save()
