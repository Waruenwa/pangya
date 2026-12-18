"""Run with Blender -b --python-exit-code 1 -P build.py. Keeps ROI clips byte-for-byte."""
import json
import struct
import subprocess
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[5]
ASSETS = ROOT / 'public/assets/characters'


def read(name):
    data = (ASSETS / (name + '.glb')).read_bytes()
    end = 20 + struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:end])
    def view(index):
        v = doc['bufferViews'][index]
        assert 'byteStride' not in v
        start = end + 8 + v.get('byteOffset', 0)
        return data[start:start + v['byteLength']]
    def array(index):
        a = doc['accessors'][index]
        dtype = {5121:'u1', 5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']]
        assert not a.get('byteOffset')
        return np.frombuffer(view(a['bufferView']), dtype).reshape(a['count'], -1)
    return doc, view, array


source, chunks, array = read('aster_vale_address_v2')
primitive = source['meshes'][0]['primitives'][0]
attrs = {key: array(i) for key, i in primitive['attributes'].items()}
# Keep the original UVs. Downsample the 4K projected atlas for the browser.
atlas = subprocess.check_output(['node', '-e', """
require('sharp')(require('fs').readFileSync(0)).resize(2048).jpeg({quality:94, chromaSubsampling:'4:4:4'})
.toBuffer().then(b => process.stdout.write(b))
"""], cwd=ROOT, input=chunks(source['images'][1]['bufferView']))


def bind(doc, values):
    skin = doc['skins'][0]
    matrices = values(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
    return {doc['nodes'][n]['name']: (i, m[:3,3]) for i,(n,m) in
            enumerate(zip(skin['joints'], np.linalg.inv(matrices)))}


def fit(target, swing):
    # Work in Aster coordinates (+X forward, +Z right). Map each segment
    # between corresponding anatomical pivots, blending across the old seams.
    src = bind(source, array)
    basis = np.array([[0,0,-1],[0,1,0],[1,0,0]]) if swing else np.eye(3)
    scale = 1 if swing else 1.161 / 1.013
    p, normal = attrs['POSITION'], attrs['NORMAL']
    joints, weights = attrs['JOINTS_0'], attrs['WEIGHTS_0']
    indices = np.zeros(len(src), dtype='u1')
    pos, normals = np.zeros_like(p), np.zeros_like(p)
    names = dict(hips='Hips', spine='Spine', chest='UpperChest', neck='Neck', head='Head',
                 shoulder='Shoulder', upper_arm='UpperArm', forearm='LowerArm', hand='Hand',
                 thigh='UpperLeg', shin='LowerLeg', foot='Foot')
    for name, (index, _) in src.items():
        weight = ((joints == index) * weights).sum(1)
        mask = weight > 0
        if not mask.any():
            continue
        part, _, side = name.partition('.')
        sign = 1 if side == 'R' else -1
        key = 'J_Bip_' + (side or 'C') + '_' + names[part]
        indices[index] = target[key][0]
        x,y,z = p[mask].T
        rot = np.eye(3)
        if part in ('upper_arm','forearm','hand'):
            # Rotate the hanging sleeves into a T pose. Recenter the bent
            # forearms on the actual mesh, tapering the fused gloves at grip.
            rot = np.array([[1,0,0],[0,0,sign],[0,-sign,0]])
            center = np.interp(y,[.7,.89,1.14,1.38,1.49],[.096,.063,.012,-.028,.016])
            lateral = np.interp(y,[.7,.89,1.14,1.38,1.49],[.37,.36,.28,.213,.215])
            reach = np.interp(y,[.68,.89,1.14,1.49,1.64],[.731,.619,.369,.149,.094])
            q = np.stack([x-center, sign*z-lateral, sign*reach],1)
            q[:,0] -= .029
            q[:,1] += 1.414 - .033*np.clip((.86-y)/.13,0,1)
        elif part in ('thigh','shin','foot'):
            height = np.interp(y,[0,.19,.61,1.04,1.17],[0,.125,.58,.969,1.105])
            lateral = np.interp(y,[.19,.61,1.04],[.246,.158,.11])
            forward = np.interp(y,[.19,.61,1.04],[.065,.055,.05])
            q = np.stack([(x-forward)*.83 + np.interp(y,[.19,.61,1.04],[-.036,-.009,0]),
                          height, (z-sign*lateral)*.79 + sign*.085],1)
        else:
            height = np.interp(y,[.94,1.02,1.16,1.35,1.55,1.65,2],
                               [.89,1.013,1.07,1.314,1.461,1.553,1.903])
            q = np.stack([x - np.interp(y,[1.02,1.35,1.55],[.04,.025,.052]),height,z*.94],1)
        w = weight[mask,None]
        pos[mask] += w * (q * scale @ basis.T)
        normals[mask] += w * (normal[mask] @ rot.T @ basis.T)
    # Fair the sleeve transition across duplicated UV seams, keeping face and
    # gloves untouched. Recompute sleeve normals in the new bind orientation.
    _, first, weld = np.unique(p, axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    triangles = weld[array(primitive['indices']).reshape(-1,3)]
    a, b, c = triangles.T
    i, j = triangles.ravel(), triangles[:,[1,2,0]].ravel()
    degree = np.maximum(1, np.bincount(i, minlength=len(first)))[:,None]
    sleeve = (np.abs(p[first,2]) > .135) & (p[first,1] > 1.08) & (p[first,1] < 1.63)
    points = pos[first].copy()
    for _ in range(7):
        average = np.zeros_like(points)
        np.add.at(average, i, points[j])
        points[sleeve] += .46 * (average[sleeve]/degree[sleeve] - points[sleeve])
    pos[sleeve[weld]] = points[weld[sleeve[weld]]]
    face = np.cross(points[b]-points[a], points[c]-points[a])
    smooth = np.zeros_like(points)
    for indices_on_face in (a,b,c):
        np.add.at(smooth, indices_on_face, face)
    valid = sleeve & (np.linalg.norm(smooth,axis=1) > 1e-9)
    normals[valid[weld]] = smooth[weld[valid[weld]]]
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True),1e-8)
    assert np.allclose(weights.sum(1), 1, atol=.001)
    return dict(attrs, POSITION=pos, NORMAL=normals, JOINTS_0=indices[joints])


def build(swing):
    doc, view, values = read('roi_fullswing_v6' if swing else 'roi_golf')
    skin = fit(bind(doc, values), swing)
    blob, views, accessors = bytearray(), [], []
    def add(data):
        blob.extend(bytes(-len(blob)%4))
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data)))
        blob.extend(data)
        return len(views)-1
    def copy(i):
        a = doc['accessors'][i].copy()
        a['bufferView'] = add(view(a['bufferView']))
        accessors.append(a)
        return len(accessors)-1
    for s in doc['skins']:
        s['inverseBindMatrices'] = copy(s['inverseBindMatrices'])
    for clip in doc['animations']:
        samplers = []
        clip['channels'] = [c for c in clip['channels'] if c['target']['path'] != 'weights']
        cache = {}
        for c in clip['channels']:
            old = clip['samplers'][c['sampler']]
            sampler = old.copy()
            for key in ['input','output']:
                if old[key] not in cache:
                    cache[old[key]] = copy(old[key])
                sampler[key] = cache[old[key]]
            c['sampler'] = len(samplers)
            samplers.append(sampler)
        clip['samplers'] = samplers
    doc['meshes'] = doc['meshes'][:2 if swing else 0]
    doc['materials'] = doc['materials'][:3 if swing else 0]
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            prim['indices'] = copy(prim['indices'])
            prim['attributes'] = {k:copy(v) for k,v in prim['attributes'].items()}
    for n in doc['nodes']:
        if 'skin' in n:
            if n['name'] == 'Body':
                n.update(name='Aster', mesh=len(doc['meshes']))
            else:
                del n['skin'], n['mesh']
    def attr(data, original, position=False):
        a = source['accessors'][original].copy()
        a.update(bufferView=add(data.tobytes()), componentType={1:5121,2:5123,4:5126}[data.itemsize])
        if data.dtype == np.uint32:
            a['componentType'] = 5125
        if position:
            a.update(min=data.min(0).tolist(), max=data.max(0).tolist())
        accessors.append(a)
        return len(accessors)-1
    body = dict(attributes={k:attr(v, primitive['attributes'][k], k=='POSITION') for k,v in skin.items()},
                indices=attr(array(primitive['indices']), primitive['indices']), material=len(doc['materials']))
    doc['meshes'].append(dict(name='Aster', primitives=[body]))
    doc['materials'].append(dict(name='Aster_Gold', pbrMetallicRoughness=dict(
        baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.8)))
    doc['images'] = [dict(mimeType='image/jpeg', bufferView=add(atlas))]
    doc['textures'] = [dict(source=0)]
    doc.pop('samplers', None)
    doc.update(accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    blob.extend(bytes(-len(blob)%4))
    meta = json.dumps(doc,separators=(',',':')).encode()
    meta += b' ' * (-len(meta)%4)
    path = ASSETS / ('aster_fullswing.glb' if swing else 'aster_golf.glb')
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(blob)+len(meta),len(meta),b'JSON')
                     +meta+struct.pack('<I4s',len(blob),b'BIN\0')+blob)
    print(path)


build(False)
build(True)

# Editable review scene, separate from the input rig and the browser exports.
if __name__ == '__main__':
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(ASSETS/'aster_fullswing.glb'))
    scene.frame_start, scene.frame_end = 0, 89
    scene.frame_set(0)
    rig = scene.objects['ROI_Armature']
    rig.name = 'Aster_Gold'
    rig.show_in_front = True
    rig.data.display_type = 'STICK'
    for bone in rig.data.bones:
        bone.hide = not bone.name.startswith('J_Bip_')
    for frame, label in [(0,'Address'),(33,'Backswing'),(45,'Impact'),(89,'Finish')]:
        scene.timeline_markers.new(label, frame=frame)
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(__file__).with_name('aster-gold.blend')))
