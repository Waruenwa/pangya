"""Hands-only grip lab using ROI's original finger skeleton and skin weights."""
from pathlib import Path
from hashlib import sha256
import json
import math
import numpy as np

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent / 'hana'
OUT = ROOT / 'hand_grip_test'
OUT.mkdir(exist_ok=True)
SOURCE = ROOT / 'Address_v4.blend'
source_hash = sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
source_scene = bpy.context.scene
source_rig = bpy.data.objects['ROI_Original_Armature']
source_body = bpy.data.objects['Body']
grip = bpy.data.objects['Grip_Ribbed_Deep_Blue_Rubber']
master = bpy.data.objects['Golf_Club_Master']
club_local = master.matrix_world.inverted() @ grip.matrix_world
profile = [club_local @ v.co for v in grip.data.vertices]
radius = (max(v.z for v in profile)-min(v.z for v in profile))*master.scale.z/2
digits = ['Thumb','Index','Middle','Ring','Little']

def bn(side, part):
    return f'J_Bip_{side}_{part}'

def shell_material(name, rgba, roughness):
    m = bpy.data.materials.new(name)
    m.diffuse_color = rgba
    m.use_nodes = True
    node = m.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value = rgba
    node.inputs['Roughness'].default_value = roughness
    return m

skin = {'L':shell_material('Lead hand • studio clay',(.59,.37,.28,1),.58),
        'R':shell_material('Trail hand • studio clay',(.83,.59,.39,1),.58)}
handle_mat = shell_material('Cylinder • matte teal',(.03,.24,.25,1),.44)
seam_mat = shell_material('Cylinder • end markers',(.24,.50,.51,1),.46)
scene = bpy.data.scenes.new('ROI Hand Grip Lab')
bpy.context.window.scene = scene

def coll(name):
    c=bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

def to_coll(o,c):
    for owner in list(o.users_collection):
        owner.objects.unlink(o)
    c.objects.link(o)

def dup_hand(side,label,c):
    rig = source_rig.copy()
    rig.data = source_rig.data.copy()
    c.objects.link(rig)
    rig.name = label+' | ROI rig'
    rig.animation_data_clear()
    rig.matrix_world = Matrix.Identity(4)
    rig.show_in_front = True
    for pb in rig.pose.bones:
        for con in list(pb.constraints):
            pb.constraints.remove(con)
        pb.matrix_basis = Matrix.Identity(4)
        pb.rotation_mode = 'QUATERNION'
    for b in rig.data.bones:
        b.hide = not (b.name.startswith(f'J_Bip_{side}_') and
                      (b.name.endswith('_Hand') or any(d in b.name for d in digits)))
    mesh = source_body.copy()
    mesh.data = source_body.data.copy()
    c.objects.link(mesh)
    mesh.name = label+' | ROI skin'
    mesh.parent = None
    mesh.matrix_world = Matrix.Identity(4)
    for modifier in mesh.modifiers:
        if modifier.type=='ARMATURE':
            modifier.object=rig
    bm=bmesh.new()
    bm.from_mesh(mesh.data)
    deform=bm.verts.layers.deform.active
    group_ids={g.index for g in mesh.vertex_groups if g.name.startswith(f'J_Bip_{side}_') and
            (g.name.endswith('_Hand') or any(d in g.name for d in digits) or g.name.endswith('_LowerArm'))}
    def owned(v):
        return sum(w for i,w in v[deform].items() if i in group_ids)>.78
    # Cut on the lower forearm. The original skinning and vertices inside the
    # visible patch are copied exactly; the source asset remains untouched.
    materials={i for i,m in enumerate(mesh.data.materials) if 'SKIN' in m.name.upper()}
    keep_verts=set()
    for f in bm.faces:
        if f.material_index in materials and all(owned(v) and abs(v.co.x)>.54 for v in f.verts):
            keep_verts.update(f.verts)
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if v not in keep_verts],context='VERTS')
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index not in materials],context='FACES_ONLY')
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.materials.clear()
    mesh.data.materials.append(skin[side])
    for f in mesh.data.polygons:
        f.material_index=0
    return rig, mesh

def geometry(rig, side):
    wrist = rig.data.bones[bn(side,'Hand')].head_local.copy()
    finger = (rig.data.bones[bn(side,'Middle1')].head_local-wrist).normalized()
    # Both ROI hands are palm-down in the imported T pose. Form a curl axis
    # using the actual anatomical joint vector, not the heuristic display tail.
    palmar = (Vector((0,0,-1))-finger*finger.dot(Vector((0,0,-1)))).normalized()
    return wrist, finger, palmar

