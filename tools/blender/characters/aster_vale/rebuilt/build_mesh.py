"""Fresh component-based anime golfer. No previous character mesh is imported."""
from pathlib import Path
D=Path(__file__).resolve().parent
source=(D.parent/'create_character.py').read_text()
# Reuse mesh construction helpers, then create a new set of editable components.
prefix=source[:source.index('# Face:')]
prefix=prefix.replace('OUT = Path(__file__).resolve().parent','OUT = Path(__file__).resolve().parent').replace('REPO = OUT.parents[3]','REPO = OUT.parents[4]')
exec(compile(prefix,'component_helpers','exec'))
from mathutils import Matrix
# Reference palette: warm brown hair, blue eyes, cobalt/ivory/gold clothing.
for key,value in {'hair':'51352F','sheen':'9B6A4D','iris':'235DA2','teal':'72A9EE','navy':'173874','blue':'1653B7','azure':'3B79CE','skin':'F1C6AE','gold':'D9AD57'}.items():
 mat=M[key];mat.diffuse_color=(*color(value),1);mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=mat.diffuse_color
# New face anatomy and individual eye/eyelid geometry, rather than projected art.
face=source[source.index('# Face:'):source.index('# Hair cap')]
face=face[:face.index('# One small asymmetric ear cuff')]+face[face.index("ringbody('Neck_Anatomy'"):]
face=face.replace('-.127','-.115')
face=face.replace('h=(.013 if math.sin(t)>0 else .009)','h=(.020 if math.sin(t)>0 else .014)').replace(".016,.0131,'iris'",".019,.019,'iris'").replace(".0127,.011,'teal'",".014,.016,'teal'").replace(".0066,.0085,'ink'",".007,.012,'ink'").replace("(.013 if v>0 else .009)","(.020 if v>0 else .014)").replace('cz+.013*','cz+.020*')
exec(compile(face,'new_face','exec'))
# Fitted scalp plus broad, asymmetrical pointed hair locks.
hair=source[source.index('# Hair cap'):source.index('for i in range(7):\n    x=-.108')]
exec(compile(hair,'hair_helpers','exec'))
for i in range(6):
 x=-.10+i*.039
 hair_lock('Brown_Fringe_'+str(i),[(x-.025,.035,1.812),(x-.045,-.05,1.865),(x+.018,-.123,1.776),(x+.040,-.114,1.695+abs(i-2)*.013)],.038,.009,i in [1,3])
for side in [-1,1]:
 for i in range(4):
  hair_lock('Brown_Temple_'+str(side)+'_'+str(i),[(side*.065,.015+i*.018,1.822),(side*.15,.015+i*.024,1.805),(side*.15,-.025+i*.03,1.713),(side*(.13+.005*i),-.02+i*.035,1.625+i*.014)],.029,.009,i==1)
for i in range(8):
 angle=i*math.pi*2/8
 x=.08*math.cos(angle);y=.035+.06*math.sin(angle)
 hair_lock('Crown_Lock_'+str(i),[(x*.5,y,1.818),(x*1.5,y+.02,1.858),(x*1.9,y+.07,1.84),(x*1.8,y+.09,1.74+.015*math.cos(angle))],.033,.010,i in [2,5])
# New tailored jacket and visible gold/ivory panel geometry.
jacket=source[source.index('# Tailored golf jacket'):source.index('# Relaxed neutral A-pose sleeves')]
jacket=jacket[:jacket.index("box('Ball_Marker_Case'")]
exec(compile(jacket,'new_jacket','exec'))
for obj in list(objects):
 if obj.name.startswith(('Shoulder_Ivory_Inlay','Shoulder_Gold_Seam','Azure_Flank','Jacket_Back_Yoke','Back_Yoke_Piping')):
  objects.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)

