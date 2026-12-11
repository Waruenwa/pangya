"""Build ROI's frame-one neutral interlock on the saved V3 control rig."""
import bpy
import bmesh
import json
import math
import sys
from pathlib import Path
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent / 'hana'
OUT = ROOT / 'address_v4'
OUT.mkdir(exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'Address_v3.blend'))
scene = bpy.context.scene
rig = bpy.data.objects['ROI_Original_Armature']
master = bpy.data.objects['Golf_Club_Master']
rubber = bpy.data.objects['Grip_Ribbed_Deep_Blue_Rubber']
assert scene.frame_current == scene.frame_start == scene.frame_end == 1

def update():
    bpy.context.view_layer.update()

def pb(side, key):
    return rig.pose.bones[f'J_Bip_{side}_{key}']

def point(side, key):
    return rig.matrix_world @ pb(side,key).head

def ortho(v, axis):
    return (v-axis*v.dot(axis)).normalized()

rest = {b.name:b.matrix_local.copy() for b in rig.data.bones}
axis = (master.matrix_world.to_3x3() @ Vector((0,1,0))).normalized()
grip_mesh = [master.matrix_world.inverted() @ rubber.matrix_world @ v.co for v in rubber.data.vertices]
offset = Vector(((min(p.x for p in grip_mesh)+max(p.x for p in grip_mesh))/2,0,
                 (min(p.z for p in grip_mesh)+max(p.z for p in grip_mesh))/2))
origin = master.matrix_world@offset
radius = max(math.hypot(p.x-offset.x,p.z-offset.z) for p in grip_mesh)*master.scale.x
cross = ortho(Vector((1,0,0)),axis)
legs = [pb(s,n).matrix.copy() for s in 'LR' for n in ('UpperLeg','LowerLeg','Foot')]

def sample_arm(side, wrist):
    shoulder = point(side,'UpperArm')
    delta = wrist-shoulder
    upper = pb(side,'UpperArm').bone.length
    lower = pb(side,'LowerArm').bone.length
    d = delta.length
    if d >= upper+lower-.002 or d <= abs(upper-lower):
        return None
    u = delta.normalized()
    v = ortho(Vector((.50 if side=='L' else -.50,.8,-.5)),u)
    q = (upper**2-lower**2+d**2)/(2*d)
    elbow = shoulder+u*q+v*math.sqrt(upper*upper-q*q)
    return elbow, (wrist-elbow).normalized(), math.degrees((elbow-shoulder).angle(wrist-elbow))

def palm_basis(side):
    w = pb(side,'Hand').bone.head_local
    f = (pb(side,'Middle1').bone.head_local-w).normalized()
    n = ortho(Vector((0,0,-1)),f)
    return Matrix((f,n.cross(f),n)).transposed()

# The photo guide shows a diagonal grip in the left finger pads, the right
# palm opposing it, and both thumb edges pointing towards the shaft tip.
# Search only this reference-shaped family, with arm reach and wrist angle
# deciding the best member. No random bone rotations are used.
palms={}
for side, station, label in [('L',-.045,'Left'),('R',.034,'Right')]:
    sign = 1 if side=='L' else -1
    reference = palm_basis(side)
    best = None
    for roll in range(-68,73,4):
        radial = Quaternion(axis,math.radians(roll+(-28 if side=='L' else -2)))@(cross*sign)
        tangent = radial.cross(axis).normalized()*sign
        for slope in range(18,72,3):
            f = axis*math.sin(math.radians(slope))+tangent*math.cos(math.radians(slope))
            palm_normal = -radial
            across = palm_normal.cross(f).normalized()
            matrix = Matrix((f,across,palm_normal)).transposed()@reference.transposed()
            contact = origin+axis*station+radial*(radius+(.014 if side=='L' else .020))-tangent*.013
            wrist = contact-f*.066
            arm = sample_arm(side,wrist)
            if not arm:
                continue
            elbow, fore, bend = arm
            wrist_angle = math.degrees(f.angle(fore))
            error = 1.65*wrist_angle**2 + 1.05*(bend-20)**2 + .25*roll**2 + .11*(slope-32)**2
            # Keep the visible knuckle row close to the base of the grip.
            if best is None or error<best[0]:
                best=(error,wrist,matrix,elbow,radial,tangent,bend,wrist_angle)
    if best is None:
        raise RuntimeError(f'Hand cannot reach the interlock: {side}')
    _,wrist,matrix,elbow,radial,tangent,bend,wrist_angle=best
    target = bpy.data.objects[label+'_Grip_Target']
    wrist_target = bpy.data.objects[label+'_Wrist_IK']
    anchor = target.matrix_world.copy()
    anchor.translation = origin+axis*station
    target.matrix_world = anchor
    update()
    frame = matrix.to_4x4()@rest[pb(side,'Hand').name]
    frame.translation = wrist
    wrist_target.matrix_world = frame
    bpy.data.objects[label+'_Elbow_Pole'].location = elbow
    palms[side] = (radial,tangent,bend,wrist_angle)
    update()

