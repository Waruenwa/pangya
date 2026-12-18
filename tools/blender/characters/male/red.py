"""Build the red-haired golfer on the shared swing armature. Units below are mm."""
import bpy
from mathutils import Vector as V
from math import sin,cos,pi,sqrt,exp
from pathlib import Path
from functools import lru_cache

folder=Path(__file__).resolve().parent
root=folder.parents[3]
assets=root/'public/assets/characters'
proof=root/'artifacts/red-golfer'
proof.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=30
bpy.ops.import_scene.gltf(filepath=str(assets/'roi_fullswing_v6.glb'))
rig=scene.objects['ROI_Armature']
for ob in list(scene.objects):
    if ob.parent==rig or ob.name.startswith('Icosphere'):
        bpy.data.objects.remove(ob,do_unlink=True)
rig.name='Male_Golfer'
scene.name='FullSwing'
scene.frame_start,scene.frame_end=0,89
bpy.data.orphans_purge(do_recursive=True)

@lru_cache(None)
def rgb(code):
    return V([(c/255)**2.2 for c in bytes.fromhex(code)])
skin='ffbb91'
white='f5f4ff'
navy='263054'
blue='2963d4'
red='e6283b'
dark='242537'
pants='353448'
ink='361f2c'
head='C_Head'
hips='C_Hips'
upper='C_UpperChest'
def blend(keys):
    def evaluate(p):
        h=p[2]
        for (a,bone),(b,nxt) in zip(keys,keys[1:]):
            if h<=b:
                t=max(0,(h-a)/(b-a))
                return {bone:1-t,nxt:t}
        return {keys[-1][1]:1}
    return evaluate

def start():
    global vs,fs,cols,weights
    vs,fs,cols,weights=[],[],[],[]

