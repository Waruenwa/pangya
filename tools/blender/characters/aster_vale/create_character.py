"""Create Aster Vale: an original editable anime fantasy golfer, no external assets.
Run: Blender --background --factory-startup --python-exit-code 1 --python this_file.py
"""
from collections import defaultdict, Counter
import hashlib
import json
import math
from pathlib import Path
import struct
import bpy
from mathutils import Vector
from mathutils.kdtree import KDTree

OUT = Path(__file__).resolve().parent
REPO = OUT.parents[3]
BLEND = OUT / 'aster_vale.blend'
GLB = OUT / 'aster_vale.candidate.glb'
PROTECTED = [REPO/'public/assets/characters/golfer_male_01.glb', REPO/'public/assets/clubs/driver_01.glb']
hashes = {str(p.relative_to(REPO)): hashlib.sha256(p.read_bytes()).hexdigest() for p in PROTECTED}
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for datablock in list(bpy.data.materials):
    bpy.data.materials.remove(datablock)
scene = bpy.context.scene
collections = {}
for name in ['01_Head', '02_Hair', '03_Tailored_Jacket', '04_Sleeves', '05_Gloves', '06_Trousers', '07_Shoes', '08_Studio', '09_Export_Batches']:
    c = bpy.data.collections.new(name); scene.collection.children.link(c); collections[name] = c
objects = []