def radial_parts(p):
    d = p-origin
    y = d.dot(axis)
    return y,d-axis*y

def joint_chain(side,digit):
    return [pb(side,digit+str(j)) for j in (1,2,3)]

def travel(side,digit):
    chain = joint_chain(side,digit)
    return [(b.bone.head_local.copy(), b.bone.matrix_local.copy()) for b in chain]

def finger_fit(side,digit,destinations,angles):
    """Fit three phalanges to a sketched arc in the cylinder's coordinates."""
    chain = joint_chain(side,digit)
    parent = pb(side,'Hand').matrix.copy()
    bind = [b.bone.matrix_local.copy() for b in chain]
    relative=[chain[0].bone.parent.matrix_local.inverted()@bind[0],
              bind[0].inverted()@bind[1],bind[1].inverted()@bind[2]]
    forward = (chain[1].bone.head_local-chain[0].bone.head_local).normalized()
    f0,n0 = palm_basis(side).col[0].copy(),palm_basis(side).col[2].copy()
    flex = (forward if digit=='Thumb' else f0).cross(n0).normalized()
    flex_axes = [m.to_quaternion().inverted()@flex for m in bind]
    spread_axis = bind[0].to_quaternion().inverted()@n0
    opposition_axis = bind[0].to_quaternion().inverted()@f0
    limit = [(5,90),(15,100),(10,85),(-23,23),(-17,17)]
    if digit=='Thumb':
        limit = [(-35,78),(-15,80),(-18,80),(-68,68),(-80,80)]
    if (side,digit) in [('L','Index'),('R','Little')]:
        limit[3]=(-46,46)
        limit[4]=(-38,38)

    def evaluate(v,apply=False):
        transform=parent
        pos=[]
        for i,b in enumerate(chain):
            q=Quaternion(flex_axes[i],math.radians(v[i]))
            if i==0:
                q=Quaternion(opposition_axis,math.radians(v[4]))@Quaternion(spread_axis,math.radians(v[3]))@q
            if apply:
                b.rotation_quaternion=q
            transform=transform@relative[i]@q.to_matrix().to_4x4()
            pos.append(rig.matrix_world@transform.translation)
        # The imported leaf's tail is a display axis. Extend the anatomical
        # middle-to-distal line in the distal joint's own rotation instead.
        tip_offset = bind[2].to_quaternion().inverted()@(chain[2].bone.head_local-chain[1].bone.head_local).normalized()*chain[2].bone.length*.78
        pos.append(rig.matrix_world@(transform@tip_offset))
        errors = sum((p-d).length_squared*w for p,d,w in zip(pos[1:],destinations,[1,1.8,2]))
        for start,end in zip(pos,pos[1:]):
            for k in (.18,.4,.65,.85):
                _,rad=radial_parts(start.lerp(end,k))
                errors += 24*max(0,radius+.006-rad.length)**2
        natural = sum((a-b)**2 for a,b in zip(v,angles))*.00000039
        return errors+natural
    best=None
    for seed in (angles,[angles[0],angles[1],angles[2],-20,20],[65,76,40,10,-20]):
        values=[max(lo,min(hi,x)) for x,(lo,hi) in zip(seed,limit)]
        for step in (18,9,4,2):
            for _ in range(3):
                for i,(lo,hi) in enumerate(limit):
                    options=[]
                    for shift in (-step,0,step):
                        candidate=values.copy()
                        candidate[i]=max(lo,min(hi,candidate[i]+shift))
                        options.append((evaluate(candidate),candidate))
                    values=min(options)[1]
        result=(evaluate(values),values)
        if best is None or result<best:
            best=result
    evaluate(best[1],True)
    update()
    return best[1]