# Curved shoulder yoke stays on the actual jacket surface in rear gameplay views.
def jacket_back(x,z):
 for a,b in zip(JACKET,JACKET[1:]):
  if a[0]<=z<=b[0]:
   t=(z-a[0])/(b[0]-a[0]);rx=a[1]*(1-t)+b[1]*t;ry=a[2]*(1-t)+b[2]*t;cy=a[4]*(1-t)+b[4]*t
   return cy+ry*math.sqrt(max(.015,1-(x/rx)**2))
 return .1
verts=[];faces=[]
for row,(z,width)in enumerate([(1.333,.16),(1.355,.18),(1.38,.192),(1.403,.19)]):
 for j in range(13):
  x=-width+2*width*j/12;verts.append((x,jacket_back(x,z)+.0025,z))
 for j in range(12):
  if row:
   a=(row-1)*13+j;faces.append((a,a+1,a+14,a+13))
mesh('Curved_Ivory_Shoulder_Yoke',verts,faces,'white','03_Tailored_Jacket')
for z,width in [(1.333,.16),(1.403,.19)]:
 points=[]
 for j in range(13):
  x=-width+2*width*j/12;points.append((x,jacket_back(x,z)+.004,z))
 trim('Yoke_Gold_Edge_'+str(z),points,'gold','03_Tailored_Jacket',.0015)
# Short sleeves, anatomically tapered bare arms and closed, individually modelled fingers.
for side,label in [(-1,'R'),(1,'L')]:
 shoulder=Vector((side*.205,.010,1.397));elbow=Vector((side*.285,.0,1.145));wrist=Vector((side*.400,-.008,.89))
 sleeveEnd=shoulder.lerp(elbow,.54)
 pts=[shoulder,shoulder.lerp(elbow,.22),shoulder.lerp(elbow,.42),sleeveEnd]
 tube('Short_Sleeve_'+label,[tuple(p)for p in pts],[.073,.070,.064,.058],'blue','04_Sleeves',24)
 sleeveAxis=(elbow-shoulder).normalized()
 tube('Sleeve_Ivory_Band_'+label,[tuple(sleeveEnd-sleeveAxis*.026),tuple(sleeveEnd-sleeveAxis*.005)],[.059,.059],'white','04_Sleeves',24)
 tube('Sleeve_Gold_Hem_'+label,[tuple(sleeveEnd-sleeveAxis*.005),tuple(sleeveEnd+sleeveAxis*.002)],[.060,.060],'gold','04_Sleeves',24)
 bare=[sleeveEnd-sleeveAxis*.025,sleeveEnd.lerp(elbow,.5),elbow,elbow.lerp(wrist,.22),elbow.lerp(wrist,.55),elbow.lerp(wrist,.8),wrist]
 tube('Bare_Arm_'+label,[tuple(p)for p in bare],[.047,.044,.036,.040,.035,.029,.024],'skin','04_Sleeves',24)
 cuffAxis=(wrist-elbow).normalized()
 tube('Glove_Cuff_'+label,[tuple(wrist-cuffAxis*.008),tuple(wrist+cuffAxis*.022)],[.029,.030],'white','05_Gloves',20)
 px=side*.405;sy=-.008;shaftX=px-side*.023
 ringbody('Closed_Glove_Palm_'+label,[(.894,.025,.020,side*.400,sy),(.870,.029,.021,px,sy),(.830,.028,.020,px,sy),(.812,.021,.017,px,sy)],'white','05_Gloves',20)
 for finger in range(4):
  z=.862-finger*.015
  points=[]
  for j in range(9):
   angle=j/8*math.pi*1.52
   points.append((shaftX+side*.022*math.cos(angle),sy-.022*math.sin(angle),z-.002*math.sin(angle)))
  tube('Curled_Finger_'+label+'_'+str(finger),points,[.0072,.0073,.0073,.007,.0068,.0065,.006,.0053,.0045],'white','05_Gloves',10)
 thumb=[(px+side*.015,sy-.009,.877),(shaftX+side*.012,sy-.028,.856),(shaftX-side*.006,sy-.027,.838),(shaftX-side*.012,sy-.018,.832)]
 tube('Wrapped_Thumb_'+label,thumb,[.010,.009,.007,.0055],'white','05_Gloves',12)
 patch('Glove_Blue_Back_'+label,[(px-.019,.013,.869),(px+.019,.013,.869),(px+.018,.013,.832),(px-.018,.013,.832)],'blue','05_Gloves')
 trim('Glove_Gold_Seam_'+label,[(px-.018,.015,.867),(px,.016,.873),(px+.018,.015,.867)],'gold','05_Gloves',.0013)