def inspect(rig, side, mesh):
    records={}
    _,forward,palmar = geometry(rig,side)
    for digit in digits:
        names=[bn(side,digit+str(i)) for i in (1,2,3)]
        for i,n in enumerate(names):
            b=rig.data.bones[n]
            if i<2:
                direction=(rig.data.bones[names[i+1]].head_local-b.head_local).normalized()
            else:
                direction=(b.head_local-rig.data.bones[names[i-1]].head_local).normalized()
            flex=direction.cross(palmar).normalized()
            local=b.matrix_local.to_quaternion().inverted()@flex
            frame=b.matrix_local.to_quaternion()
            hinge_projection = (Quaternion(flex,math.radians(20))@direction-direction).dot(palmar)
            # Probe the skin by rotating just this joint, then reset it.
            bone=rig.pose.bones[n]
            group=mesh.vertex_groups.get(n)
            verts=[v.index for v in mesh.data.vertices if group and
                    any(w.group==group.index and w.weight>.35 for w in v.groups)]
            bone.rotation_quaternion=Quaternion()
            bpy.context.view_layer.update()
            before=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            samples={j:before.data.vertices[j].co.copy() for j in verts}
            bone.rotation_quaternion=Quaternion(local,math.radians(20))
            bpy.context.view_layer.update()
            after=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            displacement=[(after.data.vertices[j].co-p).length for j,p in samples.items()]
            bone.rotation_quaternion=Quaternion()
            records[n]={'parent':b.parent.name,'rest_head_m':tuple(b.head_local),
                'rest_rotation_xyzw':(frame.x,frame.y,frame.z,frame.w),
                'local_x_world':tuple(frame@Vector((1,0,0))),
                'local_y_world':tuple(frame@Vector((0,1,0))),
                'local_z_world':tuple(frame@Vector((0,0,1))),
                'anatomical_axis_vs_display_tail_deg':math.degrees(direction.angle(b.tail_local-b.head_local)),
                'local_flex_axis':tuple(local),'20deg_probe_bends_palmar':hinge_projection>0,
                'skin_vertices_weight_above_035':len(verts),
                'max_skin_deformation_mm':1000*max(displacement,default=0)}
    return records

def euler_axis(v,axis):
    return (v-axis*v.dot(axis)).normalized()

def make_pose(rig,side):
    wrist,forward,palmar=geometry(rig,side)
    axis=euler_axis(Vector((.16 if side=='L' else -.16,1,0)),palmar)
    center=wrist+forward*.082+palmar*.032
    # Keep the wrist neutral. The test object is fitted to the relaxed palm
    # and all subsequent edits happen on the finger bones only.
    assert rig.pose.bones[bn(side,'Hand')].matrix_basis.is_identity
    angles={}
    for digit in digits:
        chain=[rig.pose.bones[bn(side,digit+str(i))] for i in (1,2,3)]
        bind=[b.bone.matrix_local.copy() for b in chain]
        rel=[chain[0].bone.parent.matrix_local.inverted()@bind[0],
             bind[0].inverted()@bind[1],bind[1].inverted()@bind[2]]
        anatomical=[(chain[1].bone.head_local-chain[0].bone.head_local).normalized(),
                    (chain[2].bone.head_local-chain[1].bone.head_local).normalized()]
        anatomical.append(anatomical[-1])
        axes=[m.to_quaternion().inverted()@d.cross(palmar).normalized() for m,d in zip(bind,anatomical)]
        spread=bind[0].to_quaternion().inverted()@palmar
        oppose=bind[0].to_quaternion().inverted()@forward
        tip=bind[-1].to_quaternion().inverted()@anatomical[-1]*chain[-1].bone.length*.80
        if digit=='Thumb':
            # Oppose the thumb across the heel side, with its pad along the
            # near flank of the cylinder. Its CMC axis differs from the fingers.
            thumb_side=(chain[0].bone.head_local-wrist).dot(axis)
            direction=1 if thumb_side>0 else -1
            desired=[center+axis*(thumb_side+direction*.004)-forward*.024,
                     center+axis*(thumb_side+direction*.009)-forward*.020-palmar*.015,
                     center+axis*(thumb_side-direction*.009)-palmar*.025]
            preferred=[22,35,26,0,15]
            bounds=[(-40,77),(-20,80),(-15,68),(-65,65),(-75,75)]
        else:
            start=chain[0].bone.head_local
            axial=(start-center).dot(axis)
            reach=radius+(.010 if digit in ('Middle','Ring') else .008)
            # Visual arc: gently sloped proximal segment, compact rounded
            # middle joint, then fingertips fold back toward the palm.
            desired=[center+axis*axial+forward*reach*.93-palmar*reach*.36,
                     center+axis*(axial+.001)+forward*reach*.68+palmar*reach*.73,
                     center+axis*(axial+.001)-forward*reach*.24+palmar*reach*.97]
            preferred=[40,61,53,0,0]
            bounds=[(0,85),(15,115),(15,95),(-21,21),(-18,18)]

        def evaluate(values,apply=False):
            m=chain[0].parent.matrix.copy()
            p=[]
            for i,b in enumerate(chain):
                q=Quaternion(axes[i],math.radians(values[i]))
                if i==0:
                    q=Quaternion(oppose,math.radians(values[4]))@Quaternion(spread,math.radians(values[3]))@q
                if apply:
                    b.rotation_quaternion=q
                m=m@rel[i]@q.to_matrix().to_4x4()
                p.append(m.translation.copy())
            p.append(m@tip)
            cost=sum((a-b).length_squared for a,b in zip(p[1:],desired))
            for a,b in zip(p,p[1:]):
                for k in (.3,.6,.9):
                    d=a.lerp(b,k)-center
                    distance=(d-axis*d.dot(axis)).length
                    cost+=30*max(radius+.006-distance,0)**2
            return cost+sum((a-b)**2 for a,b in zip(values,preferred))*3e-7
        best=(float('inf'),preferred)
        for start in (preferred, [60,75,51,14,-8],[22,60,70,-14,22]):
            values=[max(lo,min(hi,v)) for v,(lo,hi) in zip(start,bounds)]
            for step in (20,9,4,2):
                for _ in range(3):
                    for i,(lo,hi) in enumerate(bounds):
                        candidates=[]
                        for delta in (-step,0,step):
                            x=values.copy()
                            x[i]=max(lo,min(hi,x[i]+delta))
                            candidates.append((evaluate(x),x))
                        values=min(candidates)[1]
            best=min(best,(evaluate(values),values))
        evaluate(best[1],True)
        angles[digit]=best[1]
        bpy.context.view_layer.update()
    return center,axis,angles

