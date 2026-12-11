"""Reference-led Hana NormalShot reconstruction on the unmodified ROI skin.

Blender 5.3, 60 FPS. Primary reference: ujUyybG_78c, 7.600–10.000s,
30 FPS. See references/hana-normal-frames and hana-reference-analysis.json.
This is a monocular reconstruction, not original game animation data.
"""
import bpy
import math
import json
import hashlib
import struct
import tempfile
import shutil
import sys
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion, Euler
from bpy_extras.object_utils import world_to_camera_view

D = Path(__file__).resolve().parent
REPO = D.parents[3]
OUT = D / 'hana'
OUT.mkdir(exist_ok=True)
(OUT/'previews').mkdir(exist_ok=True)
SOURCE = Path.home()/'Desktop/ROI.vrm'
FPS = 60
FRAMES = 145
RENDER = '--render' in sys.argv

# Manual samples taken from the actual 30 FPS gameplay frames. Positions are
# reconstructed in native ROI Blender metres: +Z up, forward=-Y, lead side=+X.
# Occluded depth cannot be measured from this one camera; inferred depth is
# recorded explicitly rather than described as recovered source bone data.
# source frame, grip xyz, shaft direction, torso lean, hip yaw, shoulder yaw,
# root lift, lead shift, trail heel, head compensation.
KEYS = [
 (0,  (0,-.32,.99), (0,-.65,-.76), 28,0,0, 0,0,0,-10),
 (5,  (0,-.32,.99), (-.08,-.65,-.75),28,0,-2,0,0,0,-10),
 (8,  (-.01,-.31,.99),(-.58,-.43,-.69),29,-3,-8,0,-.005,0,-10),
 (11, (-.02,-.24,1.04),(-.90,.20,-.39),27,-7,-18,0,-.01,0,-8),
 (13, (-.03,-.12,1.12),(-.55,.82,.08),24,-10,-26,0,-.012,0,-8),
 (16, (-.025,.0,1.26),(-.46,.68,.57),26,-13,-38,0,-.014,0,-2),
 (19, (-.015,.09,1.44),(-.15,.40,.90),27,-16,-48,0,-.015,0,2),
 (22, (0,.15,1.55),(.60,-.15,.78),28,-18,-54,0,-.015,0,6),
 (24, (.01,.15,1.55),(.93,-.06,-.36),28,-18,-55,0,-.015,0,8),
 (27, (.01,.15,1.55),(.93,-.06,-.36),28,-18,-55,0,-.015,0,8),
 (29, (.005,.12,1.50),(.86,-.17,.48),27,-13,-48,0,-.01,0,4),
 (31, (0,-.01,1.32),(.36,.64,.68),18,-3,-30,0,0,0,-5),
 (33, (0,-.20,1.08),(.40,.916,.02),25,10,-5,0,.01,0,-10),
 (34, (.005,-.28,1.00),(.13,.28,-.95),28,18,10,0,.015,3,-10),
 (35, (.01,-.32,.99),(0,-.65,-.76),28,24,18,0,.02,7,-10),
 (36, (.025,-.35,1.03),(.08,-.92,-.38),24,32,30,.005,.025,12,-8),
 (38, (.04,-.36,1.24),(.10,-.76,.64),14,48,60,.04,.035,22,-3),
 (40, (.045,-.28,1.45),(.04,.06,.997),4,64,86,.07,.045,32,2),
 (42, (.045,-.21,1.50),(.04,.52,.853),0,76,105,.04,.05,42,2),
 (46, (.045,-.19,1.50),(.10,.70,.70),0,80,110,0,.05,50,0),
 (50, (.045,-.18,1.49),(.26,-.22,.94),0,80,110,0,.05,52,0),
 (54, (.045,-.18,1.49),(.72,-.55,.42),0,80,110,0,.05,52,0),
 (58, (.045,-.18,1.49),(.89,-.44,.08),0,80,110,0,.05,52,0),
 (62, (.045,-.18,1.49),(.60,-.29,.745),0,80,110,0,.05,52,0),
 (66, (.045,-.18,1.49),(.10,.30,.949),0,80,110,0,.05,52,0),
 (71, (.045,-.18,1.49),(.04,.52,.853),0,80,110,0,.05,52,0),
 (72, (.045,-.18,1.49),(.04,.52,.853),0,80,110,0,.05,52,0),
]
MILESTONES = [('Address',0),('Takeaway',8),('Half_Backswing',13),
 ('Full_Backswing',24),('Downswing',33),('Impact',35),
 ('Follow_Through',42),('Finish',69)]
