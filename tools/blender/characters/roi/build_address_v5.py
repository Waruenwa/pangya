"""Transfer the approved lab fingers to the existing frame-one address rig."""
import bpy
import json
import math
from pathlib import Path
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
import numpy as np

ROOT=Path(__file__).resolve().parent/'hana'
OUT=ROOT/'address_v5'
OUT.mkdir(exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'Hand_Grip_Test.blend'))
digits=('Thumb','Index','Middle','Ring','Little')
def name(side,part):
    return f'J_Bip_{side}_{part}'

def update():
    bpy.context.view_layer.update()

library={}
for side,label in [('L','Left only'),('R','Right only')]:
    source=bpy.data.objects[label+' | ROI rig']
    skin=bpy.data.objects[label+' | ROI skin']
    tube=next(o for o in bpy.data.collections[label].objects if 'golf-diameter cylinder' in o.name)
    center=tube.matrix_world.translation
    hand=source.matrix_world @ source.pose.bones[name(side,'Hand')].matrix
    finger_names=[name(side,f'{d}{j}') for d in digits for j in (1,2,3)]
    rotations={n:source.pose.bones[n].rotation_quaternion.copy() for n in finger_names}
    assert source.pose.bones[name(side,'Hand')].matrix_basis.is_identity
    skin_eval=skin.evaluated_get(bpy.context.evaluated_depsgraph_get())
    points=[skin_eval.matrix_world@v.co-center for v in skin_eval.data.vertices]
    groups={}
    for part,patterns in [('thumb',('Thumb',)),('index',('Index',)),('pinky',('Little',)),('palm',('Hand',))]:
        ids={g.index for g in skin.vertex_groups if any(p in g.name for p in patterns)}
        groups[part]=[v.index for v in skin.data.vertices if sum(w.weight for w in v.groups if w.group in ids)>.7]
    hand.translation-=center
    library[side]={'wrist':hand.copy(),'rotations':rotations,'points':np.array(points),
        'polys':[tuple(p.vertices) for p in skin_eval.data.polygons], 'groups':groups,
        'forward':(source.matrix_world.to_3x3() @
            (source.data.bones[name(side,'Middle1')].head_local-source.data.bones[name(side,'Hand')].head_local)).normalized()}

bpy.ops.wm.open_mainfile(filepath=str(ROOT/'Address_v4.blend'))
scene=bpy.context.scene
rig=bpy.data.objects['ROI_Original_Armature']
club=bpy.data.objects['Golf_Club_Master']
rubber=bpy.data.objects['Grip_Ribbed_Deep_Blue_Rubber']
body=bpy.data.objects['Body']
assert scene.frame_start==scene.frame_end==scene.frame_current==1

# Pose assets contain only the approved finger rotations. No wrist, arm or
# scene controller tracks are included, so applying them is safe over IK.
rig.animation_data_create()
for side,label in [('L','Left'),('R','Right')]:
    action=bpy.data.actions.new(label+'_Hand_Grip')
    action.use_fake_user=True
    rig.animation_data.action=action
    for n,q in library[side]['rotations'].items():
        bone=rig.pose.bones[n]
        bone.rotation_mode='QUATERNION'
        bone.rotation_quaternion=q
        bone.keyframe_insert(data_path='rotation_quaternion',frame=1,group=n)
    action.asset_mark()
    action.asset_data.description='Approved ROI hand study. Finger rotations only. Apply to ROI at frame 1 with the hand following grip IK.'
    action.asset_data.author='ROI hand grip study'
    for tag in ('Pose','ROI','Golf',label):
        action.asset_data.tags.new(tag)
    rig.animation_data.action=None
for s in 'LR':
    for n,q in library[s]['rotations'].items():
        rig.pose.bones[n].rotation_quaternion=q
update()
def point(side,n):
    return rig.matrix_world@rig.pose.bones[name(side,n)].head