def oppose_thumb(rig,side,center,axis):
    """Place the thumb pad beside the index finger, using the thumb's own chain."""
    _,forward,palmar=geometry(rig,side)
    bones=[rig.pose.bones[bn(side,'Thumb'+str(j))] for j in (1,2,3)]
    for b in bones:
        b.rotation_quaternion=Quaternion()
    bpy.context.view_layer.update()
    rest=[b.bone.head_local.copy() for b in bones]
    start=bones[0].head.copy()
    lengths=[(rest[1]-rest[0]).length,(rest[2]-rest[1]).length,bones[2].bone.length*.8]
    sign=1 if (start-center).dot(axis)>0 else -1
    # Target the inner flank of the grip near the index pad. Aim the distal
    # link across the shaft edge while keeping the CMC pivot at its bind joint.
    contact_directions=[(-forward*math.cos(t)+palmar*math.sin(t)).normalized()
                        for t in (0.0,.34,.60,.85)]
    best=None
    for direction in contact_directions:
        for station in (.012,.022,.032):
            tip=center+direction*(radius+.008)+axis*sign*station
            distal=(forward*.75-axis*sign*.55+palmar*.12).normalized()
            ip=tip-distal*lengths[2]
            delta=ip-start
            a,b=lengths[:2]
            if not abs(a-b)<delta.length<a+b:
                continue
            u=delta.normalized()
            along=(a*a-b*b+delta.length_squared)/(2*delta.length)
            for pole in (-palmar-axis*sign*.5,-forward+axis*sign*.5,axis*sign):
                bend=euler_axis(pole,u)
                mcp=start+u*along+bend*math.sqrt(max(0,a*a-along*along))
                bend_a=(mcp-start).angle(ip-mcp)
                bend_b=(ip-mcp).angle(tip-ip)
                cost=(bend_a-.62)**2+(bend_b-.45)**2
                for p,q in zip((start,mcp,ip),(mcp,ip,tip)):
                    for k in (.25,.5,.75):
                        d=p.lerp(q,k)-center
                        cost+=10000*max(0,radius+.005-(d-axis*d.dot(axis)).length)**2
                if best is None or cost<best[0]:
                    best=(cost,[start,mcp,ip,tip])
    if best is None:
        raise RuntimeError('Thumb could not reach rubber flank')
    for i,b in enumerate(bones):
        old=rest[min(i+1,2)]-rest[min(i,1)]
        aim=(best[1][i+1]-best[1][i]).normalized()
        m=old.rotation_difference(aim).to_matrix().to_4x4()@b.bone.matrix_local
        m.translation=b.head
        b.matrix=m
        bpy.context.view_layer.update()