def finish(name,material):
    mesh=bpy.data.meshes.new(name)
    # Keep the skull and the expressions on the same scale around the neck.
    if name in ('Face','Hair'):
        for v in vs:
            v.x*=.855
            v.y*=.87
            v.z=1.529+(v.z-1.50)*.855
    mesh.from_pydata(vs,[],fs)
    mesh.update()
    for face in mesh.polygons: face.use_smooth=True
    color=mesh.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='POINT')
    for item,c in zip(color.data,cols): item.color=(*c,1)
    mat=bpy.data.materials.new(material)
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    paint=nodes.new('ShaderNodeVertexColor')
    paint.layer_name='Paint'
    shader=nodes.get('Principled BSDF')
    mat.node_tree.links.new(paint.outputs[0],shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value=.68
    mesh.materials.append(mat)
    ob=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(ob)
    ob.parent=rig
    groups={}
    for i,w in enumerate(weights):
        for bone,value in w.items():
            if value<.0001: continue
            if bone not in groups:
                assert 'J_Bip_'+bone in rig.data.bones,bone
                groups[bone]=ob.vertex_groups.new(name='J_Bip_'+bone)
            groups[bone].add([i],value,'REPLACE')
    ob.modifiers.new('Swing','ARMATURE').object=rig
    return ob

def rings(rows,col,bone,closed=True,flip=False):
    n=len(rows[0])
    for j,row in enumerate(rows):
        for i,p in enumerate(row):
            idx=len(vs)
            vs.append(V(p)*.001)
            weights.append(bone(p) if callable(bone) else {bone:1})
            cols.append(col(i/n,j/(len(rows)-1),p) if callable(col) else rgb(col))
            if j and (closed or i<n-1):
                k=idx+1 if i<n-1 else idx+1-n
                f=(idx-n,k-n,k,idx)
                fs.append(f[::-1] if flip else f)

def body(rows,col,bone,n=28):
    # z, width radius, depth radius, center y, center x
    rings([[(x+w*cos(2*pi*i/n),y+d*sin(2*pi*i/n),z) for i in range(n)]
           for z,w,d,y,x in rows],col,bone)

def oval(c,r,col,bone,n=16,m=10):
    x,y,z=c
    a,b,d=r
    body([(z-d*cos(pi*i/m),a*sin(pi*i/m),b*sin(pi*i/m),y,x) for i in range(m+1)],col,bone,n)

def tube(path,col,bone,n=12,normal=(0,0,1)):
    rows=[]
    for j,(x,y,z,r,*depth) in enumerate(path):
        axis=(V(path[min(j+1,len(path)-1)][:3])-V(path[max(0,j-1)][:3])).normalized()
        u=axis.cross(V(normal))
        if u.length<.01: u=axis.cross(V((0,1,0)))
        u.normalize()
        v=axis.cross(u)
        rows.append([V((x,y,z))+u*(r*cos(2*pi*i/n))+v*((depth[0] if depth else r)*sin(2*pi*i/n)) for i in range(n)])
    rings(rows,col,bone)

def curve(points,col,bone,n=10,normal=(0,-1,0),steps=12):
    a,b,c,d=[V(p[:3]) for p in points]
    path=[]
    for i in range(steps+1):
        t=i/steps
        k=1-t
        f=[k**3,3*t*k*k,3*k*t*t,t**3]
        rad=[sum(w*p[j] for w,p in zip(f,points)) for j in range(3,len(points[0]))]
        path.append((*sum((q*w for q,w in zip([a,b,c,d],f)),V()),*rad))
    tube(path,col,bone,n,normal)

start()
spine=blend([(980,hips),(1100,'C_Spine'),(1210,'C_Chest'),(1360,upper)])
body([(930,58,55,0,0),(966,155,104,1,0),(1005,150,95,1,0),(1021,146,92,0,0),(1038,128,77,0,0)],pants,hips)
body([(1410,72,64,22,0),(1470,62,56,20,0),(1540,50,51,19,0),(1600,63,59,16,0)],lambda u,t,p:rgb('e28b70').lerp(rgb('ffc59d'),max(0,min(1,(1550-p[2])/72))),blend([(1430,upper),(1490,'C_Neck'),(1565,head)]))
coat=[(1016,149,102),(1037,157,106),(1050,156,105),(1066,166,112),(1082,166,111),(1108,152,107),(1160,140,98),(1215,142,99),(1300,161,111),(1370,178,119),(1414,178,106),(1448,141,91),(1464,74,70)]
def jersey(u,t,p):
    x,y,z=p
    return rgb(white)*(.88+.12*cos(u*2*pi)**2)
# Interpolate the jacket surface so the diagonal seam follows its curvature.
def profile(z):
    for (a,w,d),(b,v,e) in zip(coat,coat[1:]):
        if z<=b:
            t=(z-a)/(b-a)
            return w+(v-w)*t,d+(e-d)*t
    return coat[-1][1:]
def front(x,z):
    w,d=profile(z)
    return 7-d*sqrt(max(0,1-(x/w)**2))
body([(z,*profile(z),7,0) for z in sorted(set(range(1016,1465,6))|{r[0] for r in coat})],jersey,spine,64)
for sign in (-1,1):
    rows=[]
    for dz in range(0,33,4):
        row=[]
        for j in range(97):
            theta=pi*j/96
            z=1284+dz
            for _ in range(6):
                w,d=profile(z)
                z=1284+dz-.59*sign*w*cos(theta)*min(1,4*sin(theta))
            row.append(((w+2.8)*cos(theta),7+sign*(d+2.8)*sin(theta),z))
        rows.append(row)
    rings(rows,blue,spine,False,sign<0)
body([(1014,148,104,7,0),(1020,155,108,7,0),(1047,158,108,7,0),(1051,152,106,7,0)],'e1deed',spine)
# Open standing collar with a contrasting lining and piping.
for j in range(2):
    rows=[]
    for t in (0,.16,.49,.88,.965,1):
        edge=.30+.48*t
        row=[]
        for i in range(49):
            a=edge+(2*pi-2*edge)*i/48
            x=(80+34*t-5*j)*sin(a)
            y=15-(100-5*t-5*j)*cos(a)
            z=1415+94*t+10*(1-cos(a))
            row.append((x,y,z))
        rows.append(row)
    rings(rows,lambda u,t,p:rgb(white if t>.79 else red if j else navy),upper,False,j==1)
    if not j:
        for i in (0,-1):
            tube([(*r[i],4) for r in rows],white,upper,10,(1,0,0))
# Dark undershirt follows the jacket inside the V.
rings([[(k*w,front(k*w,z)-6,z) for k in (-1,-.5,0,.5,1)] for w,z in
       [(1,1377),(17,1414),(34,1442),(37,1447),(39,1450),(41,1453),(43,1455),(45,1457),(48,1463)]],navy,upper,False)
tube([(0,front(0,z)-4,z,5) for z in range(1016,1385,8)],red,spine,10,(1,0,0))
for s in (-1,1):
    curve([(0,-116,1378,5),(s*19,-112,1417,5),(s*39,-85,1456,5),(s*79,-52,1508,4)],red,upper)
oval((0,-118,1355),(8,5,19),'bd2335',upper)
for s in (-1,1):
    side='L_' if s==1 else 'R_'
    for x0,z0,x1,z1 in [(124*s,1081,91*s,1176)]+([(91,1328,97,1418)] if s>0 else []):
        line=[]
        for j in range(12):
            t=j/11
            x,z=x0+(x1-x0)*t,z0+(z1-z0)*t
            line.append((x,front(x,z)-3,z,6))
        tube(line,red,spine,10,(1,0,0))
    arm,fore,hand=[side+k for k in ['UpperArm','LowerArm','Hand']]
    def sleeve(p):
        x=abs(p[0])
        if x<190:
            t=max(0,(x-110)/80)
            return {upper:1-t,arm:t}
        t=min(1,max(0,(x-320)/90))
        return {arm:1-t,fore:t}
    def armrow(rows,col,bone):
        tube([(s*x,28,1414,r) for x,r in rows],col,bone,20)
    armrow([(88,18),(115,58),(153,71),(179,74),(225,68),(289,60),(315,64),(334,57),(363,61),(381,55),(408,64),(438,58),(462,60),(481,48),(485,36)],navy,sleeve)
    armrow([(471,45),(479,50),(506,47),(511,38),(511,31)],'1c2542',fore)
    armrow([(483,37),(515,38),(570,32),(618,25),(645,26)],skin,fore)
    armrow([(580,30),(582,36),(609,34),(614,29)],red,fore)
    oval((s*655,28,1414),(53,40,25),white,hand)
    for digit in ('Thumb','Index','Middle','Ring','Little'):
        keys=[side+digit+str(j) for j in (1,2,3)]
        pts=[rig.data.bones['J_Bip_'+k].head_local*1000 for k in keys]
        pts.append(pts[-1]+(pts[-1]-pts[-2])*.79)
        for j,k in enumerate(keys):
            a,b=pts[j:j+2]
            r=12 if digit=='Thumb' else 9.8
            tube([(*a,r),(*b,r*.95)],white if j==0 else skin,k,8)
            oval(b,(r,r,r),white if j==0 else skin,k,8,5)
    thigh,shin,foot=[side+k for k in ('UpperLeg','LowerLeg','Foot')]
    x=s*85
    leg=blend([(525,shin),(637,thigh),(930,thigh),(1015,hips)])
    body([(324,49,48,22,x),(368,57,57,20,x),(475,60,63,15,x),(574,51,54,10,x)],skin,shin,18)
    body([(347,55,60,22,x),(372,63,67,21,x),(409,71,73,18,x),(484,67,72,19,x),(547,61,66,8,x),(570,67,69,10,x),(599,62,64,5,x),(643,69,72,7,x),(765,75,83,4,x),(910,85,99,4,x),(964,86,100,4,x),(995,54,67,5,x),(1008,31,44,5,x)],pants,leg)
    body([(334,59,64,22,x),(338,67,70,22,x),(383,70,73,22,x),(388,62,68,22,x)],dark,shin)
    oval((x+39*s,-35,361),(18,12,24),red,shin)
    oval((x+39*s,-46,361),(9,5,9),white,shin)
    body([(77,43,47,35,x),(134,44,47,32,x),(231,41,43,27,x),(340,53,55,24,x),(375,57,57,24,x)],skin,shin)
    body([(67,53,52,36,x),(152,49,52,32,x),(158,47,49,31,x)],navy,foot)
    for c,rows in [(dark,[(0,56,117,-34),(5,68,134,-37),(19,70,137,-38)]),(white,[(17,69,137,-38),(39,70,139,-38),(56,69,137,-38),(76,64,126,-36),(91,61,99,-10),(128,54,65,25),(137,50,64,26),(136,40,55,26)])]:
        body([(z,w,d,y,x) for z,w,d,y in rows],c,foot)
    rings([[(x+(w+2)*cos(a),y+(d+2)*sin(a),z+7*cos(a)**2)
           for a in [.46+i*(pi-.92)/20 for i in range(21)]]
           for z,w,d,y in [(39,70,139,-38),(56,69,137,-38),(76,64,126,-36),(91,61,99,-10),(110,58,82,8)]],red,foot,False)
    for k in (-1,1):
        tube([(x+k*47,-12,109,11),(x+k*61,-56,79,15),(x+k*65,-85,44,13)],navy,foot)
    for i in range(5):
        tube([(x-33,-104+i*17,90+i*8,4),(x,-99+i*17,98+i*9,5),(x+33,-104+i*17,90+i*8,4)],navy,foot,8)
finish('Body','Red_Body_00_SKIN')
start()
# Soft jaw taper, flattened cheek plane, warm blush.
face=[(1500,3,5,-64),(1510,35,42,-41),(1529,66,72,-22),(1559,100,98,-7),(1591,119,114,1),(1620,124,123,6),(1650,127,126,9),(1695,128,125,12),(1750,112,108,16),(1794,64,67,15),(1803,3,4,12)]
def complexion(u,t,p):
    x,y,z=p
    flush=exp(-((abs(x)-74)/28)**2-((z-1584)/16)**2) if y<0 else 0
    return rgb('ffc5a2').lerp(rgb('ef7865'),flush*.65)
body([(z,w,d,y,0) for z,w,d,y in face],complexion,head,64)
for s in (-1,1):
    oval((s*120,-18,1596),(21,16,34),skin,head)
    oval((s*127,-31,1597),(11,4,20),'db775f',head)
    curve([(s*116,-35,1581,1),(s*133,-38,1590,5),(s*136,-36,1618,5),(s*119,-34,1606,1)],skin,head)
    oval((s*119,-36,1590),(6,3,8),skin,head)
body([(1573,2,3,-110,0),(1577,7,6,-112,0),(1581,7,8,-113,0),(1585,5,8,-113,0),(1604,3,5,-112,0)],skin,head,16)
mouthStart=len(vs)
curve([(-36,-97,1554,.85),(-19,-105,1547,1.5),(20,-106,1548,1.5),(36,-96,1560,1)],'933f36',head)
mouthEnd=len(vs)
for s in (-1,1):
    curve([(s*24,-118,1652,1.5),(s*49,-113,1665,6),(s*70,-101,1668,5),(s*92,-81,1665,.3)],'902630',head)
eyeStart=len(vs)
for s in (-1,1):
    def eye(x,y,z,r,c):
        start=len(vs)
        oval((x,y,z),r,c,head,24,14)
        for p in vs[start:]:
            p.y+=.47*(p.x-.054)+3.8*(p.x-.054)**2
            p.z+=.19*(p.x-.054)
            p.x*=s
        if s<0:
            for i in range(len(fs)-24*14,len(fs)): fs[i]=fs[i][::-1]
    eye(54,-103.5,1619,(30,5,18),'fffcf5')
    eye(53,-108,1619,(15,3,18),'3b2a26')
    eye(53,-110,1618,(13,3,17),lambda u,t,p:rgb('4b3b2d').lerp(rgb('c1b455'),max(0,min(1,(1624-p[2])/22))))
    eye(53,-112,1622,(7,2,11),'241f21')
    eye(46,-115,1628,(3.5,1,4),'ffffff')
    eye(58,-114,1608,(1.3,.7,1.4),'fff2b1')
    curve([(s*23,-117,1617,.55),(s*30,-119,1637,2),(s*63,-108,1648,5),(s*89,-81,1636,.55)],ink,head)
    curve([(s*86,-85,1637,1),(s*83,-89,1636,4),(s*85,-89,1625,2),(s*84,-88,1618,.3)],ink,head)
ob=finish('Face','Red_Portrait')
ob.shape_key_add(name='Basis')
for name,dy in [('Fcl_MTH_Fun',.009),('Red_Frown',-.016)]:
    key=ob.shape_key_add(name=name,from_mix=False)
    key.value=0
    for p in list(key.data)[mouthStart:mouthEnd]:
        p.co.z+=dy*((p.co.x/.032)**2-.32)
        p.co.y-=.003
blink=ob.shape_key_add(name='Fcl_EYE_Close',from_mix=False)
blink.value=0
for p in list(blink.data)[eyeStart:]:
    p.co.z=1.632+.06*(p.co.z-1.631)-4.5*(abs(p.co.x)-.046)**2

start()
oval((0,25,1694),(135,137,126),'8d152b',head,32,18)
oval((0,72,1631),(116,86,108),'8d152b',head,28,16)
def lock(points,normal=(0,-1,0),tone='dc2837'):
    def tint(u,t,p):
        c=rgb('681427').lerp(rgb(tone),.28+.68*sin(pi*t)**.9)
        return c*(.65+.35*sin(u*2*pi)+.14*cos(6*pi*u)) + rgb('ff6653')*(.29*exp(-((t-.42)/.105)**2)*max(0,sin(u*2*pi)))
    curve([(x,y,z,w,w*.39) for x,y,z,w in points],tint,head,16,normal,15)
# Overlapping, swept locks around the crown and nape.
for j,count in enumerate((10,11,10)):
    for i in range(count):
        a=-1.61+3.22*i/(count-1)
        def strand(angle,r,z,w): return (sin(angle)*r,24+cos(angle)*r,z,w)
        z=1794-j*75-17*abs(a)+8*sin(i*2.1)
        bend=.15*sin(i*2.8+j)
        lock([strand(a*.61,54+j*19,z+20,7),strand(a-.15,165-j*6,z+36,53),
              strand(a+.05,169-j*9,z-47,39),strand(a+bend,189-j*25,z-85+19*cos(i*2.8),.1)],
             (sin(a),cos(a),0),'e42f39' if j==0 else 'be2133')
for i in range(8):
    a=-1.6+3.2*i/7
    lock([strand(.3,12,1810,5),strand(a*.68,95,1851,45),
          strand(a,130,1786,44),strand(a+.23,172,1770+11*cos(3*i),0)],(sin(a),cos(a),.75))
for s in (-1,1):
    for i in range(3):
        lock([(s*47,-28,1796-i*45,7),(s*119,-59,1800-i*46,44),(s*149,-29,1717-i*45,24),(s*(201-i*12),-4,1763-i*48,.4)])
    lock([(s*73,-74,1752,9),(s*137,-77,1700,46),(s*112,-67,1621,24),(s*110,-71,1576,.4)])
    lock([(s*12,-42,1805,7),(s*63,-86,1827,44),(s*125,-47,1766,34),(s*166,-22,1813,.3)])
for path in [
 [(25,-70,1792,6),(-73,-104,1801,72),(-111,-107,1704,42),(-130,-53,1644,0)],
 [(32,-69,1804,14),(-50,-130,1775,54),(-69,-130,1703,31),(-93,-99,1640,.2)],
 [(45,-89,1787,8),(12,-158,1767,55),(-46,-158,1690,26),(-81,-121,1646,0)],
 [(46,-90,1785,5),(56,-153,1732,36),(23,-161,1698,24),(-19,-133,1640,.1)],
 [(40,-68,1795,10),(102,-123,1761,50),(108,-84,1680,32),(122,-68,1650,.1)],
 [(37,-70,1790,9),(40,-144,1727,25),(101,-114,1706,21),(106,-86,1673,.2)],
 [(22,-51,1791,17),(54,-81,1845,32),(-10,-51,1880,16),(-51,-31,1867,.1)],
 [(36,-43,1796,9),(65,-65,1821,29),(93,-50,1838,10),(112,-41,1824,.2)]]:
    lock(path,tone='ee2c36')
    # Tapered streaks follow the swept front locks.
    if path[0][1]<-65:
        curve([(x+2,y-w*.395,z,w*.024) for x,y,z,w in path],'e44144',head,6,steps=15)
finish('Hair','Red_Scarlet')
for frame,label in [(0,'Address'),(14,'Takeaway'),(33,'Top'),(40,'Downswing'),(45,'Impact'),(54,'Follow through'),(89,'Finish')]:
    scene.timeline_markers.new(label,frame=frame)
scene.frame_set(0)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(folder/'red-swing.blend'),compress=True)
rig.data.pose_position='REST'
for ob in scene.objects:
    if ob.type=='MESH' and ob.name not in ('Body','Face','Hair'): ob.hide_render=True