# Fresh trouser and sneaker meshes; white trousers with blue side stripes.
legs=source[source.index('# Slim athletic trousers'):source.index('# Evaluate all objects')]
legs=legs.replace("],'navy','06_Trousers',32)","],'white','06_Trousers',32)").replace("rings,'navy','06_Trousers',24)","rings,'white','06_Trousers',24)")
legs=legs.replace("trim('Trouser_Gold_Piping_'+label,stripe,'gold'","trim('Trouser_Gold_Piping_'+label,stripe,'blue'")
exec(compile(legs,'new_trousers_shoes','exec'))
for side,label in [(-1,'R'),(1,'L')]:
 leg=next(o for o in objects if o.name=='Trousers_Leg_'+label)
 verts=[];faces=[]
 for j in range(9):
  ring=[leg.data.vertices[j*24+i].co for i in range(24)]
  center=sum(ring,Vector())/24
  rx=max(abs(v.x-center.x)for v in ring);ry=max(abs(v.y-center.y)for v in ring)
  for a in [-.18,.18]:
   angle=(0 if side>0 else math.pi)+a
   verts.append((center.x+rx*math.cos(angle)+side*.0013,center.y+ry*math.sin(angle),center.z))
 for j in range(8):
  a=j*2;faces.append((a,a+1,a+3,a+2))
 mesh('Trouser_Cobalt_Side_Stripe_'+label,verts,faces,'blue','06_Trousers')
# A shoulder-width golf stance is built into the new legs, rather than stretching it in pose.
for obj in objects:
 group=next(c.name for c in obj.users_collection if c.name in collections)
 if group not in ['06_Trousers','07_Shoes']:continue
 for v in obj.data.vertices:
  sign=1 if v.co.x>=0 else -1
  amount=1 if group=='07_Shoes' else 1-smoothstep((v.co.z-.15)/.75) if 'smoothstep'in globals() else max(0,min(1,(.90-v.co.z)/.75))
  v.co.x+=sign*.08*amount

# Transform new authoring geometry to the established game convention: +X forward, -Y right.
S=1.12
T=Matrix(((0,-S,0,0),(S,0,0,0),(0,0,S,0),(0,0,0,1)))
def smoothstep(x):x=max(0,min(1,x));return x*x*(3-2*x)
def knots(z,anchors):
 if z<=anchors[0][0]:return{anchors[0][1]:1.}
 for (a,n),(b,k)in zip(anchors,anchors[1:]):
  if z<=b:
   t=smoothstep((z-a)/(b-a));return {n:1-t,k:t}if n!=k else{n:1.}
 return{anchors[-1][1]:1.}
for obj in objects:
 obj.data.transform(obj.matrix_world);obj.matrix_world=Matrix.Identity(4);obj.data.transform(T);obj.data.update()
 collection=next(c.name for c in obj.users_collection if c.name in collections)
 for vertex in obj.data.vertices:
  x,y,z=vertex.co;side='R'if y<0 else'L'
  if collection in ['01_Head','02_Hair']:weights={'head':1.}
  elif collection=='05_Gloves':weights={'hand.'+side:1.}
  elif collection=='07_Shoes':weights={'foot.'+side:1.}
  elif collection=='04_Sleeves':weights=knots(z,[(.997,'hand.'+side),(1.07,'forearm.'+side),(1.23,'forearm.'+side),(1.33,'upper_arm.'+side),(1.56,'upper_arm.'+side)])
  elif collection=='06_Trousers':weights=knots(z,[(.26,'foot.'+side),(.36,'shin.'+side),(.55,'shin.'+side),(.74,'thigh.'+side),(.93,'thigh.'+side),(1.05,'hips')])
  elif obj.name.startswith('Neck_'):weights={'neck':1.}
  else:weights=knots(z,[(1.07,'hips'),(1.28,'spine'),(1.5,'chest'),(1.64,'neck')])
  for name,weight in weights.items():
   group=obj.vertex_groups.get(name)or obj.vertex_groups.new(name=name);group.add([vertex.index],weight,'REPLACE')
