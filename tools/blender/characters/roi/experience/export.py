"""Export the evaluated NLA strips of ROI_Experience.blend as a motion-only glTF 2.0 library."""
import bpy
import json
import math
import struct
from pathlib import Path
from mathutils import Matrix

here=Path(__file__).resolve().parent
assert Path(bpy.data.filepath).resolve()==here/'ROI_Experience.blend'
scene=bpy.context.scene
rig=scene.objects['ROI_Armature']
club=scene.objects['Golf_Club_Rig']
tracks=rig.animation_data.nla_tracks['ROI • Review'].strips
bones={b.name:b for o in (rig,club) for b in o.pose.bones}
ctrl='Golf_Club_CTRL'
hips='J_Bip_C_Hips'
names=[b for b in bones if b.startswith('J_Bip_') and b not in ('J_Bip_C_Neck','J_Bip_C_Head') and 'Toe' not in b]
names.extend([ctrl,'Root'])
doc={'asset':{'version':'2.0','generator':'ROI • Blender NLA'},'scene':0,'scenes':[{'nodes':[]}],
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

convert=Matrix.Rotation(-math.pi/2,4,'X')
def transform(n):
    b=bones[n]
    m=b.parent.matrix.inverted()@b.matrix if b.parent else convert@b.matrix
    q=m.to_quaternion()
    return tuple(m.translation),(q.x,q.y,q.z,q.w)
scene.frame_set(1)
for i,n in enumerate(names):
    xyz,q=transform(n)
    node={'name':n,'translation':xyz,'rotation':q}
    children=[names.index(b.name) for b in bones[n].children if b.name in names]
    if children: node['children']=children
    if not bones[n].parent: doc['scenes'][0]['nodes'].append(i)
    else: assert bones[n].parent.name in names
    doc['nodes'].append(node)

for strip in tracks:
    name=strip.action.name
    start,end=round(strip.frame_start),round(strip.frame_end)
    frames=[]
    grip_error=0
    for f in range(start,end+1):
        scene.frame_set(f)
        frames.append([transform(n) for n in names])
        if name in ('ROI_Entrance','ROI_Intro','ROI_TakeClub','ROI_Address','ROI_Ready','ROI_WatchBall'):
            for side in ('LR' if name in ('ROI_Ready','ROI_Address') else 'L'):
                grip_error=max(grip_error,(bones['Grip_'+side].head-bones['J_Bip_'+side+'_Hand'].head).length)
    print(name,start,end,'grip mm',round(grip_error*1000,3))
    assert grip_error<.001
    times=accessor([[(i/scene.render.fps)] for i in range(len(frames))],'SCALAR')
    clip={'name':name,'channels':[],'samplers':[]}
    for j,n in enumerate(names):
        if n=='Root' or n==ctrl and name not in ('ROI_Ready','ROI_Address','ROI_WatchBall','ROI_TakeClub','ROI_Entrance','ROI_Intro'): continue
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
(here.parents[4]/'public/assets/characters/roi_experience.glb').write_bytes(glb)
