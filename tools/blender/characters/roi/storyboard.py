"""Bake ROI's storyboard against the v6 contact rig. Run Blender -b -P storyboard.py."""
from pathlib import Path
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'male'))
from gestures import (Vector, Matrix, Quaternion, C, ctrl, hips, ready, finish, rest, clips, pose, limb,
    fingers, local, place, turn, move, pos, rot, solve, blend, ramp, export_actions,
    red_frames, settle, poses)

# Blender metres, X towards the target, -Y towards the ball. The same hand
# sockets as the full swing keep the driver, irons and putter interchangeable.
neck, head = C+'Neck', C+'Head'
poses.update({
    'reach': ((1,-.48,.27),(.94,-.54,.6),1),
    'hips': ((.68,.1,-1),(-.8,-.59,-.32),.77),
    'trail': ((1,.52,.24),(1,.25,.08),0),
    'forward': ((.3,-1,.32),(-.23,-1,.5),1),
    'up': ((.29,-.18,1),(-.12,-.1,1),0),
    'thumb': ((.26,-.25,-1),(.05,-1,.89),0),
    'drop': ((.08,-.08,-1),(.03,-.12,-1),.96),
})

def key(*args, look=0, pitch=0, **kwargs):
    p=pose(*args,**kwargs)
    for n in (neck,head):
        place(p,n,local(rest,n))
        p[n]=turn(p[n],rot('Z',look*.5)@rot('X',pitch*.5))
    return p

def target(p,side,point,leg=False,pole=None):
    prefix=limb(side)
    a,b,c=[prefix+n for n in (('UpperLeg','LowerLeg','Foot') if leg else ('UpperArm','LowerArm','Hand'))]
    sign=1 if side=='L' else -1
    pole=Vector(pole or ((sign*.56,-1,0) if leg else (sign*.6,.45,-1)))
    digits = [(n,local(p,n)) for n in fingers if not leg and n.startswith(prefix)]
    solve(p,a,b,c,move(p[c],Vector(point)),pole)
    for n,m in digits: place(p,n,m)
    return p

def stance(p,left,right):
    target(p,'L',left,True)
    return target(p,'R',right,True)

def grip(p,direction,side='L'):
    hand=limb(side)+'Hand'
    pivot=pos(ready,'Grip_'+side)
    axis=Vector((.0246,-.82,.045))-pivot
    q=axis.rotation_difference(Vector(direction)).to_matrix().to_4x4()
    m=Matrix.Translation(pos(p,hand))@q@Matrix.Translation(-pivot)
    for n in (ctrl,hand): p[n]=m@ready[n]
    for n in fingers:
        if n.startswith(limb(side)): place(p,n,local(ready,n))
    return p

def hand_on_hip(p,side):
    return target(p,side,(pos(p,hips).x+(.166 if side=='L' else -.166),-.061,1.086))

def open_hand(p,side,rotation,spread=0):
    # In the bind pose the fingers point across the X axis, palm down.
    h=limb(side)+'Hand'
    p[h]=move(rotation@rest[h],pos(p,h))
    fan={'Index1':.17,'Middle1':.035,'Ring1':-.105,'Little1':-.27,'Thumb1':.26}
    for n in fingers:
        if n.startswith(limb(side)):
            place(p,n,local(rest,n))
            angle=fan.get(n[len(limb(side)):],0)*spread
            if angle: p[n]=turn(p[n],rotation@rot('Z',angle)@rotation.inverted())

