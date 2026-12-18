"""Run from project root with /Applications/Blender.app/Contents/MacOS/Blender -b -t 4 -P tools/blender/scripts/bogie.py."""
import bpy
from math import sin, cos, pi, exp
from mathutils import Vector, Euler
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
root = Path(__file__).resolve().parents[3]
cream, white, teal, mint = 'ffebce', 'fffdf4', '098983', '53bf92'
mat = bpy.data.materials.new('Bogie • painted fleece')
mat.use_nodes = True
nodes = mat.node_tree.nodes
attr = nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Paint'
shader = nodes.get('Principled BSDF')
mat.node_tree.links.new(attr.outputs[0], shader.inputs['Base Color'])
shader.inputs['Roughness'].default_value = .78

def rgb(code):
    return Vector([(v / 255)**2.2 for v in bytes.fromhex(code)])

def joint(name, pos, parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = Vector(pos) - parent.matrix_world.translation if parent else pos
    obj.empty_display_size = .06
    bpy.context.view_layer.update()
    return obj

def part(parent):
    global pivot, verts, faces, colors
    pivot, verts, faces, colors = parent, [], [], []

def finish():
    mesh = bpy.data.meshes.new(pivot.name + 'Surface')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    paint = mesh.color_attributes.new(name='Paint', type='BYTE_COLOR', domain='POINT')
    for item, col in zip(paint.data, colors):
        item.color = (*col, 1)
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = pivot

def shape(center, size, color, rotation=(0,0,0), deform=None, n=16, rings=10):
    origin = Vector(center) - pivot.matrix_world.translation
    rot = Euler(rotation).to_matrix()
    for j in range(rings+1):
        a = pi*(j/rings-.5)
        for i in range(n):
            b = 2*pi*i/n
            x,y,z = cos(a)*cos(b), cos(a)*sin(b), sin(a)
            v = deform(x,y,z,b) if deform else (x,y,z)
            k = len(verts)
            verts.append(origin + rot @ Vector([d*s for d,s in zip(v,size)]))
            c = color(x,y,z) if callable(color) else rgb(color)
            colors.append(c*(.88+.12*z))
            if j:
                h = k+1 if i<n-1 else k+1-n
                faces.append((k-n,h-n,h,k))

body = joint('Bounce',(0,0,1))
part(body)
shape((0,0,1.09),(.95,.79,.69),cream,n=32,rings=18)
shape((0,.76,.93),(.36,.36,.36),white,deform=lambda x,y,z,b: (x*(1+.04*cos(7*b)),y*(1+.04*cos(7*b)),z), n=28)
for i in range(3):
    shape((0,0,1.58-.078*i),(.96-.034*i,.85-.009*i,.158),teal,
          deform=lambda x,y,z,b:(x,y,z+.67*y+.25*x),n=40,rings=16)
shape((.39,-.75,1.37),(.15,.16,.14),teal)
shape((.35,-.82,1.21),(.135,.09,.22),teal,(0,.52,0))
shape((.49,-.82,1.24),(.1,.08,.17),teal,(0,-.38,0))
finish()

head = joint('Nod',(0,0,1.56),body)
part(head)
def skin(x,y,z):
    blush = exp(-((abs(x)-.63)/.165)**2-((z+.22)/.21)**2) if y<0 else 0
    return rgb('fff0d8').lerp(rgb('ff9681'),blush*.78)
shape((0,0,2.16),(1.02,.94,.805),skin,
      deform=lambda x,y,z,b:(x*(1-.18*z),y*(1-.15*z),z*(1-.14*z)),n=64,rings=36)
# Rounded four-point star with raised center
shape((0,-.682,2.625),(.272,.107,.245),'ffbd24',(-.84,0,0),
      lambda x,y,z,b:(x*(1-.48*abs(z)**.6),y,z*(1-.57*abs(x)**.6)),32,24)
finish()
eyes = joint('Blink',(0,-.86,2.17),head)
part(eyes)
for s in (-1,1):
    shape((s*.431,-.851,2.17),(.142,.067,.259),
          lambda x,y,z:rgb('0c2731').lerp(rgb('1a8078'),max(0,-z)),(-.12,0,s*.43),n=24,rings=16)
    shape((s*.431+.019,-.914,2.26),(.041,.021,.065),white,(-.16,0,s*.43))
finish()
mouth = joint('Smile',(0,-.954,1.96),head)
part(mouth)
shape((0,-.954,1.96),(.167,.042,.163),'842f32',(.18,0,0),
      lambda x,y,z,b:(x*(1+.16*z),y,z-.45*max(0,z)**3),24,16)
shape((0,-.987,1.888),(.124,.023,.084),'ff8981',(.3,0,0))
finish()
for s,label in [(-1,'L'),(1,'R')]:
    part(joint('Sprout'+label,(s*.15,0,2.76),head))
    shape((s*.51,.21,3.08),(.29,.155,.56),
          lambda x,y,z:rgb('45b568').lerp(rgb('f9f98e'),(.55-.32*y+.35*z)),
          (-.42,s*.92,0),lambda x,y,z,b:(x*(1-.42*z*z),y+.89*z*z-.42*abs(x),z),24,18)
    finish()
    part(joint('Paw'+label,(s*.82,0,1.36),body))
    shape((s*1.065,-.08,1.26),(.342,.223,.226),cream,(0,s*.42,-s*.32))
    finish()
    x = s*.49
    part(joint('Boot'+label,(x,0,.66),body))
    shape((x,0,.465),(.184,.19,.24),cream)
    shape((x,0,.384),(.266,.275,.093),'399d75')
    shape((x,-.105,.224),(.354,.464,.207),mint,(0,0,s*.15),n=32,rings=16)
    shape((x,-.105,.105),(.372,.484,.105),white,(0,0,s*.15),
          lambda x,y,z,b:(x,y,max(-.94,min(.94,z*1.7))),24,14)
    for i in range(3):
        shape((x+s*.028,-.18-i*.077,.433-i*.021),(.135,.028,.026),white,(0,0,s*.15))
    finish()
part(joint('Ribbon',(0,.72,1.69),body))
shape((0,.79,1.69),(.22,.175,.18),teal)
for i in range(2):
    shape((-.51,.99,1.81+i*.065),(.154,.076,.72-i*.08),teal,
          (-.29,-1.44+i*.42,0),lambda x,y,z,b:(x+.55*sin(4*z),y+.34*x*x,z),20,20)
finish()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'tools/blender/Bogie.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(root/'public/assets/characters/bogie.glb'),
    export_vertex_color='ACTIVE',export_animations=False,export_texcoords=False)