def refine_skin(rig, mesh, side, center, axis):
    """Fit the cylinder to the posed skin while keeping the wrist neutral."""
    _,forward,palmar=geometry(rig,side)
    deps=bpy.context.evaluated_depsgraph_get()
    axis_array=np.asarray(axis)
    indices={}
    for digit in digits:
        ids={mesh.vertex_groups[bn(side,digit+str(j))].index for j in (1,2,3)}
        indices[digit]=np.array([v.index for v in mesh.data.vertices
            if sum(g.weight for g in v.groups if g.group in ids)>.70], dtype=int)
    def get_points():
        bpy.context.view_layer.update()
        data=mesh.evaluated_get(deps).data
        v=np.empty(len(data.vertices)*3,dtype=np.float32)
        data.vertices.foreach_get('co',v)
        return v.reshape(-1,3)
    def quality(points,c):
        d=points-np.asarray(c)
        along=d@axis_array
        radial=np.linalg.norm(d-along[:,None]*axis_array,axis=1)
        penetration=np.maximum(0,radius+.0018-radial)
        minimums=[float(np.min(radial[x])) for x in indices.values()]
        clearance=np.maximum(0,np.asarray(minimums)-radius-.001)
        return float(np.sum(penetration**2)*30 + np.sum(clearance**2)*5)
    nominal=center.copy()
    points=get_points()
    for step in (.005,.0025,.001):
        candidates=[(quality(points,q)+(q-nominal).length_squared*.5,q) for q in
            (center+forward*(i*step)+palmar*(j*step) for i in range(-3,4) for j in range(-3,4))
            if (q-nominal).length<.027]
        center=min(candidates,key=lambda c:c[0])[1]
        for digit in digits:
            for joint in (1,2,3):
                b=rig.pose.bones[bn(side,digit+str(joint))]
                if joint==3:
                    d=b.bone.head_local-rig.data.bones[bn(side,digit+'2')].head_local
                else:
                    d=rig.data.bones[bn(side,digit+str(joint+1))].head_local-b.bone.head_local
                local=b.bone.matrix_local.to_quaternion().inverted()@d.normalized().cross(palmar).normalized()
                base=b.rotation_quaternion.copy()
                best=(quality(get_points(),center),base)
                for degrees in (-9,-4,4,9):
                    q=Quaternion(local,math.radians(degrees))@base
                    b.rotation_quaternion=q
                    candidate=quality(get_points(),center)+degrees*degrees*1e-8
                    if candidate<best[0]:
                        best=(candidate,q)
                b.rotation_quaternion=best[1]
        points=get_points()
    return center

def move(rig,mesh,transform):
    rig.matrix_world=transform
    mesh.matrix_world=transform
    bpy.context.view_layer.update()

def cylinder(center,axis,c,label):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=radius,depth=.270,location=center)
    o=bpy.context.object
    o.name=label+' | golf-diameter cylinder'
    o.rotation_euler=Vector((0,0,1)).rotation_difference(axis).to_euler()
    to_coll(o,c)
    o.data.materials.append(handle_mat)
    o.data.materials.append(seam_mat)
    for poly in o.data.polygons:
        poly.use_smooth=len(poly.vertices)==4
        poly.material_index=0 if poly.use_smooth else 1
    bevel=o.modifiers.new('Soft rubber edge','BEVEL')
    bevel.width=.0014
    bevel.segments=3
    return o

report={'source':str(SOURCE),'source_sha256':source_hash,'cylinder_diameter_mm':2000*radius,
        'finger_diagnostics':{},'single_poses':{}}
groups={}
for side,label,x in [('L','Left only',-.53),('R','Right only',0)]:
    c=coll(label)
    r,m=dup_hand(side,label,c)
    report['finger_diagnostics'].update(inspect(r,side,m))
    center,axis,angles=make_pose(r,side)
    oppose_thumb(r,side,center,axis)
    center=refine_skin(r,m,side,center,axis)
    display=Vector((x,0,.23))
    q=axis.rotation_difference(Vector((0,1,0))).to_matrix().to_4x4()
    q.translation=display-q@center
    move(r,m,q)
    prop=cylinder(display,Vector((0,1,0)),c,label)
    report['single_poses'][side]={'wrist_basis_identity':r.pose.bones[bn(side,'Hand')].matrix_basis.is_identity,
        'wrist_used_to_correct_curl':False,'curl_spread_opposition_degrees':angles}
    groups[label]=(display,[(r,m)],prop,c)