def greeting(amount):
    # Lead knee over the supporting shoe. Keep the raised knee close to
    # the thigh and fold the shin backwards rather than out to the side.
    p=key('float','reach',x=.071,lean=.10+.024*amount,twist=.29,look=-.34,pitch=-.055)
    target(p,'L',(.066,-.068,.125),True,(.03,-1,0))
    target(p,'R',(-.21,.378,.604+.038*amount),True,(.27,-1,-.5))
    foot=limb('R')+'Foot'
    p[foot]=turn(p[foot],rot('Z',-.45)@rot('X',.94))
    target(p,'R',(-.507,-.172,1.564+.065*amount),pole=(-1,0,-.6))
    open_hand(p,'R',rot('Y',.39+.42*amount)@rot('X',-1.46),1)
    target(p,'L',(.463,.05,1.024))
    open_hand(p,'L',rot('Y',.44)@rot('X',-.22))
    return p

walk,wave=greeting(0),greeting(1)
stand=key('hips','offer',x=.051,lean=-.093,twist=.115,look=-.17)
for side,x in [('L',.19),('R',-.175)]:
    target(stand,side,(x,.036,.125),True,(.04,-1,0))
target(stand,'L',(.228,-.039,1.115),pole=(1,.11,.02))
open_hand(stand,'L',rot('Y',2.62)@rot('X',1.21))
target(stand,'R',(-.34,-.135,1.207),pole=(-.45,.32,-1))
grip(stand,(-.016,.015,1),'R')
take=key('down','offer',bow=.14,pitch=.18)
target(take,'R',(-.24,-.26,1.08))
grip(take,(-1,-.25,.04),'R')
watch=stance(key('offer','watch',x=.105,lean=-.155,twist=.09,look=.17,pitch=-.135),
             (.155,.032,.125),(-.269,.032,.134))
target(watch,'R',(-.139,-.155,1.656),pole=(-1,-.09,-.02))
open_hand(watch,'R',rot('Y',3.03)@rot('X',3.04))
target(watch,'L',(.389,-.129,1.171))
grip(watch,(.04,-.06,-1))

base=grip(key('offer','down'),(.13,-.25,-1))
par=key('offer','thumb',twist=.08)
for n in fingers:
    if n.startswith(limb('R')) and 'Thumb' in n: place(par,n,local(rest,n))
relax=stance(hand_on_hip(key('offer','hips',lean=-.1,x=.109,twist=.18),'R'),
             (.17,.036,.125),(.205,-.085,.18))
wind=stance(key('fist','trail',z=-.17,x=.07,bow=.38,twist=.72,look=-.35),
            (.37,.025,.125),(-.38,.08,.125))
target(wind,'L',(.472,-.34,1.26),pole=(1,-1,-1))
target(wind,'R',(-.45,.015,1.273))
leap=stance(key('up','float',jump=.25,twist=.83,yaw=.4,look=-.64,bow=-.15,pitch=-.1),
            (-.16,.23,.83),(-.13,.21,.39))
target(leap,'L',(.425,-.126,2.038),pole=(1,-1,0))
target(leap,'R',(-.371,-.046,1.365))
def overhead(depth):
    p=stance(key('pump','pump',twist=-.63,look=.65,z=-depth,bow=depth,pitch=-depth),
             (.29,.035,.125),(-.29,.035,.125))
    target(p,'L',(-.23,-.08,1.755-depth),pole=(-1,-1,-1))
    target(p,'R',(-.3,-.08,1.75-depth))
    return p

top=overhead(0)
load=overhead(.19)
# Feet below are relative to the airborne root. Add the flight arc once,
# after solving the legs, so the knees can fold independently in flight.
air=stance(key('victory','spread',twist=.34,look=-.42,bow=-.14,pitch=.12),
           (.253,.23,.34),(-.245,.182,.203))
target(air,'L',(.448,-.06,1.659))
dive=stance(key('trail','drop',x=.084,twist=-.13,bow=.58,pitch=-.48,z=-.135),
            (.416,-.045,.125),(-.46,.146,.125))
target(dive,'R',(-.08,-.366,.596))
target(dive,'L',(.552,-.034,1.096))
def lunge(depth):
    p=stance(key('low','drop',x=.176,z=-depth,bow=2.035,twist=-.22,pitch=-1.68),
             (.425,-.045,.125),(-.46,.146,.125))
    target(p,'R',(-.016,-.385,.105))
    target(p,'L',(.532,-.025,.945))
    return p