# Manually observed pixel landmarks in the decoded 480x360 gameplay frames.
# None marks the occluded club head at the top: that depth is inferred.
TRACK = [
 (0,(149,215),(239,296)),(5,(149,215),(237,296)),
 (8,(149,215),(211,296)),(11,(143,208),(155,270)),
 (13,(132,190),(80,172)),(16,(119,174),(37,106)),
 (19,(109,153),(87,50)),(22,(105,141),None),
 (24,(105,140),None),(27,(105,140),None),
 (29,(107,143),None),(31,(118,174),None),
 (33,(125,205),(76,201)),(34,(141,217),(172,266)),
 (35,(151,218),(239,294)),(36,(155,207),(245,239)),
 (38,(161,181),None),(40,(148,153),None),
 (42,(134,147),(74,52)),(46,(130,145),(102,86)),
 (50,(130,145),(179,137)),(54,(130,145),(219,183)),
 (58,(130,145),(193,186)),(62,(130,145),(142,98)),
 (66,(130,145),(76,51)),(71,(130,145),(66,67)),
 (72,(130,145),(66,67)),
]
CAM_AIM=Vector((0,-1.17,1.28))
CAM_DEPTH=Vector((-6,-2,1.8)).normalized()
CAM_RIGHT=Vector((0,0,1)).cross(CAM_DEPTH).normalized()
CAM_UP=CAM_DEPTH.cross(CAM_RIGHT).normalized()
PIXEL_SCALE=4.667/480
def screen(p):
    v=p-CAM_AIM
    return Vector((240+v.dot(CAM_RIGHT)/PIXEL_SCALE,180-v.dot(CAM_UP)/PIXEL_SCALE))
def from_screen(pixel,depth):
    return CAM_AIM+CAM_RIGHT*((pixel[0]-240)*PIXEL_SCALE)+CAM_UP*((180-pixel[1])*PIXEL_SCALE)+CAM_DEPTH*depth
def screen_track(t):
    for i in range(len(TRACK)-1):
        a,b=TRACK[i:i+2]
        if t<=b[0]:break
    u=max(0,min(1,(t-a[0])/(b[0]-a[0])));u=u*u*(3-2*u)
    hand=Vector(a[1]).lerp(Vector(b[1]),u)
    # The top club head is occluded; use a flagged inferred endpoint near the
    # head silhouette rather than pretending to have measured it.
    ca=a[2] or (147,148);cb=b[2] or (147,148)
    tip=Vector(ca).lerp(Vector(cb),u)
    return hand,tip,not(a[2] is None or b[2] is None)

def digest_mesh(obj):
    h=hashlib.sha256()
    for v in obj.data.vertices: h.update(struct.pack('<3f', *v.co))
    for p in obj.data.polygons: h.update(struct.pack('<'+'I'*len(p.vertices), *p.vertices))
    for uv in obj.data.uv_layers:
        for item in uv.data: h.update(struct.pack('<2f', *item.uv))
    if obj.data.shape_keys:
        for key in obj.data.shape_keys.key_blocks:
            for v in key.data: h.update(struct.pack('<3f', *v.co))
    return h.hexdigest()

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
with tempfile.TemporaryDirectory() as td:
    p=Path(td)/'ROI.glb';shutil.copyfile(SOURCE,p)
    bpy.ops.import_scene.gltf(filepath=str(p),bone_heuristic='FORTUNE',disable_bone_shape=True)
rig=next(o for o in scene.objects if o.type=='ARMATURE')
rig.name='ROI_Original_Armature'
meshes=[o for o in scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers)]
baseline={o.name:digest_mesh(o) for o in meshes}
for o in list(scene.objects):
    if o!=rig and o not in meshes: bpy.data.objects.remove(o,do_unlink=True)
rest={b.name:b.matrix_local.copy() for b in rig.data.bones}
def bn(part,side='C'):return f'J_Bip_{side}_{part}'
for b in rig.pose.bones:b.rotation_mode='QUATERNION'

