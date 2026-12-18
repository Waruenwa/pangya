"""Bake RED gestures on the same rest matrices and endpoint samples as the swing.
Run with Blender in background. The arm and leg IK uses the ROI pose conventions.
"""
import bpy, json, math, struct
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion

folder=Path(__file__).resolve().parent
here=folder.parent/'roi/experience'
assets=folder.parents[3]/'public/assets/characters'
bpy.ops.wm.open_mainfile(filepath=str(here/'ROI_Experience.blend'))
scene=bpy.context.scene
rig,club=[scene.objects[n] for n in ('ROI_Armature','Golf_Club_Rig')]
bones = {b.name:b for obj in (rig,club) for b in obj.data.bones}
parent = {n:b.parent.name if b.parent else None for n,b in bones.items()}
rest = {n:b.matrix_local.copy() for n,b in bones.items()}
def local(p,n):
    return p[parent[n]].inverted() @ p[n] if parent[n] else p[n].copy()
def place(p,n,m):
    p[n] = p[parent[n]] @ m if parent[n] else m.copy()
def rot(axis,angle):
    return Matrix.Rotation(angle,4,axis)
fix = rot('X',math.pi/2)
def reference(raw):
    p = {}
    for n in bones:
        loc,q,scale = raw[n]
        m = Matrix.LocRotScale(Vector(loc),Quaternion([q[3],*q[:3]]),Vector(scale))
        place(p,n,m if parent[n] else fix@m)
    return p
data=json.loads((here/'endpoints.json').read_text())
ready,finish = (reference(data[k]) for k in ('ready','finish'))
C='J_Bip_C_'
hips=C+'Hips'
ctrl='Golf_Club_CTRL'
def pos(p,n): return p[n].translation
sides=('L','R')
def limb(side): return 'J_Bip_'+side+'_'
def move(m,v):
    out=m.copy()
    out.translation=v
    return out
def turn(m,q): return move(q@m,m.translation)
def align(m,a,b):
    return turn(m,Vector(a).rotation_difference(Vector(b)).to_matrix().to_4x4())
def mix(a,b,t):
    x,u,s=a.decompose()
    y,v,r=b.decompose()
    return Matrix.LocRotScale(x.lerp(y,t),u.slerp(v,t),s.lerp(r,t))
def blend(a,b,t):
    out={}
    for n in bones: place(out,n,mix(local(a,n),local(b,n),t))
    return out
def solve(p,n1,n2,n3,target,pole):
    # Two-link IK with a stable bend plane and unscaled limb lengths.
    start=pos(p,n1)
    a=pos(p,n2)-start
    b=pos(p,n3)-pos(p,n2)
    reach=target.translation-start
    axis=reach.normalized()
    length=min(reach.length,a.length+b.length-1e-7)
    d=(length**2+a.length_squared-b.length_squared)/(2*length)
    elbow=axis*d+(pole-axis*pole.dot(axis)).normalized()*math.sqrt(max(0,a.length_squared-d*d))
    p[n1]=align(p[n1],a,elbow)
    p[n2]=move(align(p[n2],b,axis*length-elbow),start+elbow)
    p[n3]=move(target,start+axis*length)

# Pose vocabulary in Blender world space. The character faces -Y, anatomical left +X.
# Upper arm and forearm directions, then finger opening from closed to relaxed.
poses={
    'down':((.24,.08,-1),(-.05,-.4,-1),.59),
    'float':((1,-.08,-.58),(.94,-.35,-.39),.94),
    'spread':((1,-.04,.13),(.84,-.27,.35),1),
    'salute':((1,-.51,.04),(-.72,-.22,1),.95),
    'wave':((.95,-.2,.22),(-.23,-.35,1),1),
    'proud':((.45,.12,-1),(-.57,-.98,.52),.12),
    'fist':((.39,-.15,-1),(-.35,-.82,1),0),
    'cheer':((.83,-.35,-.42),(.14,-.38,1),0),
    'pump':((.72,-.32,.04),(-.22,-.35,1),0),
    'punch':((.5,-.2,1),(.21,-.08,1),0),
    'victory':((.89,-.16,.76),(.71,-.28,1),1),
    'heart':((.45,-.18,-1),(-.94,-.8,.98),.35),
    'low':((.38,.37,-1),(.27,-.18,-1),0),
    'oops':((1,.04,-.16),(-.7,.08,1),.55),
    'water':((.59,.17,-1),(.29,-1,.12),.96),
    'droop':((.1,-.3,-1),(.08,-.57,-1),.7),
    'offer':((.47,.1,-1),(.15,-1,-.09),.36),
    'watch':((.81,-.38,.02),(-.82,-.45,1),.95)
}
fingers=[n for n in bones if parent[n] and any(part in n for part in ('Index','Middle','Ring','Little','Thumb')) and n.startswith('J_Bip_')]
body=[n for n in bones if n in [hips,C+'Spine',C+'Chest',C+'UpperChest'] or
      any(n==limb(s)+k for s in sides for k in ('Shoulder','UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot')) or n in fingers]