wrap_angles={}
for side in 'LR':
    radial, tangent, _, _ = palms[side]
    sign = 1 if side=='L' else -1
    for digit in ('Index','Middle','Ring','Little'):
        start = point(side,digit+'1')
        y,rad=radial_parts(start)
        start_angle=math.atan2(axis.dot(radial.cross(rad.normalized())),radial.dot(rad.normalized()))
        # Progress from the proximal knuckle to the opposite side of the
        # cylindrical grip, staying in each finger's separate axial lane.
        direction=-sign
        pts=[]
        for step,rot in enumerate((42,101,158)):
            sub=Quaternion(axis,start_angle+math.radians(rot)*direction)@radial
            pts.append(origin+axis*(y+(.006,.005,.003)[step])+sub*(radius+.009))
        wrap_angles[side+digit]=finger_fit(side,digit,pts,[57,72,50,0,0])

# Locate the join on the thumb-free side. The index and pinky leave their
# individual wrap arcs and hook on opposite banks of the same seam.
left_rad=palms['L'][0]
seam=(left_rad.cross(axis)).normalized()
join_y=-.004
join=origin+axis*join_y+seam*(radius+.011)
seam_across=axis.cross(seam).normalized()
for side,digit,sign in [('L','Index',-1),('R','Little',1)]:
    targets=[join+axis*(sign*.022)+seam_across*(sign*.013),
             join+axis*(sign*.011)-seam_across*(sign*.012)+seam*(.003 if side=='R' else 0),
             join+axis*(-sign*.006)-seam_across*(sign*.014)+seam*(.005 if side=='R' else 0)]
    wrap_angles[side+digit]=finger_fit(side,digit,targets,[48,65,34,0,0])
# Lead thumb lies along the top of the handle beneath the trail palm. The
# right thumb pads the opening beside its index finger.
top=-seam
for side,ys in [('L',[-.045,-.012,.015]),('R',[.053,.078,.095])]:
    targets=[origin+axis*y+top*(radius+.010) for y in ys]
    wrap_angles[side+'Thumb']=finger_fit(side,'Thumb',targets,[25,30,20,0,0])

# Refine the junction against the deformed skin. Finger centerlines alone
# cannot tell whether the outer skin of two adjacent fingers interpenetrates.
body=bpy.data.objects['Body']
skin_polys={}
for side in 'LR':
    groups={g.index for g in body.vertex_groups if g.name.startswith('J_Bip_'+side+'_')
        and any(d in g.name for d in ('Hand','Thumb','Index','Middle','Ring','Little'))}
    hand_vertices={v.index for v in body.data.vertices if sum(g.weight for g in v.groups if g.group in groups)>.75}
    skin_polys[side]=[tuple(p.vertices) for p in body.data.polygons if all(i in hand_vertices for i in p.vertices)
        and 'SKIN' in body.data.materials[p.material_index].name.upper()]
rubber_tree=BVHTree.FromPolygons([rubber.matrix_world@v.co for v in rubber.data.vertices],
    [tuple(p.vertices) for p in rubber.data.polygons])
def intersections():
    update()
    obj=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    v=[obj.matrix_world@p.co for p in obj.data.vertices]
    left,right=(BVHTree.FromPolygons(v,skin_polys[k]) for k in 'LR')
    return len(left.overlap(rubber_tree)),len(right.overlap(rubber_tree)),len(left.overlap(right))