controls=bpy.data.collections.new('Hana_Editable_IK_Controls');scene.collection.children.link(controls)
def empty(name,location=(0,0,0)):
    o=bpy.data.objects.new(name,None);controls.objects.link(o)
    o.empty_display_type='SPHERE';o.empty_display_size=.035;o.location=location
    o.rotation_mode='QUATERNION';o.hide_render=True
    return o
grip=empty('CTRL_Shared_Club_Grip');grip.empty_display_type='ARROWS';grip.empty_display_size=.15
hand_targets={s:empty('CTRL_Hand_'+s) for s in ['R','L']}
poles={s:empty('CTRL_Elbow_Pole_'+s) for s in ['R','L']}
def signed_angle(a,b,axis):
    return math.atan2(axis.dot(a.cross(b)),a.dot(b))
for side in ['R','L']:
    first=rig.data.bones[bn('UpperArm',side)]
    axis=(first.tail_local-first.head_local).normalized()
    pole=Vector(((-.5 if side=='R' else .5),-.3,1.15))
    pn=axis.cross(pole-first.head_local)
    projected=pn.cross(axis).normalized()
    ik=rig.pose.bones[bn('LowerArm',side)].constraints.new('IK')
    ik.name='Hana two-hand grip IK';ik.target=hand_targets[side]
    ik.pole_target=poles[side];ik.pole_angle=signed_angle(first.matrix_local.col[0].to_3d(),projected,axis)
    ik.chain_count=2;ik.use_stretch=False;ik.iterations=128
    rot=rig.pose.bones[bn('Hand',side)].constraints.new('COPY_ROTATION')
    rot.name='Hana grip wrist orientation';rot.target=hand_targets[side]
    rot.owner_space='WORLD';rot.target_space='WORLD'
    for part in ['UpperArm','LowerArm']:
        rig.pose.bones[bn(part,side)].ik_stretch=0
    # A perfectly straight imported T-pose is an IK singularity. A small,
    # keyed seed bend lets Blender solve the elbow to the actual wrist target.
    rig.pose.bones[bn('LowerArm',side)].rotation_quaternion=Quaternion((0,0,1),.2)

# Finger articulation only: the underlying original geometry and shape keys
# remain untouched. Save the palm frame for wrist alignment to the shared grip.
finger_pose={};hand_frames={}
for side in ['R','L']:
    wrist=rest[bn('Hand',side)].translation
    forward=(rest[bn('Middle1',side)].translation-wrist).normalized()
    normal=Vector((0,0,-1));across=normal.cross(forward).normalized()
    normal=forward.cross(across).normalized()
    hand_frames[side]=Matrix((forward,across,normal)).transposed()
    curl_axis=forward.cross(normal).normalized()
    for finger in ['Index','Middle','Ring','Little']:
        for joint,degrees in [(1,55),(2,80),(3,55)]:
            name=bn(finger+str(joint),side)
            local_axis=rest[name].to_quaternion().inverted()@curl_axis
            finger_pose[name]=Quaternion(local_axis,math.radians(degrees))

# Use the existing project club solely as a separately animated prop.
before=set(scene.objects)
bpy.ops.import_scene.gltf(filepath=str(REPO/'public/assets/clubs/driver_01.glb'),disable_bone_shape=True)
club=set(scene.objects)-before
cg=next(o for o in club if o.name.startswith('Socket_Grip_Center'))
cf=next(o for o in club if o.name.startswith('Socket_Face_Center'))
src_grip=cg.matrix_world.translation.copy();src_face=cf.matrix_world.translation.copy()
length=1.22
fitting=(src_face-src_grip).rotation_difference(Vector((0,1,0))).to_matrix().to_4x4()
fitting=Matrix.Scale(length/(src_face-src_grip).length,4)@fitting@Matrix.Translation(-src_grip)
for obj in club:
    if obj.parent not in club:
        w=fitting@obj.matrix_world;obj.parent=grip;obj.matrix_world=w

def around(p,r):return Matrix.Translation(p)@r@Matrix.Translation(-p)
def rmat(degrees,axis):return Matrix.Rotation(math.radians(degrees),4,axis)
def assign(name,m):rig.pose.bones[name].matrix=m;bpy.context.view_layer.update()
def orient_joint(name,start,end,rest_end):
    direction=rest_end-rest[name].translation
    q=direction.rotation_difference(end-start)
    m=q.to_matrix().to_4x4()@rest[name];m.translation=start
    assign(name,m)