strike=lunge(.538)
rebound=lunge(.535)
coil=stance(key('drop','trail',z=-.52,bow=1.84,pitch=-1.5),
            (.38,-.07,.125),(-.38,-.07,.125))
target(coil,'L',(.034,-.366,.126))
target(coil,'R',(-.516,-.225,.68))
soar=stance(key('forward','up',jump=.35,twist=.72,yaw=.33,look=-.42,bow=-.24,pitch=-.23),
            (-.145,.29,.88),(.016,.155,.49))
target(soar,'L',(.534,-.31,1.716))
target(soar,'R',(-.253,-.04,2.113))
jump=stance(key('fist','up',jump=.312,lean=.08,bow=-.12),(.16,.16,.45),(-.24,.075,.737))
land=stance(key('offer','drop',z=-.545,bow=1.9,pitch=-1.62,x=.04),
            (.317,-.128,.125),(-.165,.417,.188))
target(land,'R',(-.125,-.41,.135))
target(land,'L',(.39,-.19,1.126))
sad=key('drop','drop',bow=.37,pitch=.38,z=-.036)
scratch=key('offer','oops',lean=.12,twist=.13,pitch=-.05)
target(scratch,'R',(-.08,.107,1.614),pole=(-1,0,.12))
cheer=stance(key('offer','pump',jump=.232,lean=.145,bow=-.105,twist=.18,pitch=-.125),
             (.111,.226,.41),(-.167,.201,.712))
target(cheer,'R',(-.231,-.123,1.988),pole=(-1,-.18,-.09))
target(cheer,'L',(.439,-.14,1.33))
target(cheer,'R',(-.16,.183,.756),True,(-.73,-1,0))
cheer[limb('R')+'Foot']=turn(cheer[limb('R')+'Foot'],rot('X',.89))

# Keep the two reference silhouettes as the readable extremes of each take.
step=stance(key('offer','hips',x=.084,lean=-.067),(.17,.036,.125),(-.036,-.062,.224))
launch=stance(key('pump','trail',bow=.08,twist=.49,look=-.32),
              (.245,.035,.125),(-.25,.056,.125))
unfurl=stance(key('spread','trail',twist=.22,look=-.19,z=-.073),
              (.301,.018,.125),(-.31,.033,.125))
sigh=key('offer','droop',bow=.19,pitch=.21,lean=.052)
# Ballistic rise and fall between toe-off and first contact at 30 fps.
flights={'Eagle':(19,39,.52),'HoleInOne':(6,24,.42)}

# Match the settled ROI wrist roll before releasing the trail hand to shade
# the eyes. Only this character's WatchBall take uses the rolled finish.
finish=finish.copy()
pivot=pos(finish,'Grip_L')
axis=(pos(finish,'Grip_R')-pivot).normalized()
twist=Quaternion(axis,-.76).to_matrix().to_4x4()
roll=Matrix.Translation(pivot)@twist@Matrix.Translation(-pivot)
for n in [ctrl,limb('R')+'Hand',limb('L')+'Hand',*fingers]:
    finish[n]=roll@finish[n]