def arm(p,side,key,yaw=0):
    prefix=limb(side)
    u,l,h=[prefix+x for x in ('UpperArm','LowerArm','Hand')]
    a,b,openness=poses[key]
    sign=1 if side=='L' else -1
    for joint,child,direction in ((u,l,a),(l,h,b)):
        goal=rot('Z',yaw).to_3x3()@Vector((direction[0]*sign,direction[1],direction[2]))
        place(p,joint,local(rest,joint))
        place(p,child,local(rest,child))
        p[joint]=align(p[joint],pos(p,child)-pos(p,joint),goal)
    place(p,h,local(rest,h))
    for n in fingers:
        if n.startswith(prefix): place(p,n,mix(local(ready,n),local(rest,n),openness))
def pose(left='down',right='down',*,x=0,z=0,lean=0,bow=0,twist=0,kick=0,jump=0,yaw=0):
    p=ready.copy()
    m=move(rest[hips],Vector((x,.033,.982+z)))
    p[hips]=m
    for part,ratio in [('Spine',.45),('Chest',.35),('UpperChest',.20)]:
        n=C+part
        place(p,n,local(rest,n))
        p[n]=turn(p[n],rot('Z',twist*ratio)@rot('Y',lean*ratio)@rot('X',bow*ratio))
    for side,gesture in zip(sides,(left,right)):
        pre=limb(side)
        for part in ('Shoulder','UpperArm','UpperLeg','LowerLeg','Foot'):
            n=pre+part
            place(p,n,local(rest,n))
        arm(p,side,gesture,twist)
        foot=ready[pre+'Foot'].copy()
        if side=='R' and kick:
            foot.translation+=Vector((.08,.39,.25))*kick
            foot=turn(foot,rot('X',.75*kick))
        solve(p,pre+'UpperLeg',pre+'LowerLeg',pre+'Foot',foot,Vector((.18 if side=='L' else -.18,-1,0)))
    orbit=Matrix.Translation((0,.036,jump))@rot('Z',yaw)@Matrix.Translation((0,-.036,0))
    for n in body: p[n]=orbit@p[n]
    return p

# Keep the club rigid relative to the glove while the free hand gestures.
def hold(p,source,direction):
    hand=limb('L')+'Hand'
    grip=pos(source,'Grip_L')
    face=ready[ctrl].inverted()@Vector((.0246,-.82,.045))
    axis=source[ctrl]@face-grip
    rotation=axis.rotation_difference(Vector(direction)).to_matrix().to_4x4()
    transform=Matrix.Translation(pos(p,hand))@rotation@Matrix.Translation(-grip)
    for n in (ctrl,'Grip_L','Grip_R',hand): p[n]=transform@source[n]
    for n in fingers:
        if n.startswith(limb('L')): place(p,n,local(source,n))
    return p

resting=pose()
# One continuous setup, cut into four NLA strips. Independent timing curves let
# the hips lead the shoulders, then the wrists and the head of the club settle.
def ramp(f,a,b):
    t=max(0,min(1,(f-a)/(b-a)))
    return t*t*(3-2*t)