scene.render.engine='CYCLES'
scene.cycles.samples=12
scene.cycles.use_denoising=True
scene.render.film_transparent=True
scene.view_settings.view_transform='Khronos PBR Neutral'
scene.world=bpy.data.worlds.new('Studio')
scene.world.color=(.65,.67,.76)
for loc,power in [((-1.8,-3,4),175),((1,.8,3),178),((1,-2,1.5),45)]:
    bpy.ops.object.light_add(type='AREA',location=loc)
    ob=bpy.context.object
    ob.rotation_euler=(V((0,0,1.5))-ob.location).to_track_quat('-Z','Y').to_euler()
    ob.data.energy=power
    ob.data.size=2.2
bpy.ops.object.camera_add()
cam=scene.camera=bpy.context.object
cam.data.type='ORTHO'
for name,loc,z,scale,size in [('portrait',(1.01,-3,.035),1.61,.498,480),('front',(0,-3,0),.94,2.04,768),('back',(0,3,0),.94,2.04,768),('side',(3,0,0),.94,2.04,768),('angle',(1.8,-3,0),.94,2.04,768)]:
    cam.location=V(loc)+V((0,0,z))
    cam.rotation_euler=(-V(loc)).to_track_quat('-Z','Y').to_euler()
    if name=='portrait':
        cam.rotation_euler.rotate_axis('Z',-.12)
    cam.data.ortho_scale=scale
    scene.render.resolution_x=scene.render.resolution_y=size
    scene.render.filepath=str(proof/(name+'.png'))
    bpy.ops.render.render(write_still=True)
    if name=='portrait': (assets/'red-portrait.png').write_bytes((proof/'portrait.png').read_bytes())