takes={
 'Entrance':[(0,walk),(6,wave),(12,walk)],
 'Intro':[(0,walk),(9,stand),(14,stand)],
 'TakeClub':[(0,stand),(6,take),(12,ready)],
 'Address':[(0,ready),(8,settle(30,True)),(16,ready)],
 'WatchBall':[(0,finish),(4,finish),(23,watch),(38,watch)],
 'HoleOut':[(0,base),(4,key('offer','fist',z=-.1)),(11,cheer),(15,cheer),(22,base)],
 'Par':[(0,par),(11,par),(20,step),(33,relax),(42,relax)],
 'Birdie':[(0,wind),(12,wind),(20,launch),(34,leap),(57,leap)],
 'Eagle':[(0,top),(10,top),(16,load),(19,top),(29,air),(39,dive),(43,strike),(49,rebound),(70,rebound)],
 'Albatross':[(0,coil),(15,coil),(24,unfurl),(42,soar),(80,soar)],
 'HoleInOne':[(0,base),(3,key('offer','fist',z=-.127)),(6,base),(15,jump),(24,dive),(28,land),(84,land)],
 'Bogey':[(0,sad),(11,sad),(17,sigh),(25,scratch),(31,key('offer','oops',lean=.1)),(38,scratch)],

}
for name in ('Ready','OB','Water','Miss'): takes[name]=clips[name]

def animate(name, keys):
    if name in ('Ready','Miss','Water','OB'):
        yield from red_frames(name,keys)
        return
    for f in range(keys[-1][0]+1):
        (i,a),(j,b)=next((a,b) for a,b in zip(keys,keys[1:]) if a[0]<=f<=b[0])
        t=ramp(f,i,j)
        if name=='WatchBall' and f<=4:
            yield finish
            continue
        if name=='Address' or (name=='TakeClub' and f==12):
            yield settle(min(f,16-f)*2,True) if name=='Address' and 0<f<16 else ready
            continue
        p=blend(a,b,t)
        for side in ('L','R'):
            n=limb(side)+'Foot'
            knee=limb(side)+'LowerLeg'
            thigh=limb(side)+'UpperLeg'
            pole=pos(a,knee).lerp(pos(b,knee),t)-pos(p,thigh)
            target(p,side,pos(a,n).lerp(pos(b,n),t),True,pole)
        if name in flights:
            start,end,height=flights[name]
            if start<f<end:
                u=(f-start)/(end-start)
                rise=4*height*u*(1-u)
                if name=='HoleInOne':
                    # The original leap key already carries its own root lift.
                    rise-=.312*(t if f<=15 else 1-t)
                for bone,matrix in p.items():
                    if bone!='Root': matrix.translation.z+=rise
        if name in ('Intro','TakeClub','WatchBall'):
            side='L' if name=='WatchBall' else 'R'
            h=limb(side)+'Hand'
            pivot=ready[ctrl].inverted()@pos(ready,'Grip_'+side)
            p[ctrl].translation+=pos(p,h)-p[ctrl]@pivot
        elif name not in ('Entrance','Address'):
            direction=Vector((.12,-.22,-1))
            if name=='Birdie':
                direction=Vector((-.21,.25,.92)).lerp(Vector((-.59,.14,-.79)),ramp(f,12,34))
            elif name=='Albatross':
                direction=Vector((.34,.16,.96)).lerp(Vector((1,.05,.09)),ramp(f,15,42))
            elif name=='Eagle':
                direction=Vector((1,0,.18)).lerp(Vector((.4,.86,.37)),ramp(f,19,29)).lerp(Vector((.42,-.32,-.84)),ramp(f,29,43))
            elif name=='Bogey':
                direction=Vector((.63,-.38,-.64)).lerp(direction,ramp(f,16,27))
            elif name=='HoleInOne':
                direction=direction.lerp(Vector((.13,-.12,-1)),ramp(f,22,34))
            elif name=='HoleOut':
                direction=direction.lerp(Vector((.26,-.1,.98)),ramp(f,1,10)*(1-ramp(f,15,22)))
            grip(p,direction,'R' if name in ('Birdie','Albatross') else 'L')
            if name=='Eagle' and f<26:
                close=1-ramp(f,19,26)
                socket=p[ctrl]@(ready[ctrl].inverted()@pos(ready,'Grip_R'))
                target(p,'R',pos(p,limb('R')+'Hand').lerp(socket,close),pole=(-.8,-1,-1))
        yield p

export_actions(takes,'ROI','roi_storyboard.glb',animate,(neck,head))