legs={name(s,n):rig.pose.bones[name(s,n)].matrix.copy() for s in 'LR' for n in ('UpperLeg','LowerLeg','Foot','ToeBase')}
# Fit the whole approved fist to the handle via its grip target. This search
# changes ONLY hand placement along/around the shaft, never finger rotations.
# The existing club master, grip target hierarchy and wrist IK stay in place.
face_point=bpy.data.objects['Socket_Face_Center'].matrix_world.translation.copy()
old_direction=(club.matrix_world.to_3x3() @ Vector((0,1,0))).normalized()
club.location += Vector((.042,.002,.054))
new_vector=face_point-club.location
club.rotation_quaternion=old_direction.rotation_difference(new_vector.normalized())@club.rotation_quaternion
club.scale=Vector((1,1,1))*(new_vector.length/1.22)
update()
direction=(club.matrix_world.to_3x3() @ Vector((0,1,0))).normalized()
grip_data=[club.matrix_world.inverted()@rubber.matrix_world@v.co for v in rubber.data.vertices]
center=club.matrix_world@Vector(((min(p.x for p in grip_data)+max(p.x for p in grip_data))/2,0,
                              (min(p.z for p in grip_data)+max(p.z for p in grip_data))/2))
shaft_basis=Vector((0,1,0)).rotation_difference(-direction)
bvh_rubber=BVHTree.FromPolygons([rubber.matrix_world@v.co for v in rubber.data.vertices],
                              [tuple(p.vertices) for p in rubber.data.polygons])
axis=np.array(direction)
origin=np.array(center)
radius=(max(p.z for p in grip_data)-min(p.z for p in grip_data))*club.scale.z/2

def arm(side,wrist,forward):
    shoulder=point(side,'UpperArm')
    old_elbow=point(side,'LowerArm')
    along=wrist-shoulder
    d=along.length
    a=rig.data.bones[name(side,'UpperArm')].length
    b=rig.data.bones[name(side,'LowerArm')].length
    if not abs(a-b)+.002<d<a+b-.002:
        return None
    u=along/d
    pole=old_elbow-shoulder
    old_plane=(pole-u*pole.dot(u)).normalized()
    desired=-forward+u*forward.dot(u)
    v=(old_plane*.36+desired.normalized()*.64).normalized()
    x=(a*a-b*b+d*d)/(2*d)
    elbow=shoulder+u*x+v*math.sqrt(max(0,a*a-x*x))
    elbow_bend=math.degrees((elbow-shoulder).angle(wrist-elbow))
    wrist_bend=math.degrees(forward.angle(wrist-elbow))
    return elbow,elbow_bend,wrist_bend

choices={}
for s,station in [('L',-.047),('R',.046)]:
    data=library[s]
    candidates=[]
    label='Left' if s=='L' else 'Right'
    original=bpy.data.objects[label+'_Wrist_IK'].matrix_world.to_quaternion()
    saved_orientation=original@data['wrist'].to_quaternion().inverted()
    rotations=[]
    for spin in range(-180,180,10):
        phase=Quaternion(direction,math.radians(spin))@shaft_basis
        radial_axis=phase@data['wrist'].translation
        across=(radial_axis-direction*radial_axis.dot(direction)).normalized()
        for pitch in (-60,-40,-20,0,20,40,60):
            rotations.append((spin,Quaternion(across,math.radians(pitch))@phase))
    for spin in range(-35,36,10):
        phase=Quaternion(direction,math.radians(spin))@saved_orientation
        across=phase@data['forward']
        for pitch in (-34,-24,-14,0,14,24,34):
            rotations.append((200+spin,Quaternion(across,math.radians(pitch))@phase))
    for spin,q in rotations:
        for _ in (None,):
            basis=q.to_matrix()
            base_points=data['points']@np.array(basis).T
            f=q@data['forward']
            for axial in (station-.024,station-.014,station-.005,station+.004,station+.013):
                for offset in (-.003,.0,.004,.008,.012):
                    w=q@data['wrist'].translation
                    radial=(w-direction*w.dot(direction)).normalized()
                    t=center+direction*axial+radial*offset
                    wrist=w+t
                    fit=arm(s,wrist,f)
                    if fit is None:
                        continue
                    elbow,bend,wrist_bend=fit
                    p=base_points+np.array(t)
                    d=p-origin
                    length=d@axis
                    rad=np.linalg.norm(d-length[:,None]*axis,axis=1)
                    grip_band=np.abs(length)<.117
                    penetration=np.maximum(0,radius-rad[grip_band])
                    gap=max(0,float(np.min(rad[grip_band]))-radius) if np.any(grip_band) else .04
                    cost=wrist_bend*wrist_bend*1.8+(bend-25)**2*.75 + float(np.sum(penetration**2))*5000000 + abs(offset)*290 + gap*6000
                    if wrist_bend>48:
                        cost+=(wrist_bend-48)**2*1.5
                    bounds=(p.min(axis=0),p.max(axis=0))
                    frame=q.to_matrix().to_4x4()@data['wrist']
                    frame.translation=wrist
                    candidates.append((cost,spin,axial,offset,frame,elbow,p,bend,wrist_bend,bounds))
    if not candidates:
        raise RuntimeError(f'No wrist placement reachable with the approved {s} pose')
    candidates.sort(key=lambda x:x[0])
    # Keep several options per roll angle so pair selection can avoid crossing
    # the hands instead of treating the two wrists as independent.
    selected=[]
    counts={}
    for c in candidates:
        if counts.get(c[1],0)<4:
            selected.append(c)
            counts[c[1]]=counts.get(c[1],0)+1
        if len(selected)>=88:
            break
    choices[s]=selected

