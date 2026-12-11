"""Create a standalone original ROI golf address pose and four review angles."""
from pathlib import Path
import bpy
import math
from mathutils import Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parent / 'hana'
OUT = ROOT / 'address_v2'
OUT.mkdir(exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'ROI_Golf.blend'))
scene = bpy.context.scene
rig = bpy.data.objects['ROI_Original_Armature']
grip = bpy.data.objects['CTRL_Shared_Club_Grip']
face = bpy.data.objects['Socket_Face_Center']
rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
def name(part, side='C'):
    return f'J_Bip_{side}_{part}'

def update():
    bpy.context.view_layer.update()

def point(part, side='C'):
    return rig.pose.bones[name(part,side)].head.copy()

def pose_bone(part, matrix, side='C'):
    rig.pose.bones[name(part,side)].matrix = matrix
    update()

def rotate(axis, degrees):
    return Matrix.Rotation(math.radians(degrees),4,axis)

def pivot(p, r):
    return Matrix.Translation(p) @ r @ Matrix.Translation(-p)

def align(part, side, start, end, next_part, roll=None):
    bone = rest[name(part,side)]
    direction = rest[name(next_part,side)].translation - bone.translation
    axis = (end - start).normalized()
    if roll:
        source_y = bone.to_quaternion() @ Vector((0,0,1))
        source_y = (source_y - direction.normalized() * source_y.dot(direction.normalized())).normalized()
        target_y = (roll - axis * roll.dot(axis)).normalized()
        source_frame = Matrix((direction.normalized(), source_y, direction.normalized().cross(source_y))).transposed()
        target_frame = Matrix((axis,target_y,axis.cross(target_y))).transposed()
        q = (target_frame @ source_frame.transposed()).to_quaternion()
    else:
        q = direction.rotation_difference(axis)
    m = q.to_matrix().to_4x4() @ bone
    m.translation = start
    pose_bone(part,m,side)

def solve(side, chain, start, end, pole):
    a, b, c = chain
    upper = (rest[name(b,side)].translation-rest[name(a,side)].translation).length
    lower = (rest[name(c,side)].translation-rest[name(b,side)].translation).length
    d = (end-start).length
    if not abs(upper-lower) < d < upper+lower:
        raise RuntimeError(f'{side} {a} cannot reach target: {d:.3f} / {upper+lower:.3f}')
    u = (end-start)/d
    bend = (pole-u*pole.dot(u)).normalized()
    along = (upper**2-lower**2+d**2)/(2*d)
    joint = start+u*along+bend*math.sqrt(max(0,upper**2-along**2))
    align(a,side,start,joint,b)
    align(b,side,joint,end,c)
    return joint

scene.frame_set(1)
update()
floor = bpy.data.objects['Preview_Floor']
floor.location.z = 0
floor.active_material.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.085,.19,.16,1)
def material(label,color,rough=.6):
    mat = bpy.data.materials.new(label)
    mat.use_nodes=True
    shader = mat.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = (*color,1)
    shader.inputs['Roughness'].default_value = rough
    return mat

bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=20,radius=.030)
ball = bpy.context.object
ball.name = 'Address_Golf_Ball'
ball.data.materials.append(material('Ball • porcelain white',(.92,.94,.99),.32))
for polygon in ball.data.polygons:
    polygon.use_smooth = True
ball.location = (.085,-1.008,.030)

camera = scene.camera
camera.data.type = 'ORTHO'
scene.render.resolution_x = 1440
scene.render.resolution_y = 1920
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.engine = 'BLENDER_EEVEE'
scene.eevee.taa_render_samples = 32
views = {'front':(0,-1,.13), 'side':(-1,0,.13), 'rear':(0,1,.13), '45deg':(-1,-1,.18)}
aim = Vector((0,-.42,.80))
camera.data.ortho_scale = 2.03

def camera_at(key):
    target = aim.copy()
    if key == '45deg':
        target.y = -.35
    camera.location = target + Vector(views[key]).normalized()*7
    camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
    update()

def render(label):
    saved_camera = scene.camera
    scene.camera = camera
    for key in views:
        camera_at(key)
        scene.render.filepath = str(OUT/f'{label}_{key}.png')
        bpy.ops.render.render(write_still=True)
    scene.camera = saved_camera

render('before')

# This scene contains a single editable pose. Detach the prior pose curves and
# turn off the old wrist constraints before positioning the original bones.
rig.animation_data_clear()
for obj in scene.objects:
    if obj.name.startswith('CTRL_'):
        obj.animation_data_clear()
        if obj != grip:
            obj.hide_set(True)
for b in rig.pose.bones:
    for c in b.constraints:
        c.mute=True
    b.matrix_basis=Matrix.Identity(4)
update()

# Stable shoulder-width base. Feet stay flat, with a small outward toe angle.
origin = rest[name('Hips')].translation
hinge = Matrix.Translation(Vector((.006,.045,-.036)))
pelvis = hinge @ pivot(origin,rotate('X',23))
upper = hinge @ pivot(origin,rotate('X',25))
pose_bone('Hips',pelvis @ rest[name('Hips')])
for part in ['Spine','Chest','UpperChest','Neck']:
    pose_bone(part,upper @ rest[name(part)])
