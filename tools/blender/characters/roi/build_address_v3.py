"""Refine ROI's frame-one grip on the V2 pose in Blender 5.3."""
from pathlib import Path
import bpy
import math
import json
import sys
from mathutils import Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parent / 'hana'
OUT = ROOT / 'address_v3'
OUT.mkdir(exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'Address_v2.blend'))
scene = bpy.context.scene
rig = bpy.data.objects['ROI_Original_Armature']
club = bpy.data.objects['CTRL_Shared_Club_Grip']
club.name = 'Golf_Club_Master'
ball = bpy.data.objects['Address_Golf_Ball']
face = bpy.data.objects['Socket_Face_Center']
plate = bpy.data.objects['Face_Titanium_Striking_Plate']
rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
def name(part, side='C'):
    return f'J_Bip_{side}_{part}'

def bone(part, side='C'):
    return rig.pose.bones[name(part,side)]

def update():
    bpy.context.view_layer.update()

def angle(a, b):
    return math.degrees(a.angle(b))

def point(part, side='C'):
    return rig.matrix_world @ bone(part,side).head

def parent_target(label, transform, parent=None):
    target = bpy.data.objects.new(label,None)
    bpy.data.collections['Hana_Editable_IK_Controls'].objects.link(target)
    target.empty_display_type = 'ARROWS'
    target.empty_display_size = .028
    target.parent = parent
    target.matrix_world = transform
    return target

legs = {(part,side):bone(part,side).matrix.copy() for part in
        ['UpperLeg','LowerLeg','Foot','ToeBase'] for side in 'LR'}
for side in 'LR':
    shoulder = bone('Shoulder',side)
    matrix = shoulder.matrix.copy()
    matrix.translation += Vector((0,-.010,-.018))
    shoulder.matrix = matrix
    update()
head = bone('Head')
matrix = Matrix.Rotation(math.radians(-6),4,'X') @ head.matrix
matrix.translation = head.head
head.matrix = matrix
update()

# Fit the existing prop to the stance. Rotate around the shaft to make the
# striking plate face the +X shot line, allowing the driver's existing loft.
grip_position = Vector((-.145,-.355,.887))
face_position = Vector((.018,-.978,.045))
shaft = (face_position-grip_position).normalized()
club.location = grip_position
club.rotation_quaternion = Vector((0,1,0)).rotation_difference(shaft)
club.scale = Vector((1,1,1)) * ((face_position-grip_position).length/1.22)
update()
plate_axis = max(plate.data.polygons,key=lambda p:p.area).normal
normal = (plate.matrix_world.to_3x3().inverted().transposed()@plate_axis).normalized()
def perpendicular(v):
    return (v-shaft*v.dot(shaft)).normalized()
a = perpendicular(normal)
b = perpendicular(Vector((1,0,0)))
club.rotation_quaternion = Quaternion(shaft,math.atan2(shaft.dot(a.cross(b)),a.dot(b))) @ club.rotation_quaternion
update()
ball.location = face.matrix_world.translation + Vector((.073,0,0))
ball.location.z = .030

# Measure the existing grip geometry in its own coordinates. The rubber wrap
# has a slight offset from the socket, which matters at hand scale.
rubber = bpy.data.objects['Grip_Ribbed_Deep_Blue_Rubber']
to_club = club.matrix_world.inverted() @ rubber.matrix_world
points = [to_club@v.co for v in rubber.data.vertices]
center_local = Vector(tuple((min(p[k] for p in points)+max(p[k] for p in points))/2
                            if k!=1 else 0 for k in range(3)))
center = club.matrix_world@center_local
radius = max((Vector((p.x,p.z))-Vector((center_local.x,center_local.z))).length
             for p in points)*club.scale.x

def radial_distance(p):
    offset = p-center
    return (offset-shaft*offset.dot(shaft)).length

def palm_axes(side):
    wrist = rest[name('Hand',side)].translation
    forward = (rest[name('Middle1',side)].translation-wrist).normalized()
    normal = Vector((0,0,-1))
    across = normal.cross(forward).normalized()
    return forward,across,forward.cross(across).normalized()

def arm_solution(side, wrist):
    shoulder = point('UpperArm',side)
    upper = bone('UpperArm',side).bone.length
    lower = bone('LowerArm',side).bone.length
    delta = wrist-shoulder
    d = delta.length
    if d >= upper+lower-.0005 or d < abs(upper-lower)+.001:
        return None
    u = delta/d
    sign = 1 if side=='L' else -1
    outward = Vector((sign*.55,.75,-.35))
    bend = (outward-u*outward.dot(u)).normalized()
    along = (upper**2-lower**2+d**2)/(2*d)
    elbow = shoulder+u*along+bend*math.sqrt(upper**2-along**2)
    return shoulder,elbow,angle(elbow-shoulder,wrist-elbow)