before_clearance=intersections()
for step in (12,6,3):
    for side,digit in [('R','Little'),('L','Index'),('L','Middle'),('R','Index'),('R','Thumb'),
                       ('R','Middle'),('L','Thumb'),('R','Ring'),('L','Ring'),('L','Little')]:
        chain=joint_chain(side,digit)
        f,a,n=[palm_basis(side).col[i].copy() for i in range(3)]
        for b,axis_hint in [(chain[0],n),(chain[1],f.cross(n)),(chain[2],f.cross(n))]:
            baseline=b.rotation_quaternion.copy()
            initial=intersections()
            if sum(initial)==0:
                break
            best=(sum(initial),baseline)
            local=b.bone.matrix_local.to_quaternion().inverted()@axis_hint
            for direction in (-1,1):
                candidate=Quaternion(local,math.radians(step*direction))@baseline
                b.rotation_quaternion=candidate
                counts=intersections()
                if sum(counts)<best[0]:
                    best=(sum(counts),candidate)
            b.rotation_quaternion=best[1]
clearance=intersections()
assert max(abs(m[i][j]-pb(s,n).matrix[i][j]) for m,(s,n) in zip(legs,
    [(s,n) for s in 'LR' for n in ('UpperLeg','LowerLeg','Foot')]) for i in range(4) for j in range(4)) < .0001
assert all((point(s,'Hand')-bpy.data.objects[label+'_Wrist_IK'].matrix_world.translation).length<.002
           for s,label in [('L','Left'),('R','Right')])
scene.timeline_markers[0].name = 'Address v4'
review = []
focus = origin+axis*.009
for label,d in [('face_on',(-1,-2,-.30)),('trail',(2,-.9,-.35)),
                ('lead',(-2,-.5,.35)),('down_handle',(.18,-1.4,.9))]:
    data=bpy.data.cameras.new('Grip_V4_'+label)
    cam=bpy.data.objects.new('Grip_V4_'+label,data)
    scene.collection.objects.link(cam)
    cam.location=focus+Vector(d).normalized()*2
    cam.rotation_euler=(focus-cam.location).to_track_quat('-Z','Y').to_euler()
    data.type='ORTHO'
    data.ortho_scale=.35
    review.append((label,cam))
scene.camera=bpy.data.objects['Address_45deg']
scene.render.filepath='//address_v4/full_body.png'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'Address_v4.blend'))
(OUT/'pose_report.json').write_text(json.dumps({'frame':1,
    'grip_radius_m':radius,'surface_intersection_pairs_before':before_clearance,
    'surface_intersection_pairs_after':clearance,'elbow_wrist_angles_deg':{s:p[2:] for s,p in palms.items()},
    'finger_flex_and_spread_degrees':wrap_angles},indent=2)+'\n')
print('V4_READY',[(s,p[2:]) for s,p in palms.items()],before_clearance,clearance,flush=True)
if '--no-render' in sys.argv:
    sys.exit(0)
bpy.ops.render.render(write_still=True)
scene.render.resolution_x,scene.render.resolution_y=1920,1440
for label,cam in review:
    scene.camera=cam
    scene.render.filepath=str(OUT/(label+'.png'))
    bpy.ops.render.render(write_still=True)
# Inspection-only cutaway, so the original oversized cuffs remain in the blend.
body=bpy.data.objects['Body']
evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
geometry=bpy.data.meshes.new_from_object(evaluated)
bm=bmesh.new()
bm.from_mesh(geometry)
slots={i for i,m in enumerate(geometry.materials) if 'SKIN' in m.name.upper()}
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index not in slots],context='FACES')
bm.to_mesh(geometry)
bm.free()
cutaway=bpy.data.objects.new('Temporary inspection mesh',geometry)
scene.collection.objects.link(cutaway)
cutaway.matrix_world=evaluated.matrix_world.copy()
body.hide_render=True
for label,cam in review:
    scene.camera=cam
    scene.render.filepath=str(OUT/('inspect_'+label+'.png'))
    bpy.ops.render.render(write_still=True)
