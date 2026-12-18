"""Build a standalone Blender action library. Run on the unmodified v6 master in background."""
import bpy, json, math
from mathutils import Matrix, Vector, Quaternion
from pathlib import Path

here = Path(__file__).resolve().parent
scene = bpy.context.scene
rig, club = [scene.objects[n] for n in ('ROI_Armature','Golf_Club_Rig')]
assert len(rig.data.bones)==158 and len(club.data.bones)==3
assert Path(bpy.data.filepath).name=='pangya_golf_rig.blend'
scene.frame_set(1)
scene.render.fps = 30
scene.render.fps_base = 1
bpy.context.preferences.filepaths.save_version = 0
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
# Work only on the unsaved copy. Keep all 161 bones and their parents.
for obj in (rig,club):
    obj.animation_data_clear()
    for b in obj.pose.bones:
        for c in b.constraints: c.mute=True
        b.rotation_mode='QUATERNION'
        b.matrix_basis.identity()
for original in list(bpy.data.actions):
    if original.users==0: bpy.data.actions.remove(original)
for ob in scene.objects:
    if ob.name in ('Golf_Ball','Golf_Tee') or ob.type=='EMPTY':
        ob.hide_set(True)
        ob.hide_render=True
scene.timeline_markers.clear()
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
# Frames are relative to the first key. All clips use 30 Hz, including the 4 s idle loop.
clips={
 'Entrance':setup_keys(0,12),
 'Intro':setup_keys(12,26),
 'TakeClub':setup_keys(26,38),
 'Address':setup_keys(38,54),
 'Ready':[(i,settle(i,True)) for i in range(0,121,2)],
 'WatchBall':[(0,finish),(5,finish),(24,watch),(33,watch)],
 'Par':[(0,resting),(8,pose('down','low',bow=.17,z=-.028)),(16,pose('down','fist',lean=-.05,twist=.19)),(23,pose('down','proud',twist=.12)),(36,pose('down','proud',x=.047)),(45,resting)],
 'Birdie':[(0,resting),(7,deep),(12,pose('cheer','cheer',jump=.08)),(17,happy),(22,pose('pump','cheer',kick=.55,jump=.09)),(27,pose('cheer','cheer',z=-.077,bow=.19)),(34,pose('cheer','pump',lean=.12,x=.066)),(44,pose('pump','cheer',lean=-.09,x=-.041)),(54,pose('cheer','cheer'))],
 'Eagle':[(0,resting),(7,pose('low','heart',z=-.09,twist=.45,bow=.23)),(11,pose('low','fist',z=-.11,twist=.36)),(16,gold),(22,pose('fist','punch',twist=-.29,lean=-.08)),(32,gold),(47,gold),(55,pose('low','pump',x=.04))],
 'HoleInOne':[(0,resting),(4,pose('water','water',bow=-.12)),(10,deep),(18,pose('spread','spread',jump=.07)),(24,high),(32,pose('victory','victory',jump=.23,twist=.11,bow=-.09)),(44,high),(52,pose('spread','spread',z=-.055,bow=.08)),(55,pose('spread','spread'))],
 'Bogey':[(0,resting),(11,pose('down','down',z=-.05,bow=.25)),(23,pose('droop','droop',x=.038,bow=.38,lean=-.078)),(42,pose('droop','down',bow=.22)),(52,resting)],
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

for ob in (rig,club):
    ob.animation_data_create()
    ob.animation_data.nla_tracks.new().name='ROI • Review'
    ob.show_in_front=False
    ob.data.display_type='STICK'
    ob['presentation_info']='Select a strip in the NLA Editor and press Tab to edit its Action. The v6 source lives separately.'
for n in bones:
    if n not in body and n!=ctrl:
        ob=club if n in club.pose.bones else rig
        ob.pose.bones[n].matrix_basis=local(rest,n).inverted()@local(ready,n)
# Restore neutral hair for the Blender preview. The game keeps its own hair solver.
for b in rig.pose.bones:
    if b.name.startswith('J_Sec_Hair'): b.matrix_basis.identity()
setup_names={'Entrance','Intro','TakeClub','Address','Ready'}
start=1
for name,keys in clips.items():
    scene.timeline_markers.new(name,frame=start)
    frames=list(samples(name,keys))
    for ob,joints in ((rig,body),(club,[ctrl])):
        if ob==club and name not in setup_names and name!='WatchBall': continue
        act=bpy.data.actions.new('ROI_'+name if ob==rig else 'Club_'+name)
        act.use_fake_user=True
        ob.animation_data.action=act
        prev={}
        for f,p in frames:
            for n in joints:
                if n in fingers and f not in {key[0] for key in keys}: continue
                pb=ob.pose.bones[n]
                basis=local(rest,n).inverted() @ local(p,n)
                q=basis.to_quaternion()
                if n in prev and q.dot(prev[n])<0: q.negate()
                prev[n]=q
                pb.rotation_quaternion=q
                pb.keyframe_insert(data_path='rotation_quaternion',frame=f+1,group=n)
                if n in (hips,ctrl):
                    pb.location=basis.translation
                    pb.keyframe_insert(data_path='location',frame=f+1,group=n)
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in bag.fcurves:
                        for pt in fc.keyframe_points:
                            pt.interpolation='BEZIER'
                            pt.handle_left_type=pt.handle_right_type='AUTO_CLAMPED'
                            if round(pt.co.x)-1 not in {k[0] for k in keys}: pt.type='BREAKDOWN'
        ob.animation_data.action=None
        track=ob.animation_data.nla_tracks[0]
        strip=track.strips.new(act.name,start,act)
        strip.extrapolation='NOTHING'
    for obj in (scene.objects['Golf_Club_Mesh'],scene.objects['Golf_Club_Head']):
        obj.hide_viewport=obj.hide_render=name not in setup_names and name!='WatchBall'
        for prop in ('hide_viewport','hide_render'): obj.keyframe_insert(data_path=prop,frame=start)
    start+=keys[-1][0]+1
scene.frame_start=1
scene.frame_end=start-1
scene.frame_set(1)
scene.name='ROI • Character Experience'
scene.render.fps=30
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
bpy.context.view_layer.objects.active=rig
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.overlay.show_overlays=False
            space.shading.type='SOLID'
            space.shading.color_type='TEXTURE'
            space.region_3d.view_distance=3.3
            space.region_3d.view_location=Vector((0,0,1))
            space.region_3d.view_rotation=rot('X',math.pi/2).to_quaternion()
            space.region_3d.view_perspective='ORTHO'
bpy.ops.wm.save_as_mainfile(filepath=str(here/'ROI_Experience.blend'),compress=True)