def leg(side,pelvis_delta,heel,lift):
    thigh=bn('UpperLeg',side);shin=bn('LowerLeg',side);foot=bn('Foot',side)
    hip=pelvis_delta@rest[thigh].translation
    foot_rest=rest[foot].copy()
    # Narrow Hana stance; do not widen or rescale the original character.
    foot_rest.translation.x += .018 if side=='L' else -.018
    toe=rest[bn('ToeBase',side)].translation.copy();toe.x=foot_rest.translation.x
    fd=around(toe,rmat(heel,'X'))
    foot_matrix=fd@foot_rest;foot_matrix.translation.z+=lift
    end=foot_matrix.translation
    a=(rest[shin].translation-rest[thigh].translation).length
    b=(rest[foot].translation-rest[shin].translation).length
    direction=end-hip;distance=direction.length
    if distance>=a+b: raise RuntimeError(f'Unreachable leg {side}: {distance} >= {a+b}')
    unit=direction.normalized();along=(a*a-b*b+distance*distance)/(2*distance)
    height=math.sqrt(max(0,a*a-along*along))
    pole=Vector((.06 if side=='L' else -.06,-1,0));bend=pole-unit*pole.dot(unit);bend.normalize()
    knee=hip+unit*along+bend*height
    orient_joint(thigh,hip,knee,rest[shin].translation)
    orient_joint(shin,knee,end,rest[foot].translation)
    assign(foot,foot_matrix)

def sample(t):
    for i in range(len(KEYS)-1):
        a,b=KEYS[i:i+2]
        if t<=b[0]:break
    u=max(0,min(1,(t-a[0])/(b[0]-a[0])))
    # Smooth interpolation between manually matched samples; no new time warp.
    v=u*u*(3-2*u)
    position=Vector(a[1]).lerp(Vector(b[1]),v)
    qa=Vector((0,1,0)).rotation_difference(Vector(a[2]).normalized())
    qb=Vector((0,1,0)).rotation_difference(Vector(b[2]).normalized())
    q=qa.slerp(qb,v)
    values=[a[k]+(b[k]-a[k])*v for k in range(3,len(a))]
    return position,q,values