def feature_distance(a,b):
    return float(np.sqrt(np.min(np.sum((a[:,None,:]-b[None,:,:])**2,axis=2))))

def feature(candidate,side,key):
    idx=library[side]['groups'][key]
    return candidate[6][idx[::max(1,len(idx)//65)]]

best=None
trees={}
handle_overlap={}
for l in choices['L']:
    for r in choices['R']:
        lidx,ridx=id(l),id(r)
        for c,s,i in [(l,'L',lidx),(r,'R',ridx)]:
            if i not in trees:
                trees[i]=BVHTree.FromPolygons(c[6].tolist(),library[s]['polys'])
                handle_overlap[i]=len(trees[i].overlap(bvh_rubber))
        overlap=len(trees[lidx].overlap(trees[ridx]))
        thumb=feature_distance(feature(l,'L','thumb'),feature(r,'R','palm'))
        pinky=feature_distance(feature(l,'L','index'),feature(r,'R','pinky'))
        # Favor close overlap landmarks, then relaxed wrists and no skin crossings.
        value=l[0]+r[0]+overlap*75+35*(handle_overlap[lidx]+handle_overlap[ridx])+max(0,thumb-.005)*3900+max(0,pinky-.004)*3900
        if best is None or value<best[0]:
            best=(value,l,r,overlap,thumb,pinky)
_,left,right,proxy_overlap,thumb_gap,pinky_gap=best

for side,label,c in [('L','Left',left),('R','Right',right)]:
    target=bpy.data.objects[label+'_Grip_Target']
    wrist=bpy.data.objects[label+'_Wrist_IK']
    pole=bpy.data.objects[label+'_Elbow_Pole']
    anchor=target.matrix_world.copy()
    anchor.translation=center+direction*c[2]
    target.matrix_world=anchor
    update()
    wrist.matrix_world=c[4]
    pole.location=c[5]
    update()
    # Recalibrate the pole plane to the new target while retaining the same IK.
    constraint=next(x for x in rig.pose.bones[name(side,'LowerArm')].constraints if x.type=='IK')
    initial=constraint.pole_angle
    winner=None
    for degrees in range(-180,180,10):
        constraint.pole_angle=math.radians(degrees)
        update()
        difference=(point(side,'LowerArm')-c[5]).length
        if winner is None or difference<winner[0]:
            winner=(difference,constraint.pole_angle)
    constraint.pole_angle=winner[1]
    update()
    assert (point(side,'Hand')-wrist.matrix_world.translation).length<.002

# Preserve the pose when the prop is translated and rotated. Compare the
# actual armature joint matrices in the master's coordinate frame.
def sampled():
    inverse=club.matrix_world.inverted()
    return {n:inverse@rig.matrix_world@rig.pose.bones[n].matrix
        for s in 'LR' for n in library[s]['rotations']}
def matrix_error(a,b):
    return max(abs(a[i][j]-b[i][j]) for i in range(4) for j in range(4))
def exact_fingers():
    return max(abs(1-abs(rig.pose.bones[n].rotation_quaternion.dot(q)))
               for s in 'LR' for n,q in library[s]['rotations'].items())
baseline=sampled()
old_p,old_q=club.location.copy(),club.rotation_quaternion.copy()
checks=[]
for shift,degrees in [((.004,-.006,.008),2),((-.004,.004,-.004),-2)]:
    club.location=old_p+Vector(shift)
    club.rotation_quaternion=Quaternion((0,0,1),math.radians(degrees))@old_q
    update()
    current=sampled()
    checks.append({'translation_m':shift,'rotation_deg':degrees,
        'max_club_local_finger_matrix_error':max(matrix_error(m,current[n]) for n,m in baseline.items()),
        'max_finger_quaternion_error':exact_fingers()})
club.location,club.rotation_quaternion=old_p,old_q
update()
assert max(c['max_club_local_finger_matrix_error'] for c in checks)<.002
assert exact_fingers()<1e-6
assert max(matrix_error(m,rig.pose.bones[n].matrix) for n,m in legs.items())<1e-6

def evaluated_hands():
    v=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    vertices=[v.matrix_world@p.co for p in v.data.vertices]
    trees=[]
    for side in 'LR':
        selected={g.index for g in body.vertex_groups if g.name.startswith(f'J_Bip_{side}_')
            and any(k in g.name for k in ('Hand',*digits))}
        ids={x.index for x in body.data.vertices if sum(w.weight for w in x.groups if w.group in selected)>.75}
        polys=[tuple(p.vertices) for p in body.data.polygons if all(i in ids for i in p.vertices)
            and 'SKIN' in body.data.materials[p.material_index].name.upper()]
        trees.append(BVHTree.FromPolygons(vertices,polys))
    return {'left_handle_triangle_pairs':len(trees[0].overlap(bvh_rubber)),
            'right_handle_triangle_pairs':len(trees[1].overlap(bvh_rubber)),
            'hand_hand_triangle_pairs':len(trees[0].overlap(trees[1]))}

for marker in scene.timeline_markers:
    marker.name='Address v5'
guide=bpy.data.objects['Address_45deg']
scene.camera=guide
scene.render.filepath='//address_v5/full_body.png'
collection=bpy.data.collections.new('Address V5 review cameras')
scene.collection.children.link(collection)
focus=(bpy.data.objects['Left_Grip_Target'].matrix_world.translation+
       bpy.data.objects['Right_Grip_Target'].matrix_world.translation)/2
cameras={}
for label,d in [('Grip_front',(-.8,-2,-.15)),('Grip_trail',(1.8,-1,-.22)),
                ('Grip_lead',(-1.9,-.4,.13))]:
    data=bpy.data.cameras.new(label)
    camera=bpy.data.objects.new(label,data)
    collection.objects.link(camera)
    camera.location=focus+Vector(d).normalized()*2
    camera.rotation_euler=(focus-camera.location).to_track_quat('-Z','Y').to_euler()
    data.type='ORTHO'
    data.ortho_scale=.36
    cameras[label]=camera
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'Address_v5.blend'))
report={'frame':1,'pose_assets':['Left_Hand_Grip','Right_Hand_Grip'],
    'approved_local_finger_rotation_error':exact_fingers(),'master_motion_checks':checks,
    'hand_placement_report':{'left_elbow_wrist_estimates_deg':left[7:9],
         'right_elbow_wrist_estimates_deg':right[7:9],'left_thumb_to_trail_palm_proxy_gap_m':thumb_gap,
         'trail_little_to_lead_index_proxy_gap_m':pinky_gap,'hand_proxy_triangle_pairs':proxy_overlap},
    'evaluated_surface':evaluated_hands()}
(OUT/'validation.json').write_text(json.dumps(report,indent=2)+'\n')
print('ADDRESS_V5',json.dumps(report),flush=True)
bpy.ops.render.render(write_still=True)
scene.render.resolution_x,scene.render.resolution_y=1920,1440
for label,camera in cameras.items():
    scene.camera=camera
    scene.render.filepath=str(OUT/(label+'.png'))
    bpy.ops.render.render(write_still=True)