def settle(f, idle=False):
    p=ready.copy()
    if idle:
        cycle=math.tau*f/120
        shift=.009*math.sin(cycle)**3
        lift=.004*math.sin(cycle)**2
        unwind=.021*math.sin(cycle)**2
        twist=.021*math.sin(cycle)**3
        wrist=release=waggle=0
    else:
        shift=-.031+.054*ramp(f,1,21)-.023*ramp(f,21,48)
        lift=.011-.019*ramp(f,0,9)+.024*ramp(f,9,22)-.016*ramp(f,22,49)
        unwind=.106+.036*ramp(f,4,18)-.142*ramp(f,18,50)
        twist=-.16-.14*ramp(f,2,16)+.30*ramp(f,16,46)
        wrist=1-ramp(f,23,53)
        release=1-ramp(f,8,36)
        waggle=.08*ramp(f,5,21)-.115*ramp(f,21,39)+.035*ramp(f,39,54)
    p[hips]=move(ready[hips],pos(ready,hips)+Vector((shift,0,lift)))
    for part,weight in [('Spine',.40),('Chest',.35),('UpperChest',.25)]:
        n=C+part
        place(p,n,local(ready,n))
        p[n]=turn(p[n],rot('Z',twist*weight)@rot('X',-unwind*weight)@rot('Y',-shift*weight))
    pivot=pos(ready,'Grip_L')
    offset=Vector((.018*wrist,.047*wrist,.064*wrist+.11*max(0,waggle)))
    hold_matrix=Matrix.Translation(pivot+offset)@rot('Y',waggle)@rot('X',.052*wrist-1.1*max(0,waggle))@Matrix.Translation(-pivot)
    for n in (ctrl,'Grip_L','Grip_R'): p[n]=hold_matrix@ready[n]
    for side in sides:
        pre=limb(side)
        for part in ('UpperLeg','LowerLeg','Foot','Shoulder','UpperArm','LowerArm','Hand'):
            n=pre+part
            place(p,n,local(ready,n))
        for upper,lower,end in [('UpperLeg','LowerLeg','Foot'),('UpperArm','LowerArm','Hand')]:
            a,b,c=pre+upper,pre+lower,pre+end
            target=ready[c].copy()
            if end=='Hand':
                target=hold_matrix@target
                if side=='R':
                    target.translation+=Vector((-.227,.09,-.127))*release
                    target=turn(target,rot('Z',-.35*release))
            pole=pos(ready,b)-pos(ready,a)
            if end=='Hand' and side=='R':
                # Relax the elbow beside the ribs before closing the second hand.
                pole=pole.lerp(Vector((-.17,.14,-.18)),release)
            solve(p,a,b,c,target,pole)
        for n in fingers:
            if n.startswith(pre):
                place(p,n,mix(local(ready,n),local(rest,n),.52*release if side=='R' else 0))
    return p

