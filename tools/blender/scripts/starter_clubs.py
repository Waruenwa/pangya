"""Build the four starter clubs. Blender -b -t 6 -P tools/blender/scripts/starter_clubs.py"""
import bpy
from math import sin, cos, pi, copysign, sqrt
from mathutils import Vector
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DEST = ROOT / 'public/assets/clubs'
PROOFS = ROOT / 'artifacts/starter-clubs'
PROOFS.mkdir(parents=True, exist_ok=True)
# glTF millimetres relative to the striking point, Y up and +Z toward the ball.
def blender(v):
    x,y,z = v
    return Vector((x,-z,y))*.001

def empty(name, pos):
    ob = bpy.data.objects.new(name,None)
    scene.collection.objects.link(ob)
    ob.location = blender(pos)
    ob.empty_display_size = .012
    return ob

def paint(name, hexcode, metal, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    p = mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = [ (v/255)**2.2 for v in bytes.fromhex(hexcode) ]+[1]
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = roughness
    return mat

def mesh(name, points, faces, material, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata([blender(Vector(v)+origin) for v in points],[],faces)
    data.materials.append(material)
    for f in data.polygons:
        f.use_smooth = smooth
    data.update()
    ob = bpy.data.objects.new(name,data)
    scene.collection.objects.link(ob)
    ob.parent = pivot
    return ob

def loft(name, rows, material, cap=True, closed=True, reverse=False):
    n = len(rows[0])
    last = (len(rows)-1)*n
    faces = []
    for j in range(0,last,n):
        for i in range(n if closed else n-1):
            a,b = j+i,j+(i+1)%n
            faces.append([a,b,b+n,a+n])
    if cap:
        faces.extend([list(range(n-1,-1,-1)),list(range(last,last+n))])
    if reverse:
        faces = [f[::-1] for f in faces]
    return mesh(name,[p for row in rows for p in row],faces,material)

def tube(name, path, material, count=24):
    rows = []
    for j,(x,y,z,r) in enumerate(path):
        axis = (Vector(path[min(j+1,len(path)-1)][:3])-Vector(path[max(0,j-1)][:3])).normalized()
        u = Vector((0,0,1)).cross(axis).normalized()
        v = axis.cross(u)
        rows.append([Vector((x,y,z))+r*(cos(i*2*pi/count)*u+sin(i*2*pi/count)*v) for i in range(count)])
    loft(name,rows,material)

def power(a,p):
    return copysign(abs(a)**p,a)

def ring(w,h,d,p=.8,slope=0,tilt=0,offset=0):
    row=[]
    for i in range(64):
        t = i*pi/32
        x = power(cos(t),p)
        y = h*power(sin(t),p)
        y += (y+h)*tilt*x+offset
        row.append((x*w,y,d-y*slope))
    return row

def lines(n,half,spacing,slope,widths):
    for i in range(n):
        y = (i-(n-1)/2)*spacing
        a,b = widths(i)
        z = .15-slope*y
        tube('Face groove %02d'%i,[(a,y,z,.18),(a+1,y,z,half),(b-1,y,z,half),(b,y,z,.18)],graphite,8)

def shaft(neck):
    x,y,z = -origin
    top = neck[-1][1]
    def cylinder(label,lo,hi,r,s,material):
        tube(label,[(x,lo,z,r*.97),(x,lo+.5,z,r),(x,hi-.5,z,s),(x,hi,z,s*.97)],material)
    tube('Forged neck',neck,steel)
    cylinder('Ferrule',top-2,top+17,11,8,navy)
    cylinder('Lower collar',top,top+4,11.4,11,gold)
    cylinder('Upper collar',top+14,top+18,8.8,8.8,gold)
    cylinder('Satin shaft',top+16,y-100,7.2,8.3,shaft_metal)
    cylinder('Grip collar',y-119,y-113,13.6,13.6,gold)
    cylinder('Midnight grip',y-114,y+108,13.8,18,rubber)
    cylinder('End cap',y+106,y+116,18.4,18.2,aqua)
    for i in range(-5,6):
        rows=[]
        for j in range(49):
            t = j*pi/24
            row=[]
            for k in (-1,1):
                dy = max(-112,min(105,19*i+28*sin(t+.4)+k*(10 if i==0 else .66)))
                r = 14.15+4.2*(dy+114)/222
                row.append((x+r*cos(t),y+dy,z+r*sin(t)))
            rows.append(row)
        loft('Spiral wrap',rows,aqua if not i else graphite,False,False)

def driver():
    # Rounded pear body lofted from the flat hitting face through to the trailing point.
    sections=[(57,28,0),(60,30,-1),(65,34,-6),(73,39,-18),(77,40,-36),
              (74,38,-53),(65,34,-69),(51,27,-83),(32,19,-93),(15,10,-98),(3,2,-100)]
    def shell(w,h,d):
        return ring(w,h,d,.85,.14,0,(-d)*.045)
    loft('Titanium frame',[shell(*s) for s in sections[:4]],steel,reverse=True)
    loft('Midnight crown',[shell(*s) for s in sections[3:]],navy,False,reverse=True)
    mesh('Trailing cap',shell(*sections[-1]),[list(range(63,-1,-1))],navy,False)
    for side in (1,-1):
        for idx,mat in enumerate([aqua,gold,steel]):
            rows=[]
            for j,(w,h,d) in enumerate(sections[2:-1]):
                u=j/7
                center=[.82+1.62*u,2.96-.15*u, .22+.46*u][idx]
                width=[.19,.059,.17][idx]*(.08+sin(pi*u)**.65)
                if side<0:
                    center=[.55+.62*u,2.48-.6*u,1.58][idx]
                    width=[.27,.21,.29][idx]*(.25+sin(pi*u))
                row=[]
                for k in range(7):
                    a=center+width*(k/3-1)
                    y=side*(h+.75)*power(sin(a),.85)-d*.045
                    row.append(((w+.75)*power(cos(a),.85),y,d-y*.14))
                rows.append(row)
            loft('Swept inlay',rows,mat,False,False,side>0)
    lines(7,.63,6,.14,lambda i:(-48+1.8*(i-3)**2,48-1.8*(i-3)**2))
    shaft([(48,5,-42,16),(57,21,-49,15),(64,38,-54,12),(65.6,60,-55.4,10)])

def blade(wedge):
    w,h,p,tilt,slope = (58,32,.77,.31,.82) if wedge else (70,29,.62,.23,.49)
    def outline(scale,depth):
        return ring(w*scale,h*scale,depth,p,slope,tilt)
    loft('Forged perimeter',[outline(s,d) for s,d in [( .91,0),(.97,-1),(1,-4),(1,-12),(.98,-18),(.94,-21),(.79,-21),(.74,-19),(.71,-15)]],steel,False,reverse=True)
    mesh('Brushed face',outline(.91,0),[list(range(64))],face,False)
    mesh('Inset cavity',outline(.71,-15),[list(range(63,-1,-1))],face if wedge else navy,False)
    for i,mat in enumerate([navy if wedge else aqua,aqua if wedge else gold]):
        rows=[]
        for j in range(31):
            u = j/30
            x = (u-.5)*w*1.18
            y = (u-.55)*31 if wedge else -11+max(0,u-.5)*46
            row=[]
            for k in [0,1]:
                v = y+([-7,4,10] if wedge else [-5,5,7])[i+k]*sin(pi*u)
                row.append((x,v,-15.65-slope*v))
            rows.append(row)
        loft('Cavity chevron',rows,mat,False,False)
    lines(12 if wedge else 11,.58,4.2,slope,lambda i:(-w*.73+max(0,i-6)*w*.205,w*.78))
    shaft([(-w*.78,-11,-5,10),(-w*.84,0,-14,12),(-w*.79,14,-26,12),
           (-w*.65,24,-38,11),
           (-26,49,-52,11),(-22,74,-53.6935,10)])

def putter():
    loft('Mallet face',[ring(w,h,z,.33) for w,h,z in [(67,16,0),(70,19,-2),(71,20,-5),(71,20,-11),(69,18,-15)]],steel,reverse=True)
    lines(9,.48,3,0,lambda i:(-60,60))
    def arc(scale,y):
        return [(scale*70*cos(i*pi/48),y,-9-scale*74*sin(i*pi/48)) for i in range(49)]
    loft('Half moon mallet',[arc(s,y) for s,y in [(.94,-18),(1,-14),(1,10),(.98,15),(.94,18)]],steel,reverse=False)
    loft('Alignment deck',[arc(.87,17),arc(.86,20),arc(.83,21)],navy)
    mesh('Sight line',[(-2.6,21.3,-9),(2.6,21.3,-9),(2.6,21.3,-70),(-2.6,21.3,-70)],[(0,1,2,3)],aqua)
    for s in (-1,1):
        rows=[]
        for j in range(20):
            t=.2+.9*j/19
            rows.append([(s*70.4*cos(t),v,-9-74.5*sin(t)) for v in (-8,7)])
        loft('Mallet accent',rows,aqua,False,False,s>0)
    shaft([(54,10,-16,10),(54,30,-16,10),(55,36,-20,10),(63,43,-49,10),(65.6,50,-55.4,10),(65.6,66,-55.4,10)])

def render():
    scene.render.engine='CYCLES'
    scene.cycles.samples=6
    scene.cycles.use_denoising=True
    scene.render.film_transparent=True
    scene.world=bpy.data.worlds.new('Studio')
    scene.world.color=(.44,.5,.6)
    scene.view_settings.view_transform='Khronos PBR Neutral'
    center=blender(origin+Vector((0,8,-32)))
    for direction,energy in [((.18,-.25,.42),6),((-.25,.12,.18),4),((.12,.27,.12),3)]:
        bpy.ops.object.light_add(type='AREA',location=center+Vector(direction))
        light=bpy.context.object
        light.rotation_euler=(-Vector(direction)).to_track_quat('-Z','Y').to_euler()
        light.data.energy=energy*.63
        light.data.shape='RECTANGLE'
        light.data.size=.32
        light.data.size_y=.09
    bpy.ops.object.camera_add()
    cam=scene.camera=bpy.context.object
    cam.data.type='ORTHO'
    cam.data.ortho_scale=.228
    cam.data.clip_start=.001
    for title,angle in [('face',(.24,-1,.47)),('back',(-.24,1,.05 if cat in ('iron','wedge') else 1.45))]:
        cam.location=center+Vector(angle)
        cam.rotation_euler=(-Vector(angle)).to_track_quat('-Z','Y').to_euler()
        scene.render.resolution_x=scene.render.resolution_y=480
        scene.render.filepath=str(PROOFS/f'{cat}-{title}.png')
        bpy.ops.render.render(write_still=True)
        if title=='back':
            scene.render.resolution_x=scene.render.resolution_y=160
            scene.render.filepath=str(DEST/'icons'/f'{cat}.png')
            bpy.ops.render.render(write_still=True)

for cat in ['wood','iron','wedge','putter']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    origin=Vector((-65.6,-1007,55.4) if cat in ('wood','putter') else (22,-1111,53.6935))
    pivot=empty(cat.title()+'_SWING_PIVOT',(0,0,0))
    empty('Socket_Grip_Center',(0,0,0)).parent=pivot
    empty('Socket_Face_Center',origin).parent=pivot
    steel=paint(cat.title()+'_brushed_steel','d2d7e6',.54,.27)
    shaft_metal=paint('Satin shaft','e3e5f5',.42,.24)
    face=paint('Face plate','bec4d0',.48,.38)
    navy=paint('Midnight','192544',.18,.28)
    rubber=paint('Rubber','222e50',0,.56)
    graphite=paint('Score lines','414966',.35,.32)
    gold=paint('Champagne','ffc453',.48,.24)
    aqua=paint('Lagoon','04e7f7',.13,.22)
    if cat=='wood':
        driver()
        mesh('Face insert',ring(56,27,.08,.85,.14),[list(range(64))],face,False)
    elif cat=='putter':
        putter()
    else:
        blade(cat=='wedge')
    bpy.ops.export_scene.gltf(filepath=str(DEST/'v02'/f'{cat}.glb'),export_animations=False)
    bpy.context.preferences.filepaths.save_version = 0
    out = ROOT/'tools/blender/starter'
    out.mkdir(exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/f'{cat}.blend'),compress=True)
    render()