stats=[]
def pose(t):
    pos,q,values=sample(t)
    lean,hip_yaw,chest_yaw,lift,shift,heel,head_comp=values
    # Original joint locations and all bone lengths are retained. FK handles
    # Hana's torso intent; native IK solves the two wrists from one club frame.
    hip0=rest[bn('Hips')].translation
    root=Matrix.Translation((shift,.015,-.022+lift))
    pelvis=root@around(hip0,rmat(hip_yaw,'Z'))
    assign(bn('Hips'),pelvis@rest[bn('Hips')])
    torso=root@around(hip0,rmat(lean,'X')@rmat(chest_yaw,'Z'))
    for part in ['Spine','Chest','UpperChest','Neck']:
        assign(bn(part),torso@rest[bn(part)])
    head=torso@around(rest[bn('Neck')].translation,rmat(head_comp,'X'))
    head_matrix=head@rest[bn('Head')]
    # In the source the head keeps looking at the ball through the backswing;
    # it does not rotate to face the viewer with the shoulder turn.
    head_yaw=0 if t<35 else min(1,(t-35)/7)*85
    head_rotation=rmat(lean+head_comp,'X')@rmat(head_yaw,'Z')@rest[bn('Head')]
    head_rotation.translation=head_matrix.translation
    assign(bn('Head'),head_rotation)
    for side in ['R','L']:
        assign(bn('Shoulder',side),torso@rest[bn('Shoulder',side)])
        leg(side,pelvis,heel if side=='R' else 0,lift)
    hand_pixel,tip_pixel,tip_visible=screen_track(t)
    projected=(CAM_RIGHT*(tip_pixel.x-hand_pixel.x)+CAM_UP*(hand_pixel.y-tip_pixel.y))*PIXEL_SCALE
    old_shaft=q@Vector((0,1,0))
    depth_sign=1 if old_shaft.dot(CAM_DEPTH)>=0 else -1
    depth_component=math.sqrt(max(.0001,1-min(.9999,projected.length/length)**2))*depth_sign
    shaft=(projected/length+CAM_DEPTH*depth_component).normalized()
    q=Vector((0,1,0)).rotation_difference(shaft)
    preferred_depth=(pos-CAM_AIM).dot(CAM_DEPTH)
    if 13<t<34:preferred_depth+=.24*math.sin(math.pi*(t-13)/21)
    # Search unobserved camera depth while keeping the observed grip position
    # fixed in the image. Different body proportions must not stretch the arms.
    best=None
    for i in range(81):
        depth=preferred_depth+(i-40)*.0125
        candidate=from_screen(hand_pixel,depth);overflow=0
        for side in ['L','R']:
            palm=(q@Vector((1 if side=='L' else -1,0,0))).normalized()
            target=candidate+shaft*(-.075 if side=='L' else .018)+palm*.018
            start=rig.pose.bones[bn('UpperArm',side)].head
            reach=sum(rig.data.bones[bn(p,side)].length for p in ['UpperArm','LowerArm'])-.004
            overflow+=max(0,(target-start).length-reach)**2
        score=overflow*1000+(depth-preferred_depth)**2*.001
        if best is None or score<best[0]:best=(score,candidate)
    pos=best[1]
    requested=pos.copy()
    # Keep the shared handle inside both original-length arm workspaces.
    # This corrects inferred depth/reach; it never stretches ROI's bones.
    for _ in range(12):
        for side in ['L','R']:
            palm=(q@Vector((1 if side=='L' else -1,0,0))).normalized()
            target=pos+shaft*(-.075 if side=='L' else .018)+palm*.018
            start=rig.pose.bones[bn('UpperArm',side)].head
            reach=sum(rig.data.bones[bn(p,side)].length for p in ['UpperArm','LowerArm'])-.004
            diff=target-start
            if diff.length>reach:pos-=diff.normalized()*(diff.length-reach)
    grip.location=pos;grip.rotation_quaternion=q
    # Both wrist targets are derived from the same rigid prop, not independent
    # free hand paths. Offsets put the shaft inside the closed finger volume.
    for side in ['L','R']:
        palm=(q@Vector((1 if side=='L' else -1,0,0))).normalized()
        across=palm.cross(shaft).normalized()
        target_basis=Matrix((shaft,across,palm)).transposed()
        rotation=target_basis@hand_frames[side].transposed()
        matrix=rotation.to_4x4()@rest[bn('Hand',side)]
        matrix.translation=pos+shaft*(-.075 if side=='L' else .018)+palm*.018
        hand_targets[side].matrix_world=matrix
        # Reference shows relaxed, outward elbows rather than rigid straight arms.
        poles[side].location=torso@Vector((-.18 if side=='R' else .18,.25,.85))
    for n,rotation in finger_pose.items():rig.pose.bones[n].rotation_quaternion=rotation
    bpy.context.view_layer.update()
    errors={side:(rig.pose.bones[bn('Hand',side)].head-hand_targets[side].location).length for side in ['R','L']}
    stats.append({'source_frame_offset':t,'ik_error_m':errors,'reach_correction_m':(pos-requested).length,
       'grip_landmark_error_px':(screen(pos)-hand_pixel).length,
       'club_head_landmark_error_px':(screen(pos+shaft*length)-tip_pixel).length if tip_visible else None})

rig.animation_data_create()
action=bpy.data.actions.new('Hana_NormalShot');action.use_fake_user=True
scene.render.fps=FPS;scene.render.fps_base=1;scene.frame_start=1;scene.frame_end=FRAMES
keyed=[bn(p) for p in ['Hips','Spine','Chest','UpperChest','Neck','Head']]
keyed += [bn(p,s) for s in ['R','L'] for p in ['Shoulder','UpperArm','LowerArm','UpperLeg','LowerLeg','Foot']]
keyed += list(finger_pose)
for frame in range(1,FRAMES+1):
    rig.animation_data.action=None;scene.frame_set(frame)
    pose((frame-1)/2)
    values={n:(rig.pose.bones[n].location.copy(),rig.pose.bones[n].rotation_quaternion.copy()) for n in keyed}
    rig.animation_data.action=action
    if action.slots:rig.animation_data.action_slot=action.slots[0]
    for n,(loc,rot) in values.items():
        b=rig.pose.bones[n];b.location=loc;b.rotation_quaternion=rot
        for path in ['location','rotation_quaternion']:b.keyframe_insert(data_path=path,frame=frame,group=n)
    for o in [grip,*hand_targets.values(),*poles.values()]:
        for path in ['location','rotation_quaternion']:o.keyframe_insert(data_path=path,frame=frame)
    if frame%20==1:print('HANA_KEYED',frame,flush=True)