setup=[settle(f) for f in range(55)]
setup[-1]=ready
def setup_keys(a,b): return [(i-a,setup[i]) for i in range(a,b+1)]
watch=finish.copy()
arm(watch,'R','watch',1.23)
arm(watch,'L','down',1.23)
hold(watch,finish,(.63,.55,-.71))
deep=pose('heart','heart',z=-.12,bow=.32)
high=pose('victory','victory',jump=.19,lean=.025,bow=-.11)
gold=pose('low','punch',x=.051,lean=-.15,twist=-.21,bow=-.08)
happy=pose('cheer','pump',x=.035,lean=-.12,kick=.86,jump=.19)
clips={
 'Entrance':setup_keys(0,12),
 'Intro':setup_keys(12,26),
 'TakeClub':setup_keys(26,38),
 'Address':setup_keys(38,54),
 'Ready':[(i,settle(i,True)) for i in range(0,121,2)],
 'WatchBall':[(0,finish),(5,finish),(24,watch),(33,watch)],

 'Par':[(0,resting),(10,pose('down','offer',twist=-.14)),(21,pose('down','offer',lean=-.09)),(36,pose('down','proud',lean=.09,x=.04)),(46,pose('down','proud',twist=.12))],
 'Birdie':[(0,resting),(8,pose('low','fist',z=-.135,twist=.42,bow=.24)),(17,pose('float','punch',kick=1,jump=.25,twist=-.42,lean=.12)),(23,happy),(31,pose('low','fist',z=-.095,bow=.16)),(45,pose('low','pump',twist=-.2))],
 'Eagle':[(0,resting),(12,pose('punch','pump',twist=.36)),(19,pose('punch','punch',bow=-.12)),(26,pose('low','droop',z=-.32,bow=.78,twist=-.27,x=.12)),(40,pose('low','offer',z=-.23,bow=.39,twist=-.23,x=.12)),(57,gold)],
 'Albatross':[(0,resting),(10,pose('low','droop',z=-.32,bow=.8,twist=.42)),(17,pose('spread','float',jump=.09)),(26,pose('punch','spread',kick=1,jump=.39,bow=-.21,twist=-.4)),(42,pose('victory','spread',kick=.83,jump=.28,bow=-.14,twist=.27)),(54,deep),(66,high)],
 'HoleInOne':[(0,resting),(6,deep),(15,pose('cheer','punch',jump=.32,kick=1,twist=.23)),(23,pose('pump','punch',jump=.21,kick=.68)),(32,pose('offer','droop',z=-.36,bow=.89,x=.09)),(49,pose('offer','droop',z=-.31,bow=.58,x=.09)),(61,pose('down','punch',twist=.2))],
 'Bogey':[(0,resting),(12,pose('droop','droop',bow=.44,z=-.063)),(22,pose('droop','down',bow=.38)),(33,pose('down','oops',lean=.12)),(41,pose('down','oops',lean=.04,twist=.15))],
 'Miss':[(0,resting),(6,pose('float','water',bow=-.12)),(13,pose('down','oops',lean=.16)),(21,pose('down','salute',lean=.12,bow=.13)),(27,pose('down','oops',lean=.12)),(34,resting)],
 'Water':[(0,resting),(7,pose('spread','water',bow=-.18,z=-.04)),(12,pose('water','water',twist=-.15)),(17,pose('water','water',bow=.28,z=-.071)),(20,pose('water','droop',bow=.27))],
 'OB':[(0,resting),(6,pose('down','oops',bow=.14,z=-.061)),(14,pose('droop','droop',z=-.29,bow=.76)),(20,pose('droop','droop',z=-.25,bow=.66))]
}

# Keep transforms local to each joint. Re-solve the supporting legs between
# poses so a weight shift does not also drag both shoes across the green.
def interpolate(name,a,b,t):
    p=blend(a,b,t)
    if name!='WatchBall':
        for side in sides:
            pre=limb(side)
            foot=pre+'Foot'
            target=mix(a[foot],b[foot],t)
            pole=target.to_3x3()@ready[foot].to_3x3().inverted()@Vector((.18 if side=='L' else -.18,-1,0))
            solve(p,pre+'UpperLeg',pre+'LowerLeg',foot,target,pole)
    if name=='WatchBall':
        p[ctrl]=p['J_Bip_L_Hand']@finish['J_Bip_L_Hand'].inverted()@finish[ctrl]
    return p

def samples(name,keys):
    if name in setup_names:
        yield from keys
        return
    for (f,a),(g,b) in zip(keys,keys[1:]):
        yield f,a
        # Preserve the main accents as editable key poses and add breakdowns.
        for i in range(f+1,g):
            t=(i-f)/(g-f)
            yield i,interpolate(name,a,b,t*t*(3-2*t))
    yield keys[-1]


setup_names={'Entrance','Intro','TakeClub','Address','Ready'}
# Wave with the free hand, then return it to the original take-away path.
for i in range(25):
    p=setup[i]
    original=p.copy()
    wave=p.copy()
    arm(wave,'R','wave',.26*math.sin(i*.33))
    weight=min(1,(24-i)/11)
    for n in body:
        if n.startswith('J_Bip_R_') and not any(t in n for t in ('Leg','Foot')):
            place(p,n,mix(local(original,n),local(wave,n),weight))

doc_names=[b for b in bones if b.startswith('J_Bip_') and b not in ('J_Bip_C_Neck','J_Bip_C_Head') and 'Toe' not in b]
doc_names.extend([ctrl,'Root'])
doc={'asset':{'version':'2.0','generator':'RED • Blender'},'scene':0,'scenes':[{'nodes':[]}],
     'nodes':[], 'animations':[], 'accessors':[], 'bufferViews':[]}