# Preserve named editable parts, and build a single skinned export mesh.
parts=list(objects);clones=[]
for part in parts:
 clone=part.copy();clone.data=part.data.copy();scene.collection.objects.link(clone);clone.hide_render=False;clone.hide_set(False);clones.append(clone)
for part in parts:part.hide_render=True;part.hide_set(True)
bpy.ops.object.select_all(action='DESELECT')
for clone in clones:clone.select_set(True)
bpy.context.view_layer.objects.active=clones[0];bpy.ops.object.join();obj=bpy.context.object;obj.name='Rebuilt_Export'
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=.012);bpy.ops.object.mode_set(mode='OBJECT')
# Bake only material colours, never studio lighting, into a compact atlas.
scene.render.engine='CYCLES';scene.cycles.samples=1
image=bpy.data.images.new('Rebuilt_Colour_Atlas',width=2048,height=2048,alpha=False)
for mat in obj.data.materials:
 node=mat.node_tree.nodes.new('ShaderNodeTexImage');node.image=image;mat.node_tree.nodes.active=node
bpy.ops.object.bake(type='DIFFUSE',pass_filter={'COLOR'},margin=12)
image.filepath_raw=str(D/'rebuilt-basecolor.png');image.file_format='PNG';image.save();image.pack()
final=bpy.data.materials.new('Rebuilt_Anime_PBR');final.use_nodes=True
nodes=final.node_tree.nodes;bs=nodes.get('Principled BSDF');tex=nodes.new('ShaderNodeTexImage');tex.image=image;final.node_tree.links.new(tex.outputs['Color'],bs.inputs['Base Color']);bs.inputs['Roughness'].default_value=.62;bs.inputs['Specular IOR Level'].default_value=.22
obj.data.materials.clear();obj.data.materials.append(final)
for poly in obj.data.polygons:poly.material_index=0
# Match the previous source's metre-scale studio view for review.
scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.11,.14,.19,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.7
scene.cycles.samples=24;scene.cycles.use_denoising=True
for name,loc,power,size in [('Key',(4,-4,5),500,4),('Fill',(3,4,3),350,4),('Rim',(-3,1,4),450,3)]:
 data=bpy.data.lights.new(name,'AREA');data.energy=power;data.size=size;light=bpy.data.objects.new(name,data);scene.collection.objects.link(light);light.location=loc;light.rotation_euler=(Vector((0,0,1))-light.location).to_track_quat('-Z','Y').to_euler()
data=bpy.data.cameras.new('Rebuilt_Preview');cam=bpy.data.objects.new('Rebuilt_Preview',data);scene.collection.objects.link(cam);scene.camera=cam;data.type='ORTHO';data.ortho_scale=2.35
scene.render.resolution_x=800;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
for name,location in [('front',(6,0,1.25)),('three-quarter',(4,-6,2.7)),('side',(0,-6,1.25))]:
 cam.location=location;cam.rotation_euler=(Vector((.02,0,1.04))-cam.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=str(D/f'rebuilt-{name}.png');bpy.ops.render.render(write_still=True)
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(D/'rebuilt-source.blend'))
report={'scope':'new component-based mesh; no previous character geometry imported','editable_parts':len(parts),'vertices':len(obj.data.vertices),'triangles':sum(len(p.vertices)-2 for p in obj.data.polygons),'materials':1,'atlas':[2048,2048]}
(D/'mesh-build.json').write_text(json.dumps(report,indent=2)+'\n');print('REBUILT_MESH',json.dumps(report),flush=True)