# Position each palm against the rubber, then pick the combination of approach
# and roll that preserves arm length and keeps the wrist close to neutral.
grips = {}
for side, axial in [('L',-.069),('R',.037)]:
    f0,a0,n0 = palm_axes(side)
    local_frame = Matrix((f0,a0,n0)).transposed()
    wrist_rest = rest[name('Hand',side)]
    base = center+shaft*axial
    target_elbow = 13 if side=='L' else 22
    best = None
    for radial_angle in range(-125,126,5):
        initial = perpendicular(Vector(((1 if side=='L' else -1),.2,.1)))
        radial = Quaternion(shaft,math.radians(radial_angle))@initial
        tangent = shaft.cross(radial).normalized() * (1 if side=='L' else -1)
        for tilt in range(10,86,5):
            f = shaft*math.sin(math.radians(tilt))+tangent*math.cos(math.radians(tilt))
            wrist = base+radial*(radius+(.019 if side=='L' else .018))-f*.064
            solution = arm_solution(side,wrist)
            if solution is None:
                continue
            shoulder,elbow,elbow_angle = solution
            a = (-radial).cross(f).normalized()
            n = f.cross(a).normalized()
            rotation = Matrix((f,a,n)).transposed()@local_frame.transposed()
            wrist_angle = angle(f,wrist-elbow)
            score = wrist_angle**2 + 1.65*(elbow_angle-target_elbow)**2 + .015*radial_angle**2
            if best is None or score < best[0]:
                best = (score,wrist,rotation,elbow,elbow_angle,wrist_angle,radial)
    if best is None:
        raise RuntimeError(f'No reachable handle grip for {side}')
    _, wrist, rotation, elbow, elbow_angle, wrist_angle, radial = best
    transform = rotation.to_4x4()@wrist_rest
    transform.translation = wrist
    long_name = 'Left' if side=='L' else 'Right'
    anchor = transform.copy()
    anchor.translation = base
    target = parent_target(long_name+'_Grip_Target',anchor,club)
    update()
    wrist_target = parent_target(long_name+'_Wrist_IK',transform,target)
    pole = parent_target(long_name+'_Elbow_Pole',Matrix.Translation(elbow),None)
    shoulder = point('UpperArm',side)
    # Use the geometric elbow to establish the pole plane before the native
    # IK constraint takes over. The wrist follows the target in world space.
    upper_arm = bone('UpperArm',side)
    lower_arm = bone('LowerArm',side)
    for part,start,end,next_part in [('UpperArm',shoulder,elbow,'LowerArm'),('LowerArm',elbow,wrist,'Hand')]:
        original = rest[name(part,side)]
        direction = rest[name(next_part,side)].translation-original.translation
        m = direction.rotation_difference(end-start).to_matrix().to_4x4()@original
        m.translation = start
        bone(part,side).matrix = rig.matrix_world.inverted()@m
        update()
    for p in [lower_arm,bone('Hand',side)]:
        for constraint in list(p.constraints):
            p.constraints.remove(constraint)
    ik = lower_arm.constraints.new('IK')
    ik.name = 'Two bone handle IK'
    ik.target = wrist_target
    ik.pole_target = pole
    ik.chain_count = 2
    ik.iterations = 128
    ik.use_stretch = False
    update()
    # Calibrate Blender's pole angle against the intended elbow direction.
    axis = (wrist-shoulder).normalized()
    def rejection(v):
        return (v-axis*v.dot(axis)).normalized()
    actual = rejection(point('LowerArm',side)-shoulder)
    intended = rejection(elbow-shoulder)
    adjustment = math.atan2(axis.dot(actual.cross(intended)),actual.dot(intended))
    candidates = []
    for value in [adjustment,-adjustment,adjustment+math.pi,-adjustment+math.pi]:
        ik.pole_angle = (value+math.pi)%(2*math.pi)-math.pi
        update()
        candidates.append(((point('LowerArm',side)-elbow).length,ik.pole_angle))
    ik.pole_angle = min(candidates)[1]
    copy = bone('Hand',side).constraints.new('COPY_ROTATION')
    copy.name = 'Handle wrist orientation'
    copy.target = wrist_target
    copy.owner_space = copy.target_space = 'WORLD'
    update()
    grips[side] = {'axis_offset_m':axial,'elbow_bend_deg':elbow_angle,'wrist_bend_deg':wrist_angle,
                   'ik_error_m':(point('Hand',side)-wrist).length}
    target.hide_render = wrist_target.hide_render = pole.hide_render = True