blob=bytearray()
def accessor(rows,kind):
    offset=len(blob)
    for row in rows: blob.extend(struct.pack('<'+'f'*len(row),*row))
    view={'buffer':0,'byteOffset':offset,'byteLength':len(blob)-offset}
    a={'componentType':5126,'type':kind,'count':len(rows),'bufferView':len(doc['bufferViews'])}
    if kind=='SCALAR': a.update(min=rows[0],max=rows[-1])
    doc['bufferViews'].append(view)
    doc['accessors'].append(a)
    return len(doc['accessors'])-1


def transform(p,n):
    m=local(p,n) if parent[n] else fix.inverted()@p[n]
    q=m.to_quaternion()
    return tuple(m.translation),(q.x,q.y,q.z,q.w)
def export_actions(takes, prefix, filename, bake, extra=()):
    names = [*doc_names, *extra]
    for i,n in enumerate(names):
        xyz,q=transform(ready,n)
        node={'name':n,'translation':xyz,'rotation':q}
        children=[names.index(b) for b in names if parent[b]==n]
        if children: node['children']=children
        if not parent[n]: doc['scenes'][0]['nodes'].append(i)
        doc['nodes'].append(node)
    doc['asset']['generator'] = prefix + ' • Blender'
    for title,keys in takes.items():
        name=prefix+'_'+title
        frames=[[transform(p,n) for n in names] for p in bake(title,keys)]
        times=accessor([[(i/scene.render.fps)] for i in range(len(frames))],'SCALAR')
        clip={'name':name,'channels':[],'samplers':[]}
        for j,n in enumerate(names):
            if n=='Root' or n==ctrl and title in ('Miss','Water','OB'): continue
            if n in extra and title in ('Ready','Miss','Water','OB'): continue
            for column,path,kind in [(0,'translation','VEC3'),(1,'rotation','VEC4')]:
                if column==0 and n not in (ctrl,hips): continue
                rows=[frame[j][column] for frame in frames]
                if column==1:
                    for i in range(1,len(rows)):
                        if sum(a*b for a,b in zip(rows[i-1],rows[i]))<0:
                            rows[i]=tuple(-a for a in rows[i])
                fixed=all(max(abs(x-y) for x,y in zip(row,rows[0]))<1e-6 for row in rows)
                clip['channels'].append({'sampler':len(clip['samplers']),'target':{'node':j,'path':path}})
                clip['samplers'].append({'input':accessor([[0]],'SCALAR') if fixed else times,
                  'output':accessor(rows[:1] if fixed else rows,kind),'interpolation':'LINEAR'})
        doc['animations'].append(clip)

    doc['buffers']=[{'byteLength':len(blob)}]
    meta=json.dumps(doc,separators=(',',':'),allow_nan=False).encode()
    meta+=b' '*(-len(meta)%4)
    glb=struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(blob),len(meta),b'JSON')+meta+struct.pack('<I4s',len(blob),b'BIN\0')+blob
    (assets/filename).write_bytes(glb)

def red_frames(title,keys):
    for frame,p in samples(title,keys):
        p=p.copy()
        if title in ('Par','Birdie','Eagle','Albatross','HoleInOne','Bogey'):
            # Aim the head away from the body while the glove moves.
            direction=Vector((.58,-.14,-1))
            if title=='Birdie':
                direction=Vector((.92,.55,-.44))
            elif title=='Albatross':
                direction=Vector((1,.23,-.58+1.02*ramp(frame,10,24)))
            elif title=='Eagle':
                direction=Vector((.9,.21,-.72)).lerp(Vector((-1,.05,.22)),ramp(frame,0,13)*(1-ramp(frame,19,27)))
            elif title=='HoleInOne':
                direction=Vector((.5,.16,-.86)).lerp(Vector((.26,.05,.97)),ramp(frame,18,31))
            hold(p,ready,direction)
        yield p

if __name__ == '__main__':
    export_actions(clips,'RED','red_experience.glb',red_frames)