for side, sign in [('R',-1),('L',1)]:
    ankle = rest[name('Foot',side)].translation.copy()
    ankle.x = sign*.151
    ankle.y += .008 if side=='R' else -.008
    foot = rotate('Z',sign*7) @ rest[name('Foot',side)]
    foot.translation = ankle
    solve(side,('UpperLeg','LowerLeg','Foot'),point('UpperLeg',side),ankle,Vector((sign*.10,-1,0)))
    pose_bone('Foot',foot,side)
    shoulder = upper @ rest[name('Shoulder',side)]
    shoulder.translation += Vector((0,-.018,-.012))
    pose_bone('Shoulder',shoulder,side)

# Align the face just behind the ball along +X. The grips share one shaft.
face_target = Vector((.010,-1.008,.046))
grip_pos = Vector((-.065,-.360,.953))
shaft = (face_target-grip_pos).normalized()
grip.location = grip_pos
grip.rotation_quaternion = Vector((0,1,0)).rotation_difference(shaft)
grip.scale = Vector((1,1,1))*((face_target-grip_pos).length/1.22)
update()
ball.location=(face.matrix_world.translation.x+.075,face.matrix_world.translation.y,.030)

# Each hand wraps around the same handle. Index-to-thumb roll is derived
# from ROI's unchanged rest palm, and each original finger joint is posed.
for side, sign in [('L',1),('R',-1)]:
    wrist_rest = rest[name('Hand',side)]
    f0=(rest[name('Middle1',side)].translation-wrist_rest.translation).normalized()
    n0=Vector((0,0,-1))
    a0=n0.cross(f0).normalized()
    n0=f0.cross(a0).normalized()
    facing = Vector((sign*.84,.43,-.34))
    radial=(facing-shaft*facing.dot(shaft)).normalized()
    fingers=(shaft*.77 + radial.cross(shaft)*.64).normalized()
    palm=-radial
    across=palm.cross(fingers).normalized()
    palm=fingers.cross(across).normalized()
    target_basis=Matrix((fingers,across,palm)).transposed()
    source_basis=Matrix((f0,a0,n0)).transposed()
    palm_center=grip_pos+shaft*(-.060 if side=='L' else .035)+radial*.023
    wrist=palm_center-fingers*.069
    solve(side,('UpperArm','LowerArm','Hand'),point('UpperArm',side),wrist,Vector((sign*.23,.82,-.45)))
    rotation=(target_basis@source_basis.transposed()).to_4x4()
    hand=rotation@wrist_rest
    hand.translation=wrist
    pose_bone('Hand',hand,side)
    curl_axis=f0.cross(n0).normalized()
    for finger in ['Index','Middle','Ring','Little']:
        for joint,degrees in [(1,53),(2,77),(3,39)]:
            bname=name(f'{finger}{joint}',side)
            local=rest[bname].to_quaternion().inverted()@curl_axis
            rig.pose.bones[bname].rotation_quaternion=Quaternion(local,math.radians(degrees))
    for joint,degrees in [(1,21),(2,18),(3,19)]:
        bname=name(f'Thumb{joint}',side)
        thumb_axis=rest[bname].to_quaternion().inverted()@a0
        rig.pose.bones[bname].rotation_quaternion=Quaternion(thumb_axis,math.radians(degrees))

head=upper @ rest[name('Head')]
head_turn=rotate('Z',6) @ rotate('X',7) @ head
head_turn.translation=head.translation
pose_bone('Head',head_turn)

# Measure the posed shoes, then remove the common sole offset from the armature.
def sole_heights():
    update()
    deps=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.objects['Body'].evaluated_get(deps)
    points=[mesh.matrix_world@v.co for v in mesh.data.vertices]
    return [min(p.z for p in points if p.x*s>.055) for s in [-1,1]]
soles=sole_heights()
rig.location.z -= sum(soles)/2
update()
print('ADDRESS_CHECK', 'soles',sole_heights(),'club_face',tuple(face.matrix_world.translation),
      'ball',tuple(ball.location), 'foot_separation', (point('Foot','L')-point('Foot','R')).length,flush=True)

for marker in list(scene.timeline_markers):
    scene.timeline_markers.remove(marker)
scene.timeline_markers.new('Address v2',frame=1)
scene.frame_end=1
scene.frame_set(1)
scene.render.filepath='//address_v2/after_45deg.png'
for key in views:
    camera_at(key)
    review_camera = camera.copy()
    review_camera.data = camera.data.copy()
    review_camera.name = 'Address_' + key
    scene.collection.objects.link(review_camera)
    if key == '45deg':
        scene.camera = review_camera
bpy.ops.object.select_all(action='DESELECT')
rig.hide_set(False)
rig.select_set(True)
bpy.context.view_layer.objects.active=rig
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.overlay.show_overlays=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'Address_v2.blend'))
render('after')