# Sampled 60 FPS keys use linear interpolation. All samples are generated from
# the manually annotated source timeline, including the brief top hold and hop.
for a in bpy.data.actions:
    for layer in a.layers:
        for strip in layer.strips:
            for slot in a.slots:
                bag=strip.channelbag(slot)
                if bag:
                    for fc in bag.fcurves:
                        for k in fc.keyframe_points:k.interpolation='LINEAR'
for name,offset in MILESTONES:
    scene.timeline_markers.new(name,frame=offset*2+1)
rig['reference_url']='https://www.youtube.com/watch?v=ujUyybG_78c'
rig['reference_start_seconds']=7.6
rig['reference_source_fps']=30
rig['reconstruction']='Manual frame analysis; native two-hand IK; monocular depth estimated.'

# A neutral lit floor/camera for comparing the actual silhouette, not a remake
# of the game course. The imported ROI materials/textures are left unchanged.
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.008));floor=bpy.context.object;floor.name='Preview_Floor'
mat=bpy.data.materials.new('PreviewFloor');mat.diffuse_color=(.13,.22,.25,1);mat.use_nodes=True
mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.13,.22,.25,1)
mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=1
floor.data.materials.append(mat)
world=bpy.data.worlds.new('Hana_Studio');scene.world=world;world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.35,.43,.5,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.8
for name,location,power,size in [('Key',(-3,-4,6),700,5),('Fill',(3,-1,4),400,4)]:
    data=bpy.data.lights.new(name,'AREA');obj=bpy.data.objects.new(name,data);scene.collection.objects.link(obj)
    obj.location=location;obj.rotation_euler=(Vector((0,0,1))-obj.location).to_track_quat('-Z','Y').to_euler();data.energy=power;data.shape='DISK';data.size=size
cam_data=bpy.data.cameras.new('Hana_Reference_Camera');camera=bpy.data.objects.new('Hana_Reference_Camera',cam_data);scene.collection.objects.link(camera);scene.camera=camera
aim=Vector((0,-1.17,1.28));camera.location=aim+Vector((-6,-2,1.8));camera.rotation_euler=(aim-camera.location).to_track_quat('-Z','Y').to_euler()
cam_data.type='ORTHO';cam_data.ortho_scale=4.667;cam_data.lens=50
scene.render.engine='BLENDER_EEVEE';scene.render.resolution_x=480;scene.render.resolution_y=360;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='Standard';scene.view_settings.look='None'
scene.render.film_transparent=False
if hasattr(scene,'eevee'):scene.eevee.taa_render_samples=16
scene.frame_set(1);bpy.context.view_layer.update()
assert {o.name:digest_mesh(o) for o in meshes}==baseline,'Original ROI geometry/UV/shape keys changed'

report={'reference_url':rig['reference_url'],'reference_interval_seconds':[7.6,10.0],
 'source_fps':30,'output_fps':60,'frame_range':[1,FRAMES],'action':'Hana_NormalShot',
 'geometry_uv_shape_key_hashes':baseline,'original_geometry_unchanged':True,
 'original_materials_unchanged':True,'native_arm_ik_constraints':2,
 'max_ik_error_m':max(max(s['ik_error_m'].values()) for s in stats),
 'milestones':[{'name':n,'frame':i*2+1,'source_frame_offset':i,'source_seconds':7.6+i/30} for n,i in MILESTONES],
 'samples':stats,'depth_limit':'Single oblique source camera; occluded depth is inferred, not original motion data.'}
(OUT/'validation.json').write_text(json.dumps(report,indent=2)+'\n')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'ROI_Golf.blend'))
print('HANA_SAVED',report['max_ik_error_m'],flush=True)
if RENDER:
    for name,offset in MILESTONES:
        scene.frame_set(offset*2+1);scene.render.filepath=str(OUT/'previews'/f'{name}.png')
        bpy.ops.render.render(write_still=True)
        print('HANA_RENDERED',name,flush=True)