# Pose the original finger chains. Select curl and spread per finger by
# checking the sampled phalanx centerlines against the measured rubber wrap.
for side in 'LR':
    f0,a0,n0 = palm_axes(side)
    curl_axis = f0.cross(n0).normalized()
    for finger in ['Index','Middle','Ring','Little','Thumb']:
        chain = [bone(f'{finger}{i}',side) for i in (1,2,3)]
        is_thumb = finger=='Thumb'
        if is_thumb:
            d = (chain[1].bone.head_local-chain[0].bone.head_local).normalized()
            axis = d.cross(n0).normalized()
        else:
            axis = curl_axis
        local = [p.bone.matrix_local.to_quaternion().inverted()@axis for p in chain]
        spread_axis = chain[0].bone.matrix_local.to_quaternion().inverted()@n0
        hand = bone('Hand',side)
        parent = hand.matrix.copy()
        lengths = [p.bone.length for p in chain]
        relatives = [chain[0].bone.parent.matrix_local.inverted()@chain[0].bone.matrix_local,
            chain[0].bone.matrix_local.inverted()@chain[1].bone.matrix_local,
            chain[1].bone.matrix_local.inverted()@chain[2].bone.matrix_local]
        def evaluate(values, apply=False):
            m = parent
            positions = []
            for i in range(3):
                q = Quaternion(local[i],math.radians(values[i]))
                if i==0:
                    q = Quaternion(spread_axis,math.radians(values[3]))@q
                if apply:
                    chain[i].rotation_quaternion = q
                m = m@relatives[i]@q.to_matrix().to_4x4()
                positions.append(rig.matrix_world@m.translation)
            positions.append(rig.matrix_world@(m@Vector((0,lengths[-1],0))))
            distances = [radial_distance(a.lerp(b,t)) for a,b in zip(positions,positions[1:]) for t in (.2,.5,.8)]
            target = radius+(.013 if is_thumb else .011)
            clearance = sum(max(0,target-d)**2 for d in distances)
            gap = min(abs(d-target) for d in distances[3:])
            tip = abs(distances[-1]-target)
            # Penalize excessive spread, forcing the fingers to wrap rather
            # than splay apart along or across the handle.
            return clearance*50+gap**2*6+tip**2+values[3]**2*.00000028
        starts = [[48,76,35,0],[65,91,51,0],[30,64,65,0]] if not is_thumb else [[25,30,35,0],[35,50,25,25],[10,60,28,-25]]
        limits = [(4,83),(10,105),(5,75),(-22,22)] if not is_thumb else [(-25,65),(0,78),(0,70),(-55,55)]
        best = None
        for initial in starts:
            v = initial.copy()
            for step in (13,7,3,1):
                for _ in range(3):
                    for i,(lo,hi) in enumerate(limits):
                        options = []
                        for d in (-step,0,step):
                            w = v.copy()
                            w[i] = max(lo,min(hi,w[i]+d))
                            options.append((evaluate(w),w))
                        v = min(options)[1]
            result = (evaluate(v),v)
            if best is None or result<best:
                best = result
        evaluate(best[1],apply=True)
    update()

# Foot and knee matrices must remain exactly those in V2.
leg_drift = max(abs(legs[(part,side)][i][j]-bone(part,side).matrix[i][j])
    for part,side in legs for i in range(4) for j in range(4))
assert leg_drift < 1e-5
assert max(g['ik_error_m'] for g in grips.values()) < .002
assert scene.frame_start == scene.frame_end == 1
for marker in scene.timeline_markers:
    marker.name = 'Address v3'
close_data = bpy.data.cameras.new('Address_Grip_Closeup')
close = bpy.data.objects.new('Address_Grip_Closeup',close_data)
scene.collection.objects.link(close)
focus = center+shaft*.014
close.location = focus+Vector((-2,-.8,-.6))
close.rotation_euler = (focus-close.location).to_track_quat('-Z','Y').to_euler()
close_data.type = 'ORTHO'
close_data.ortho_scale = .39
scene.camera = bpy.data.objects['Address_45deg']
scene.render.filepath = '//address_v3/45deg.png'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'Address_v3.blend'))
report = {'frame':1,'grips':grips,'v2_leg_matrix_drift':leg_drift,'measured_rubber_radius_m':radius,
          'club_face':tuple(face.matrix_world.translation),'ball':tuple(ball.location)}
(OUT/'validation.json').write_text(json.dumps(report,indent=2)+'\n')
print('ADDRESS_V3_CHECK',json.dumps(report),flush=True)
views = ['front','side','rear','45deg','Grip_Closeup']
for k in ([] if '--no-render' in sys.argv else views):
    scene.camera = bpy.data.objects['Address_'+k]
    if k=='Grip_Closeup':
        scene.render.resolution_x = 1920
        scene.render.resolution_y = 1440
    scene.render.filepath = str(OUT/(k+'.png'))
    bpy.ops.render.render(write_still=True)

# Supplemental inspection render. Hide jacket polygons only in a disposable
# evaluated copy after saving the actual character and the normal previews.
if '--no-render' not in sys.argv:
    import bmesh
    body = bpy.data.objects['Body']
    evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    geometry = bpy.data.meshes.new_from_object(evaluated)
    bmesh_data = bmesh.new()
    bmesh_data.from_mesh(geometry)
    skin_slots = {i for i,m in enumerate(geometry.materials) if 'SKIN' in m.name.upper()}
    bmesh.ops.delete(bmesh_data,geom=[f for f in bmesh_data.faces
        if f.material_index not in skin_slots],context='FACES')
    bmesh_data.to_mesh(geometry)
    bmesh_data.free()
    cutaway = bpy.data.objects.new('Temporary grip inspection mesh',geometry)
    scene.collection.objects.link(cutaway)
    cutaway.matrix_world = evaluated.matrix_world.copy()
    body.hide_render = True
    scene.render.filepath = str(OUT/'Grip_Inspection.png')
    bpy.ops.render.render(write_still=True)