def color(hex_code):
    values = [int(hex_code[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in values)


def material(name, hex_code, rough=.5, metal=0):
    m = bpy.data.materials.new(name); m.diffuse_color = (*color(hex_code),1); m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = m.diffuse_color
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if name.startswith('Hair_'):
        p.inputs['Specular IOR Level'].default_value = .23
    if name == 'Skin_Peach':
        p.inputs['Subsurface Weight'].default_value = .045
    return m


M = {
 'skin':material('Skin_Peach','F0C6AE',.59),
 'shade':material('Skin_Warm_Shadow','C58D7D',.66),
 'hair':material('Hair_Midnight_Blue','172C42',.48),
 'sheen':material('Hair_Slate_Reflection','3C5D76',.4),
 'blue':material('Jacket_Cobalt','2356B2',.48),
 'azure':material('Jacket_Azure_Panels','4389D3',.52),
 'white':material('Ivory_Technical_Fabric','EDF0E9',.68),
 'navy':material('Navy_Stretch_Cloth','182B49',.73),
 'gold':material('Brushed_Champagne_Gold','D8B46A',.29,.72),
 'teal':material('Teal_Enamel','48C7CD',.29,.16),
 'iris':material('Iris_Deep_Teal','267C8D',.3),
 'ink':material('Ink_Detail','142030',.55),
 'eye':material('Eye_White','FFFAF0',.34),
 'sole':material('Sole_Graphite','34465C',.78),
}


def mesh(name, verts, faces, mat, group, smooth=True):
    data=bpy.data.meshes.new(name+'_Mesh');data.from_pydata(verts,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);collections[group].objects.link(obj);data.materials.append(M[mat] if isinstance(mat,str) else mat)
    for p in data.polygons:p.use_smooth=smooth
    if group!='08_Studio': objects.append(obj)
    return obj


def ellipsoid(name, center, scale, mat, group, sectors=20, rings=12):
    verts=[];faces=[]
    for j in range(rings+1):
        phi=math.pi*j/rings
        for i in range(sectors):
            theta=2*math.pi*i/sectors
            verts.append((center[0]+scale[0]*math.sin(phi)*math.cos(theta),center[1]+scale[1]*math.sin(phi)*math.sin(theta),center[2]+scale[2]*math.cos(phi)))
    for j in range(rings):
        for i in range(sectors):
            a=j*sectors+i;b=j*sectors+(i+1)%sectors
            if j==0:faces.append((a,a+sectors,b+sectors))
            elif j==rings-1:faces.append((a,a+sectors,b))
            else:faces.append((a,a+sectors,b+sectors,b))
    return mesh(name,verts,faces,mat,group)


def tube(name, points, radii, mat, group, sides=8, widths=None):
    pts=[Vector(p) for p in points];verts=[];faces=[]
    for j,p in enumerate(pts):
        tangent=(pts[min(j+1,len(pts)-1)]-pts[max(0,j-1)]).normalized()
        ref=Vector((0,1,0)) if abs(tangent.y)<.9 else Vector((1,0,0))
        x=tangent.cross(ref).normalized();y=tangent.cross(x).normalized()
        for i in range(sides):
            theta=2*math.pi*i/sides
            point=p+x*(radii[j]*math.cos(theta))+y*((widths[j] if widths else radii[j])*math.sin(theta))
            verts.append(tuple(point))
    faces.append(tuple(range(sides-1,-1,-1)))
    for j in range(len(pts)-1):
        for i in range(sides):
            a=j*sides+i;b=j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
    faces.append(tuple((len(pts)-1)*sides+i for i in range(sides)))
    return mesh(name,verts,faces,mat,group)


def ringbody(name, rings, mat, group, sides=32):
    # Each ring: (z, half width X, half depth Y, centre X, centre Y).
    verts=[];faces=[]
    for z,rx,ry,cx,cy in rings:
        for i in range(sides):
            t=2*math.pi*i/sides
            verts.append((cx+rx*math.cos(t),cy+ry*math.sin(t),z))
    faces.append(tuple(range(sides-1,-1,-1)))
    for j in range(len(rings)-1):
        for i in range(sides):
            a=j*sides+i;b=j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
    faces.append(tuple((len(rings)-1)*sides+i for i in range(sides)))
    return mesh(name,verts,faces,mat,group)


def patch(name, points, mat, group, smooth=False):
    # Polygon with explicit thickness, rather than floating single-sided cards.
    pts=[Vector(p) for p in points];n=(pts[1]-pts[0]).cross(pts[2]-pts[0]).normalized()*.0012
    verts=[tuple(p) for p in pts]+[tuple(p+n) for p in pts];l=len(pts)
    faces=[tuple(range(l-1,-1,-1)),tuple(range(l,2*l))]
    faces += [(i,(i+1)%l,(i+1)%l+l,i+l) for i in range(l)]
    return mesh(name,verts,faces,mat,group,smooth)


def trim(name, points, mat='gold', group='03_Tailored_Jacket', radius=.0022):
    return tube(name,points,[radius]*len(points),mat,group,6)


def box(name, center, size, mat, group, bevel=.004):
    bpy.ops.mesh.primitive_cube_add(size=1,location=center)
    obj=bpy.context.object;obj.name=name;obj.dimensions=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for c in list(obj.users_collection):c.objects.unlink(obj)
    collections[group].objects.link(obj);obj.data.materials.append(M[mat])
    if bevel:
        modifier=obj.modifiers.new('Applied corner tailoring','BEVEL');modifier.width=bevel;modifier.segments=2
        bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_apply(modifier=modifier.name)
    objects.append(obj);return obj


# Face: sculpted jaw/cheek/forehead rings, not a scaled UV sphere.
HEAD=[(1.495,.028,.040,0,.009),(1.508,.050,.059,0,.006),(1.526,.071,.074,0,.005),
      (1.549,.090,.081,0,.005),(1.575,.104,.086,0,.003),(1.606,.112,.091,0,0),
      (1.639,.115,.093,0,0),(1.669,.114,.092,0,.001),(1.697,.112,.093,0,.003),
      (1.727,.108,.091,0,.006),(1.754,.097,.084,0,.008),(1.778,.076,.068,0,.009),
      (1.796,.043,.043,0,.010),(1.802,.004,.006,0,.010)]
ringbody('Head_Sculpted_Jaw_Cheeks',HEAD,'skin','01_Head',40)


def face_y(x,z):
    for a,b in zip(HEAD,HEAD[1:]):
        if a[0]<=z<=b[0]:
            t=(z-a[0])/(b[0]-a[0]);rx=a[1]*(1-t)+b[1]*t;ry=a[2]*(1-t)+b[2]*t;cy=a[4]*(1-t)+b[4]*t
            return cy-ry*math.sqrt(max(.03,1-(x/rx)**2))
    return -.08


for side in [-1,1]:
    ellipsoid('Ear_'+str(side),(side*.114,.001,1.625),(.024,.019,.041),'skin','01_Head',16,10)
    ellipsoid('Ear_Inner_'+str(side),(side*.129,-.014,1.625),(.010,.006,.024),'shade','01_Head',12,8)
    # Almond surfaces conform to the sculpted face. A small dark rim makes the
    # lashes readable without the bulging eyeballs of a spherical placeholder.
    cx=side*.049;cz=1.658
    for layer,scale,mat,offset in [('Rim',1.10,'ink',.0022),('Sclera',1,'eye',.0032)]:
        verts=[(cx,face_y(cx,cz)-offset-.0018,cz)];n=32
        for i in range(n):
            t=2*math.pi*i/n;u=.032*scale*math.cos(t)
            h=(.013 if math.sin(t)>0 else .009)*scale
            v=h*math.sin(t)+side*u*.095
            x=cx+u;z=cz+v
            verts.append((x,face_y(x,z)-offset,z))
        mesh('Eye_'+layer+'_'+str(side),verts,[(0,1+i,1+(i+1)%n) for i in range(n)],mat,'01_Head')
    for label,rx,rz,mat,offset in [('Iris_Outer',.016,.0131,'iris',.0052),('Iris_Inner',.0127,.011,'teal',.0060),('Pupil',.0066,.0085,'ink',.0068)]:
        verts=[(cx,face_y(cx,cz)-offset-.001,cz)];n=24
        for i in range(n):
            t=2*math.pi*i/n;u=rx*math.cos(t);x=cx+u;v=rz*math.sin(t)
            limit=(.013 if v>0 else .009)*math.sqrt(max(0,1-(u/.032)**2))
            z=cz+max(-limit,min(limit,v))+side*u*.095
            verts.append((x,face_y(x,z)-offset,z))
        mesh('Eye_'+label+'_'+str(side),verts,[(0,i+1,(i+1)%n+1) for i in range(n)],mat,'01_Head')
    for k,(dx,dz,r) in enumerate([(-.0038,.0055,.0028),(.004,-.0045,.0012)]):
        x=cx+dx;z=cz+dz;ellipsoid('Eye_Catchlight_'+str(side)+'_'+str(k),(x,face_y(x,z)-.008,z),(r,.0014,r),'eye','01_Head',12,6)
    brow=[]
    for i in range(7):
        u=-.030+i*.010;x=cx+u;z=1.697+.003*math.sin(i/6*math.pi)+side*u*.07
        brow.append((x,face_y(x,z)-.003,z))
    tube('Eyebrow_'+str(side),brow,[.001,.0025,.0033,.0036,.0032,.0024,.001],'hair','01_Head',6,widths=[.001]*7)
    lid=[]
    for i in range(17):
        u=-.032+.064*i/16;x=cx+u;z=cz+.013*math.sqrt(max(0,1-(u/.032)**2))+side*u*.095
        lid.append((x,face_y(x,z)-.008,z))
    tube('Upper_Eyelid_'+str(side),lid,[.0004]+[.0011]*15+[.0004],'ink','01_Head',6)
# An integrated low-relief nose with narrow bridge and softly projected tip.
verts=[(-.008,face_y(-.008,1.677)-.0005,1.677),(.008,face_y(.008,1.677)-.0005,1.677),
       (-.011,-.109,1.622),(.011,-.109,1.622),(-.013,-.108,1.607),(.013,-.108,1.607),
       (0,-.127,1.617),(0,-.110,1.603)]
mesh('Face_Nose_Bridge_Tip',verts,[(0,1,6),(0,6,2),(1,3,6),(2,6,4),(6,3,5),(4,6,7),(6,5,7),(4,7,5)],'skin','01_Head')
for side in [-1,1]:ellipsoid('Nostril_'+str(side),(side*.009,-.112,1.608),(.0026,.0012,.0013),'shade','01_Head',10,6)
mouth=[]
for i in range(13):
    x=-.027+i*.0045;z=1.562+.004*(abs(x)/.027)**1.5
    mouth.append((x,face_y(x,z)-.002,z))
tube('Friendly_Relaxed_Mouth',mouth,[.0006]+[.0012]*11+[.0006],'shade','01_Head',6)
trim('Lower_Lip_Light',[(-.015,face_y(-.015,1.556)-.001,1.556),(0,face_y(0,1.554)-.002,1.554),(.015,face_y(.015,1.556)-.001,1.556)],'skin','01_Head',.0015)
# One small asymmetric ear cuff, an original costume detail.
trim('Ear_Cuff',[(-.131,-.006,1.636),(-.137,-.014,1.631),(-.137,-.014,1.620),(-.131,-.006,1.616)],'gold','01_Head',.0024)
ringbody('Neck_Anatomy',[(1.425,.047,.043,0,.012),(1.465,.047,.043,0,.009),(1.505,.043,.040,0,.006),(1.535,.044,.038,0,.006)],'skin','03_Tailored_Jacket',24)

# Hair cap with a higher front hairline and a lower nape.
verts=[];faces=[];n=40;rows=12
for j in range(rows+1):
    for i in range(n):
        theta=2*math.pi*i/n;front=max(0,-math.sin(theta));back=max(0,math.sin(theta))
        limit=2.13-.67*front+.20*back;phi=.012+(limit-.012)*j/rows
        verts.append((.127*math.sin(phi)*math.cos(theta),.012+.106*math.sin(phi)*math.sin(theta),1.704+.137*math.cos(phi)))
for j in range(rows):
    for i in range(n):
        a=j*n+i;b=j*n+(i+1)%n;faces.append((a,a+n,b+n,b))
mesh('Hair_Fitted_Cap',verts,faces,'hair','02_Hair')


def hair_lock(name,path,width,depth=.010,highlight=False):
    # Smooth Catmull-like cubic Bezier sweep with a closed, pointed volume.
    p=[Vector(v) for v in path];pts=[];rs=[];ds=[]
    for j in range(9):
        t=j/8
        point=(1-t)**3*p[0]+3*(1-t)**2*t*p[1]+3*(1-t)*t*t*p[2]+t**3*p[3]
        pts.append(tuple(point));profile=(.65+.55*math.sin(math.pi*t))*(1-t)**.55
        rs.append(max(.0005,width*profile));ds.append(max(.0004,depth*profile))
    tube(name,pts,rs,'hair','02_Hair',8,ds)
    if highlight:
        highlight_pts=[]
        for j in range(2,7):
            v=Vector(pts[j]);v.y-=ds[j]*.85;highlight_pts.append(tuple(v))
        tube(name+'_Soft_Reflection',highlight_pts,[.0006,.0016,.0020,.0013,.0003],'sheen','02_Hair',5)


for i in range(7):
    x=-.108+i*.030
    hair_lock('Hair_Fringe_Layer_'+str(i),[(x-.030,.022,1.811-abs(x)*.12),(x-.005,-.055,1.840-abs(x)*.19),(x+.042,-.121,1.756),(x+.049,-.105,1.696+(.010 if i<2 else .003*abs(i-4)))],.027,.009,i in [1,3,5])
for side in [-1,1]:
    for i in range(4):
        hair_lock('Hair_Temple_'+str(side)+'_'+str(i),[(side*.071,.025+i*.015,1.815),(side*.136,.005+i*.025,1.775),(side*.135,-.045+i*.027,1.690),(side*(.112+.003*i),-.033+i*.03,1.604+.010*i)],.019,.010,i==1)
for i in range(7):
    x=-.09+i*.03
    hair_lock('Hair_Back_Layer_'+str(i),[(x-.02,.022,1.822),(x,.112,1.814),(x+.01,.135,1.705),(x+.008,.098,1.606+abs(x)*.17)],.022,.010,i==2)
for i in range(3):
    x=-.075+i*.050
    hair_lock('Hair_Crown_Sweep_'+str(i),[(x,.063,1.799),(x-.018,.032,1.861),(x+.026,-.020,1.854),(x+.055,-.073,1.795)],.028,.008,i==1)

# Tailored golf jacket: fitted waist, athletic shoulder line and a split hem.
JACKET=[(.963,.155,.100,0,.012),(.987,.167,.105,0,.010),(1.035,.161,.103,0,.008),
        (1.100,.145,.092,0,.005),(1.170,.155,.101,0,.004),(1.260,.183,.114,0,.008),
        (1.340,.205,.120,0,.011),(1.400,.218,.113,0,.012),(1.430,.186,.103,0,.013),
        (1.448,.082,.060,0,.010)]
ringbody('Jacket_Tailored_Shell',JACKET,'blue','03_Tailored_Jacket',40)


def jacket_front(x,z):
    for a,b in zip(JACKET,JACKET[1:]):
        if a[0]<=z<=b[0]:
            t=(z-a[0])/(b[0]-a[0]);rx=a[1]*(1-t)+b[1]*t;ry=a[2]*(1-t)+b[2]*t;cy=a[4]*(1-t)+b[4]*t
            return cy-ry*math.sqrt(max(.015,1-(x/rx)**2))
    return -.10


# Front inset spans follow the torso instead of flat slabs.
for side in [-1,1]:
    rows=[(1.001,.095),(1.035,.092),(1.100,.078),(1.170,.085),(1.260,.107),(1.340,.122),(1.390,.126),(1.425,.092),(1.443,.060)]
    verts=[];faces=[];outer=[]
    for z,width in rows:
        for j in range(5):
            x=side*(.012+(width-.012)*j/4)
            verts.append((x,jacket_front(x,z)-.0024,z))
        outer.append((side*width,jacket_front(side*width,z)-.004,z))
    for j in range(len(rows)-1):
        for i in range(4):
            a=j*5+i;quad=(a,a+1,a+6,a+5)
            faces.append(quad if side==1 else tuple(reversed(quad)))
    mesh('Ivory_Tailored_Front_'+str(side),verts,faces,'white','03_Tailored_Jacket')
    trim('Gold_Panel_Edge_'+str(side),outer,radius=.0019)
    patch('Azure_Flank_'+str(side),[(side*.178,-.059,1.359),(side*.196,.004,1.352),(side*.144,.001,1.103),(side*.126,-.045,1.113)],'azure','03_Tailored_Jacket')
    # Lapel edges, welt pockets and a fine cuff-like hem stripe.
    trim('Pocket_Welt_'+str(side),[(side*.074,-.087,1.144),(side*.124,-.058,1.166)],'navy',radius=.004)
    trim('Pocket_Gold_Stitch_'+str(side),[(side*.075,-.091,1.140),(side*.124,-.062,1.163)],radius=.0014)
    patch('Shoulder_Ivory_Inlay_'+str(side),[(side*.087,-.049,1.447),(side*.198,-.070,1.414),(side*.224,.018,1.400),(side*.120,.055,1.444)],'white','03_Tailored_Jacket')
    trim('Shoulder_Gold_Seam_'+str(side),[(side*.090,-.052,1.450),(side*.198,-.074,1.417),(side*.224,.018,1.404)],radius=.0020)
trim('Centre_Zip_Tape',[(0,-.057,1.443),(0,-.116,1.357),(0,-.113,1.260),(0,-.094,1.165),(0,-.103,1.013)],'navy',radius=.0035)
trim('Centre_Fine_Zip',[(0,-.061,1.439),(0,-.120,1.357),(0,-.117,1.260),(0,-.098,1.165),(0,-.107,1.013)],radius=.0012)
box('Zip_Pull',(.0,-.126,1.350),(.009,.004,.027),'gold','03_Tailored_Jacket',.002)
# Short stand collar with distinct front opening.
for side in [-1,1]:
    patch('Collar_Stand_'+str(side),[(side*.007,-.048,1.443),(side*.043,-.033,1.476),(side*.055,.020,1.471),(side*.067,.043,1.443)],'navy','03_Tailored_Jacket')
    trim('Collar_Rim_'+str(side),[(side*.007,-.049,1.447),(side*.043,-.034,1.479),(side*.055,.020,1.474),(side*.067,.043,1.446)],radius=.0019)
# Original directional diamond crest, not a copied game insignia.
patch('Crest_Outer_Diamond',[(-.101,-.101,1.342),(-.081,-.110,1.366),(-.061,-.112,1.342),(-.081,-.110,1.319)],'gold','03_Tailored_Jacket')
patch('Crest_Enamel',[(-.094,-.105,1.342),(-.081,-.114,1.359),(-.068,-.116,1.342),(-.081,-.114,1.326)],'teal','03_Tailored_Jacket')
trim('Crest_Wing_Left',[(-.104,-.102,1.339),(-.121,-.092,1.347),(-.130,-.083,1.344)],radius=.0014)
trim('Crest_Wing_Right',[(-.058,-.113,1.339),(-.043,-.118,1.347),(-.034,-.120,1.344)],radius=.0014)
# Back yoke, central seam and a restrained split-tail gold line.
patch('Jacket_Back_Yoke',[(-.163,.083,1.389),(-.074,.111,1.429),(.074,.111,1.429),(.163,.083,1.389),(.120,.103,1.327),(-.120,.103,1.327)],'azure','03_Tailored_Jacket')
trim('Back_Yoke_Piping',[(-.159,.087,1.387),(-.074,.115,1.425),(0,.120,1.430),(.074,.115,1.425),(.159,.087,1.387)],radius=.0018)
trim('Back_Centre_Seam',[(0,.129,1.333),(0,.113,1.20),(0,.102,1.08),(0,.119,.985)],'navy',radius=.0018)
for side in [-1,1]:trim('Hem_Seam_'+str(side),[(side*.014,-.102,.986),(side*.10,-.079,.982),(side*.165,.015,.985),(side*.10,.096,.982),(side*.014,.117,.986)],radius=.0018)
# Belt is visible below the cropped jacket hem.
ringbody('Technical_Belt',[(.940,.159,.100,0,.01),(.969,.161,.103,0,.01)],'navy','03_Tailored_Jacket',36)
box('Belt_Buckle_Frame',(0,-.099,.951),(.043,.015,.028),'gold','03_Tailored_Jacket',.004)
box('Belt_Buckle_Enamel',(0,-.109,.951),(.025,.004,.014),'teal','03_Tailored_Jacket',.002)
for side in [-1,1]:
    box('Belt_Loop_'+str(side),(side*.080,-.079,.954),(.012,.014,.035),'white','03_Tailored_Jacket',.002)
    ellipsoid('Belt_Rivet_'+str(side),(side*.081,-.089,.954),(.003,.0015,.003),'gold','03_Tailored_Jacket',10,6)
box('Ball_Marker_Case',(.160,.005,.948),(.028,.051,.067),'navy','03_Tailored_Jacket',.007)
box('Marker_Case_Trim',(.177,-.006,.949),(.003,.024,.044),'gold','03_Tailored_Jacket',.003)

# Relaxed neutral A-pose sleeves and fully modelled gloved fingers.
for side,label in [(-1,'R'),(1,'L')]:
    shoulder=Vector((side*.205,.010,1.397));elbow=Vector((side*.302,.006,1.173));wrist=Vector((side*.381,-.005,.972))
    ellipsoid('Rounded_Shoulder_'+label,(side*.207,.010,1.388),(.075,.068,.064),'blue','04_Sleeves',24,14)
    pts=[shoulder,shoulder.lerp(elbow,.30),shoulder.lerp(elbow,.68),elbow,elbow.lerp(wrist,.45),elbow.lerp(wrist,.82),wrist]
    tube('Sleeve_'+label,[tuple(p) for p in pts],[.076,.073,.062,.055,.050,.043,.039],'blue','04_Sleeves',20,widths=[.069,.066,.057,.051,.046,.039,.035])
    trim('Sleeve_Outer_Gold_'+label,[(p.x+side*r*.88,p.y,p.z) for p,r in zip(pts,[.076,.073,.062,.055,.050,.043,.039])],'gold','04_Sleeves',.0015)
    cuff_axis=(wrist-elbow).normalized();cuff0=wrist-cuff_axis*.030;cuff1=wrist+cuff_axis*.010
    tube('Cuff_Ivory_'+label,[tuple(cuff0),tuple(cuff1)],[.041,.039],'white','04_Sleeves',20)
    tube('Cuff_Gold_Rim_'+label,[tuple(cuff1-cuff_axis*.004),tuple(cuff1)],[.040,.040],'gold','04_Sleeves',20)
    palm_c=wrist+Vector((side*.020,-.001,-.052))
    ringbody('Glove_Palm_'+label,[(.979,.025,.021,side*.381,-.005),(.943,.035,.023,palm_c.x,-.007),(.910,.036,.022,palm_c.x,-.009),(.886,.030,.019,palm_c.x,-.009)],'white','05_Gloves',20)
    # Four separate polygonal fingers, with gently bent distal segments.
    for i,length in enumerate([.053,.066,.061,.048]):
        x=palm_c.x+(i-1.5)*.0165
        z=.892-.003*abs(i-1.5)
        points=[(x,-.009,z),(x,-.009,z-length*.38),(x,-.013,z-length*.76),(x,-.021,z-length)]
        tube('Glove_Finger_'+label+'_'+str(i),points,[.0080,.0077,.0067,.0047],'white','05_Gloves',10)
        trim('Finger_Knuckle_Seam_'+label+'_'+str(i),[(x-.005,-.027,z-.020),(x,-.029,z-.022),(x+.005,-.027,z-.020)],'navy','05_Gloves',.00065)
    thumb=[(palm_c.x-side*.030,-.005,.930),(palm_c.x-side*.049,-.005,.908),(palm_c.x-side*.052,-.012,.884),(palm_c.x-side*.047,-.022,.873)]
    tube('Glove_Thumb_'+label,thumb,[.011,.010,.0085,.0055],'white','05_Gloves',12)
    # Blue back-of-hand shield and gold fastening, not a mitten-shaped hand.
    patch('Glove_Back_Panel_'+label,[(palm_c.x-.023,.016,.937),(palm_c.x+.023,.016,.937),(palm_c.x+.021,.014,.907),(palm_c.x-.021,.014,.907)],'navy','05_Gloves')
    box('Glove_Fastener_'+label,(palm_c.x,.019,.940),(.026,.004,.010),'gold','05_Gloves',.002)

# Slim athletic trousers with a continuous seat and separately editable legs.
seat=ringbody('Trousers_Seat',[(.840,.142,.087,0,.016),(.920,.153,.100,0,.015),(.947,.156,.100,0,.012)],'navy','06_Trousers',32)
for i in range(32):seat.data.vertices[i].co.z+=.075*abs(math.cos(2*math.pi*i/32))
for side,label in [(-1,'R'),(1,'L')]:
    rings=[(.155,.044,.047,side*.111,.012),(.205,.044,.050,side*.110,.010),(.320,.046,.055,side*.106,.013),
           (.460,.050,.060,side*.102,.015),(.565,.056,.063,side*.099,.012),(.685,.064,.069,side*.095,.015),
           (.815,.073,.077,side*.087,.017),(.910,.077,.085,side*.078,.017),(.945,.073,.085,side*.074,.015)]
    ringbody('Trousers_Leg_'+label,rings,'navy','06_Trousers',24)
    stripe=[]
    for z,rx,ry,cx,cy in rings:
        stripe.append((cx+side*rx*.965,cy-.012,z))
    trim('Trouser_Gold_Piping_'+label,stripe,'gold','06_Trousers',.0014)
    patch('Thigh_Ivory_Insert_'+label,[(side*.153,-.024,.875),(side*.135,-.049,.868),(side*.121,-.040,.677),(side*.146,-.009,.700)],'white','06_Trousers')
    trim('Trouser_Front_Crease_'+label,[(side*.084,-.070,.855),(side*.099,-.052,.565),(side*.108,-.042,.330),(side*.110,-.035,.186)],'blue','06_Trousers',.0013)
    ringbody('Ankle_Cuff_'+label,[(.142,.045,.048,side*.111,.012),(.175,.045,.048,side*.111,.012)],'white','06_Trousers',24)

# Structured golf sneakers. Lofted cross sections follow the toe/instep/heel.
for side,label in [(-1,'R'),(1,'L')]:
    cx=side*.111
    def shoe_loft(name,rings,mat):
        verts=[];faces=[];n=20
        for y,rx,rz,zc in rings:
            for i in range(n):
                t=2*math.pi*i/n
                verts.append((cx+rx*math.cos(t),y,zc+rz*math.sin(t)))
        faces.append(tuple(range(n-1,-1,-1)))
        for j in range(len(rings)-1):
            for i in range(n):
                a=j*n+i;b=j*n+(i+1)%n;faces.append((a,b,b+n,a+n))
        faces.append(tuple((len(rings)-1)*n+i for i in range(n)))
        return mesh(name,verts,faces,mat,'07_Shoes')
    shoe_loft('Sneaker_Upper_'+label,[(.096,.034,.033,.078),(.077,.053,.055,.082),(.025,.054,.065,.086),(-.035,.058,.052,.072),(-.100,.061,.033,.056),(-.153,.052,.026,.051),(-.178,.018,.012,.048)],'white')
    shoe_loft('Sneaker_Outsole_'+label,[(.099,.036,.014,.028),(.075,.056,.016,.027),(.015,.058,.016,.027),(-.070,.063,.016,.027),(-.145,.056,.016,.027),(-.174,.018,.007,.024)],'sole')
    shoe_loft('Sneaker_Midsole_'+label,[(.097,.035,.008,.045),(.074,.056,.009,.045),(.015,.058,.009,.045),(-.070,.063,.009,.045),(-.145,.056,.009,.045),(-.177,.018,.006,.042)],'white')
    patch('Shoe_Side_Cobalt_'+label,[(cx+side*.055,.055,.095),(cx+side*.059,-.020,.094),(cx+side*.060,-.092,.062),(cx+side*.061,-.043,.052),(cx+side*.056,.056,.060)],'blue','07_Shoes')
    trim('Shoe_Gold_Sweep_'+label,[(cx+side*.057,.057,.093),(cx+side*.061,-.023,.092),(cx+side*.062,-.094,.061)],'gold','07_Shoes',.0017)
    patch('Shoe_Tongue_'+label,[(cx-.027,.012,.152),(cx+.027,.012,.152),(cx+.030,-.080,.099),(cx-.030,-.080,.099)],'navy','07_Shoes')
    for i in range(4):
        y=.005-i*.022;z=.148-i*.012
        trim('Lace_'+label+'_'+str(i),[(cx-.027,y,z),(cx,y-.004,z+.004),(cx+.027,y-.008,z)],'white','07_Shoes',.0017)
        for s in [-1,1]:ellipsoid('Eyelet_'+label+'_'+str(i)+'_'+str(s),(cx+s*.029,y-.004,z-.002),(.003,.003,.0015),'gold','07_Shoes',10,6)
    box('Shoe_Tongue_Badge_'+label,(cx,-.005,.154),(.014,.009,.003),'teal','07_Shoes',.002)
    trim('Heel_Accent_'+label,[(cx-.031,.098,.073),(cx,.106,.084),(cx+.031,.098,.073)],'blue','07_Shoes',.003)

# Evaluate all objects into material batches for a compact real-time GLB. The
# authoring scene retains every named polygon part for future rigging/editing.
bpy.context.view_layer.update()
by_material=defaultdict(list)
for obj in objects:
    assert obj.type=='MESH' and not obj.modifiers
    by_material[obj.data.materials[0]].append(obj)
batches=[]
for mat,parts in by_material.items():
    verts=[];faces=[];smooth_flags=[]
    for obj in parts:
        start=len(verts);verts.extend(tuple(obj.matrix_world@v.co) for v in obj.data.vertices)
        faces.extend(tuple(start+i for i in p.vertices) for p in obj.data.polygons)
        smooth_flags.extend(p.use_smooth for p in obj.data.polygons)
    obj=mesh('Aster_'+mat.name,verts,faces,mat,'09_Export_Batches')
    obj['authoring_parts']=[p.name for p in parts]
    for p,flag in zip(obj.data.polygons,smooth_flags):p.use_smooth=flag
    batches.append(obj)
    objects.remove(obj)

def bounds(items):
    points=[o.matrix_world@v.co for o in items for v in o.data.vertices]
    return {key:[fn(p[i] for p in points) for i in range(3)] for key,fn in [('min',min),('max',max)]}


def nearest_error(a,b):
    tree=KDTree(len(b))
    for i,p in enumerate(b):tree.insert(p,i)
    tree.balance();return max(tree.find(p)[2] for p in a)


def signature(mat):
    shader=mat.node_tree.nodes.get('Principled BSDF')
    return tuple(round(v,5) for v in shader.inputs['Base Color'].default_value)+(round(shader.inputs['Metallic'].default_value,5),round(shader.inputs['Roughness'].default_value,5))


author_vertices=sum(len(o.data.vertices) for o in objects)
polygons=sum(len(o.data.polygons) for o in objects)
triangles=sum(len(p.vertices)-2 for o in objects for p in o.data.polygons)
assert triangles<40000, f'Character triangle budget exceeded: {triangles}'
assert all(v.co.length<5 for o in objects for v in o.data.vertices)
original_points=[o.matrix_world@v.co for o in objects for v in o.data.vertices]
original_materials=Counter(signature(m) for m in by_material)
bpy.ops.object.select_all(action='DESELECT')
for o in batches:o.select_set(True)
bpy.context.view_layer.objects.active=batches[0]
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',use_selection=True,export_animations=False,export_skins=False,export_yup=True,export_extras=True)
raw=GLB.read_bytes();gltf=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
assert not gltf.get('skins') and not gltf.get('animations')
assert all('uri' not in b for b in gltf['buffers'])
assert len(gltf['materials'])==len(M)
collections['09_Export_Batches'].hide_render=True
collections['09_Export_Batches'].hide_viewport=True
for o in batches:o.hide_set(True)

# Studio, deliberately excluded from the asset.
scene.render.engine='CYCLES';scene.cycles.samples=48;scene.cycles.use_denoising=True
scene.render.resolution_x=scene.render.resolution_y=1200;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.055,.075,.115,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.55
scene.view_settings.view_transform='AgX'
floor_mat=material('Studio_Floor','D2DBE4',.85)
mesh('Studio_Ground',[(-200,-200,.002),(200,-200,.002),(200,200,.002),(-200,200,.002)],[(0,1,2,3)],floor_mat,'08_Studio',False)
for name,location,power,size in [('Key',(3,-4,5),650,4),('Fill',(-3,-1,3),330,3),('Rim',(2,3,4),850,3)]:
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size
    obj=bpy.data.objects.new(name,data);collections['08_Studio'].objects.link(obj);obj.location=location
    obj.rotation_euler=(Vector((0,0,1))-obj.location).to_track_quat('-Z','Y').to_euler()
camera_data=bpy.data.cameras.new('Character_Preview');camera=bpy.data.objects.new('Character_Preview',camera_data)
collections['08_Studio'].objects.link(camera);scene.camera=camera;camera_data.type='ORTHO';camera_data.ortho_scale=2.08
views={'front':(0,-5,1.14),'side':(5,0,1.14),'back':(0,5,1.14),'three-quarter':(3.6,-5,2.5)}
for name,location in views.items():
    camera.location=location;camera.rotation_euler=(Vector((0,0,.945))-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(OUT/('preview-'+name+'.png'));bpy.ops.render.render(write_still=True)
camera.location=views['three-quarter'];camera.rotation_euler=(Vector((0,0,.945))-camera.location).to_track_quat('-Z','Y').to_euler()
scene.render.filepath='//preview-three-quarter.png'
bpy.ops.object.select_all(action='DESELECT')
for o in objects:o.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_location=Vector((0,0,.945));area.spaces.active.region_3d.view_distance=2.6
            area.spaces.active.region_3d.view_rotation=camera.rotation_euler.to_quaternion()
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))

# Independent reimport validates actual exported geometry/materials and feet.
import_scene=bpy.data.scenes.new('Independent_GLTF_Reimport');bpy.context.window.scene=import_scene
bpy.ops.import_scene.gltf(filepath=str(GLB));bpy.context.view_layer.update()
reimport=[o for o in import_scene.objects if o.type=='MESH']
reimport_points=[o.matrix_world@v.co for o in reimport for v in o.data.vertices]
error=max(nearest_error(original_points,reimport_points),nearest_error(reimport_points,original_points))
assert error<.00001,f'GLB changed surface: {error}'
assert triangles==sum(len(p.vertices)-2 for o in reimport for p in o.data.polygons)
assert original_materials==Counter(signature(m) for m in {m for o in reimport for m in o.data.materials})
assert not bpy.data.actions and not [o for o in import_scene.objects if o.type=='ARMATURE']
assert min(p.z for p in reimport_points)>.005
for p in PROTECTED:assert hashlib.sha256(p.read_bytes()).hexdigest()==hashes[str(p.relative_to(REPO))]
report={'name':'Aster Vale','original_design':True,'blender':bpy.app.version_string,'pose':'Relaxed neutral A-pose; no rig or animation',
 'authoring_mesh_objects':len(objects),'export_meshes':len(gltf['meshes']),'export_primitives':sum(len(m['primitives']) for m in gltf['meshes']),
 'source_vertices':author_vertices,'source_polygons':polygons,'triangles':triangles,'materials':len(gltf['materials']),
 'bounds_metres':bounds(objects),'candidate_bytes':len(raw),'candidate_sha256':hashlib.sha256(raw).hexdigest(),
 'skins':len(gltf.get('skins',[])),'animations':len(gltf.get('animations',[])),
 'reimport':{'status':'PASS','mesh_count':len(reimport),'maximum_surface_error_m':error,'triangle_count_preserved':True,'materials_preserved':True,'minimum_ground_height_m':min(p.z for p in reimport_points)},
 'runtime_assets_unchanged':True,'protected_hashes':hashes,'render_engine':'Cycles, 48 samples with denoising',
 'previews':['preview-'+name+'.png' for name in views],
 'notes':['Editable named polygon parts retained in the .blend.','GLB batches shared materials to reduce draw calls.','No external images, downloads, paid services, skins, skeleton or animations.']}
(OUT/'validation.json').write_text(json.dumps(report,indent=2)+'\n')
print('CHARACTER_VALIDATION_PASS',json.dumps(report),flush=True)