# Compose the two independent grasps on opposing sides of one cylinder.
# Use an overlapping variant so the trail little finger can rest on the
# lead index edge without asking two meshes to occupy the same space.
label='Two hands'
pair=coll(label)
target=Vector((.55,0,.23))
props=[]
for side,station in [('L',-.035),('R',.038)]:
    r,m=dup_hand(side,label+' '+side,pair)
    center,axis,angles=make_pose(r,side)
    oppose_thumb(r,side,center,axis)
    center=refine_skin(r,m,side,center,axis)
    q=axis.rotation_difference(Vector((0,1,0))).to_matrix().to_4x4()
    if side=='R':
        q=Matrix.Rotation(math.radians(128),4,'Y')@q
    q.translation=target+Vector((0,station,0))-q@center
    move(r,m,q)
    props.append((r,m))
prop=cylinder(target,Vector((0,1,0)),pair,label)
groups[label]=(target,props,prop,pair)

def surface(o):
    evaluated=o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    world=[evaluated.matrix_world@v.co for v in evaluated.data.vertices]
    return BVHTree.FromPolygons(world,[tuple(p.vertices) for p in evaluated.data.polygons]),world

for label,(_,hands,prop,_) in groups.items():
    bpy.context.view_layer.update()
    h,v=surface(prop)
    surfaces=[surface(m) for r,m in hands]
    report[label]={'hand_handle_triangle_pairs':[len(t.overlap(h)) for t,p in surfaces],
        'nearest_handle_mm':[1000*min(h.find_nearest(q)[3] for q in p) for t,p in surfaces],
        'hand_hand_triangle_pairs':len(surfaces[0][0].overlap(surfaces[1][0])) if len(surfaces)>1 else None}

studio=coll('Studio')
scene.world=bpy.data.worlds.new('Slate studio world')
scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.12,.15,.2,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.32
floor_mat=shell_material('Slate sweep',(.055,.074,.095,1),.8)
bpy.ops.mesh.primitive_plane_add(size=200)
floor=bpy.context.object
floor.name='Studio sweep'
to_coll(floor,studio)
floor.data.materials.append(floor_mat)
for n,power,size,pos in [('Softbox key',75,.85,(-.4,-.55,1.0)),('Fill',27,.75,(.6,.45,.55)),
                         ('Rim',55,.65,(.4,-.1,.95))]:
    data=bpy.data.lights.new(n,'AREA')
    data.energy=power
    data.shape='DISK'
    data.size=size
    o=bpy.data.objects.new(n,data)
    studio.objects.link(o)
    o.location=pos
    o.rotation_euler=(Vector((0,0,.2))-o.location).to_track_quat('-Z','Y').to_euler()

def camera(name,center,direction,scale):
    data=bpy.data.cameras.new(name)
    o=bpy.data.objects.new(name,data)
    studio.objects.link(o)
    o.location=center+Vector(direction).normalized()*2
    o.rotation_euler=(center-o.location).to_track_quat('-Z','Y').to_euler()
    data.type='ORTHO'
    data.ortho_scale=scale
    return o

overview=camera('Overview',Vector((.02,0,.20)),(0,-.4,1),1.38)
cameras={}
for label,(center,hands,prop,c) in groups.items():
    for side,d in [('knuckles',(.8 if label=='Right only' else -.8,-.8,1.8)),
                   ('pads',(.95,-.5,.27) if label!='Right only' else (-.95,-.5,.27))]:
        cameras[(label,side)]=camera(label+' '+side,center+Vector((0,0,.003)),d,.33)
# Only the lab scenes and independent copies are saved in the output project.
for other in list(bpy.data.scenes):
    if other!=scene:
        bpy.data.scenes.remove(other)
scene.frame_start=scene.frame_end=1
scene.render.engine='BLENDER_EEVEE'
scene.eevee.taa_render_samples=48
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.render.resolution_x,scene.render.resolution_y=1920,960
scene.camera=overview
scene.render.filepath='//hand_grip_test/overview.png'
bpy.context.preferences.filepaths.save_version=0
assert sha256(SOURCE.read_bytes()).hexdigest()==source_hash
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'Hand_Grip_Test.blend'))
(OUT/'rig_diagnosis.json').write_text(json.dumps(report,indent=2)+'\n')
print('LAB',json.dumps({k:report[k] for k in groups}),flush=True)
bpy.ops.render.render(write_still=True)
scene.render.resolution_x,scene.render.resolution_y=1440,1080
for (label,side),cam in cameras.items():
    for bench,(_,_,_,collection) in groups.items():
        collection.hide_render=bench!=label
    scene.camera=cam
    scene.render.filepath=str(OUT/(label.lower().replace(' ','_')+'_'+side+'.png'))
    bpy.ops.render.render(write_still=True)
