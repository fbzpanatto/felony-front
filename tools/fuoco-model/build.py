"""Build the editable Fuoco in Blender and bake its meshes for the synchronous rig.

Run: blender --background --factory-startup --python tools/fuoco-model/build.py
Coordinates in this script follow the game: X across, Y up, +Z forward.
"""
import bpy
import bmesh
import json
import math
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/fuoco-model/out'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)

COLORS = {
    'paint': 0xDE2924, 'rubber': 0x15171B, 'dark': 0x090D12,
    'glass': 0x202C38, 'silver': 0xB8BEC7, 'steel': 0x666E78,
    'red': 0xCA171C, 'amber': 0xF89216, 'white': 0xE5EDF2,
    'grille': 0x303740, 'mirror': 0x718391,
}
MATERIALS = {}
for name, color in COLORS.items():
    mat = bpy.data.materials.new(name)
    rgb = [((color >> shift) & 255) / 255 for shift in [16, 8, 0]]
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = .48 if name == 'paint' else .64
    shader.inputs['Metallic'].default_value = .18 if name in ['paint', 'silver'] else 0
    MATERIALS[name] = mat


def coord(p):
    return (p[0], p[2], p[1])


def mesh(name, verts, faces, role='body', material='paint', outward=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata([coord(v) for v in verts], [], [list(reversed(f)) for f in faces])
    data.materials.append(MATERIALS[material])
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj['role'] = role
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if outward is not None:
        direction = Vector(coord(outward))
        for face in bm.faces:
            if face.normal.dot(direction) < 0:
                face.normal_flip()
    bm.to_mesh(data)
    bm.free()
    return obj


def box(name, center, size, material='paint', role='body', bevel=.008):
    bpy.ops.mesh.primitive_cube_add(size=1, location=coord(center))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = coord(size)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(MATERIALS[material])
    obj['role'] = role
    if bevel:
        mod = obj.modifiers.new('Designed edge chamfer', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def grid(name, us, vs, point, role='body', material='paint', outward=(0, 1, 0), skip=None):
    verts = [point(u, v) for u in us for v in vs]
    count = len(vs)
    faces = []
    for i in range(len(us)-1):
        for j in range(count-1):
            if skip and skip(us[i], us[i+1], vs[j], vs[j+1]):
                continue
            a = i * count + j
            faces.append([a, a+count, a+count+1, a+1])
    return mesh(name, verts, faces, role, material, outward)


def lerp(a, b, t):
    return tuple(x+(y-x)*t for x, y in zip(a, b))


def panel(name, corners, role='body', material='paint', outward=(0, 1, 0), steps=1):
    return grid(name, [i/steps for i in range(steps+1)], [i/steps for i in range(steps+1)],
                lambda u, v: lerp(lerp(corners[0], corners[1], u), lerp(corners[3], corners[2], u), v),
                role, material, outward)


def framed(name, corners, border=.09, depth=.008, material='glass', role='glass', outward=(0, 1, 0)):
    center = tuple(sum(v[k] for v in corners)/len(corners) for k in range(3))
    inset = [tuple(c[k]+(p[k]-c[k])*(1-border) for k in range(3)) for p in corners for c in [center]]
    recessed = [tuple(p[k]-outward[k]*depth for k in range(3)) for p in inset]
    n = len(corners)
    faces = [[i, (i+1)%n, (i+1)%n+n, i+n] for i in range(n)]
    mesh(name+' frame', corners+inset, faces, 'body', 'paint', outward)
    mesh(name+' gasket', inset+recessed, faces, 'trim', 'rubber', outward)
    mesh(name, recessed, [list(range(n))], role, material, outward)


def sample(points, z):
    for (a, x), (b, y) in zip(points, points[1:]):
        if z <= b:
            return x+(y-x)*max(0, (z-a)/(b-a))
    return points[-1][1]


TOP = [(-2.35,.81),(-2.16,.87),(-1.43,.89),(-.91,.84),(.45,.80),(.79,.84),(1.22,.87),(1.62,.80),(2.15,.59),(2.35,.52)]
WIDTH = [(-2.35,.98),(-2.14,1.055),(-1.43,1.075),(-.90,1.01),(0,.97),(.75,1.025),(1.22,1.065),(1.80,1.025),(2.35,.94)]


def side_x(z, y):
    # Four deliberate cross-section planes, plus a real shoulder over each axle.
    inset = sample([(.17,.070),(.25,.012),(.48,.060),(.62,.025),(.75,0),(.90,.050)], y)
    return sample(WIDTH,z)-inset


AXLES = [(1.21965,.34,.445),(-1.42269,.36,.465)]
for side in [-1,1]:
    for axle, cy, radius in AXLES:
        angles = [math.pi-i*math.pi/16 for i in range(17)]
        zs = [axle+radius*math.cos(a) for a in angles]
        bottoms = {z:cy+radius*math.sin(a) for z,a in zip(zs,angles)}
        grid('Sculpted fender', zs, [0,.20,.55,1],
             lambda z,t: (side*side_x(z, bottoms[z]+(sample(TOP,z)-bottoms[z])*t),
                          bottoms[z]+(sample(TOP,z)-bottoms[z])*t,z), outward=(side,0,0))
        for i in range(16):
            a,b=angles[i:i+2]
            verts=[]
            for ang in [a,b]:
                z= axle+radius*math.cos(ang)
                y= cy+radius*math.sin(ang)
                x=side_x(z,y)
                verts.extend([(side*x,y,z),(side*(x-.026),y-.013,z),(side*.61,y-.018,z)])
            mesh('Arch return',verts,[[0,3,4,1]],outward=(side,0,0))
            mesh('Wheel well',verts,[[1,4,5,2]],'trim','dark')
        for z in [axle-radius,axle+radius]:
            panel('Arch vertical return',[(side*side_x(z,.19),.19,z),(side*side_x(z,cy),cy,z),
                  (side*.61,cy,z),(side*.61,.19,z)],'trim','dark',(0,0,1 if z<axle else -1))
    ranges=[[-2.35,-2.20,-1.88769],[-.95769,-.90,-.68,-.50,-.15,.20,.50,.77465],[1.66465,1.85,2.10,2.35]]
    rows=[.19,.25,.43,.60,.73,1]
    for part,zs in enumerate(ranges):
        def point(z,y):
            return (side*side_x(z,sample(TOP,z) if y==1 else y),sample(TOP,z) if y==1 else y,z)
        def skip(a,b,c,d):
            return part==1 and a==-.90 and b==-.68 and c in [.25,.60]
        grid('Flank planes',zs,rows,point,outward=(side,0,0),skip=skip)
    for low,high in [(.25,.43),(.60,.73)]:
        corners=[(side*side_x(z,y),y,z) for z,y in [(-.90,low),(-.68,low),(-.68,high),(-.90,high)]]
        back=[(x-side*.075,y,z) for x,y,z in corners]
        mesh('Recessed intake walls',corners+back,[[i,(i+1)%4,(i+1)%4+4,i+4] for i in range(4)],outward=(side,0,0))
        mesh('Intake backing',back,[[0,1,2,3]],'trim','dark',(side,0,0))
        for k in range(4):
            y=low+(high-low)*(k+1)/5
            box('Intake vane',(side*(side_x(-.79,y)-.035),y,-.79),(.03,.009,.205),'grille','trim',.002)
    # Door scoop lip changes the side's physical silhouette and catches the key light.
    panel('Door intake upper fold',[(side*.969,.73,-.68),(side*.931,.69,.36),(side*.926,.65,.36),(side*.988,.60,-.68)],outward=(side,0,0))
    panel('Door intake dark throat',[(side*.928,.68,.33),(side*.944,.695,-.67),(side*.947,.625,-.67),(side*.928,.65,.33)],'trim','dark',(side,0,0))
    box('Sill',(side*.965,.19,-.10),(.115,.09,1.74),bevel=.018)
    for z in [-.58,.58]:
        pts=[(side*(side_x(z,y)+.003),y,z) for y in [.26,.44,.60,.75,.82]]
        for p,q in zip(pts,pts[1:]):
            panel('Door shut line',[p,q,(q[0],q[1],q[2]+.007),(p[0],p[1],p[2]+.007)],'trim','dark',(side,0,0))
    box('Door handle',(side*.975,.77,-.42),(.016,.022,.11),'dark','trim',.004)
    for z in [-2.20,-2.10,-2.0]:
        box('Rear quarter gill',(side*(side_x(z,.70)+.005),.70,z),(.012,.18,.025),'dark','trim',.01)
    box('Amber repeater',(side*1.025,.43,1.91),(.018,.045,.075),'amber','trim',.006)

# Hood and rear deck use ordered quad rows; no decimation or random triangulation.
zs=[-2.35,-2.16,-1.88769,-1.70,-1.43,-1.15,-.91,-.50,0,.45,.79,1.0,1.22,1.45,1.62,1.85,2.15,2.35]
cross=[-1,-.92,-.78,-.58,-.30,0,.30,.58,.78,.92,1]
def deck(z,t):
    top=sample(TOP,z)
    crown=sample([(0,.010),(.58,.010),(.78,.025),(.92,0),(1,-.055)],abs(t))
    return (t*sample(WIDTH,z),top+crown,z)
grid('Upper body panels',zs,cross,deck)
box('Closed undertray',(0,.18,0),(1.22,.055,4.45),'dark','trim',.015)

for side in [-1,1]:
    # Hood seam and deep-looking NACA mouth with an inclined red ramp.
    for z in [1.0,1.22,1.45,1.62,1.85,2.15]:
        p=deck(z,side*.58)
        box('Hood shut line',p,(.006,.004,.18),'dark','trim',0)
    panel('Hood duct',[(side*.31,.839,.94),(side*.52,.839,.94),(side*.45,.807,1.30),(side*.37,.807,1.30)],'trim','dark',steps=2)

# Greenhouse: separate flush panes, body-colored pillars and a faceted roof.
front=[(-.87,.827,.61),(.87,.827,.61),(.68,1.185,-.20),(-.68,1.185,-.20)]
framed('Windscreen',front,.09,.006,outward=(0,.65,.75))
panel('Roof center',[(-.63,1.22,-.86),(.63,1.22,-.86),(.63,1.22,-.23),(-.63,1.22,-.23)],steps=3)
for side in [-1,1]:
    panel('Roof edge',[(side*.63,1.22,-.86),(side*.63,1.22,-.23),(side*.71,1.175,-.18),(side*.73,1.175,-.91)],outward=(side,.5,0))
    main=[(side*.875,.826,.57),(side*.93,.826,-.66),(side*.73,1.175,-.66),(side*.71,1.175,-.20)]
    framed('Door window',main,.10,.008,outward=(side,.35,0))
    quarter=[(side*.93,.826,-.70),(side*.96,.826,-1.45),(side*.73,1.175,-.91),(side*.73,1.175,-.70)]
    framed('Quarter window',quarter,.17,.008,outward=(side,.4,0))
    panel('Flying buttress',[(side*.73,1.175,-.91),(side*.96,.826,-1.45),(side*.85,.848,-1.70),(side*.62,1.19,-.91)],outward=(side,.7,0))
    box('Mirror stalk',(side*.94,.855,.49),(.16,.045,.06),bevel=.008)
    box('Mirror housing',(side*1.06,.90,.47),(.20,.105,.15),bevel=.025)
    box('Mirror glass',(side*1.06,.90,.388),(.15,.064,.008),'mirror','trim',.008)
rear=[(-.62,1.19,-.91),(.62,1.19,-.91),(.84,.853,-1.73),(-.84,.853,-1.73)]
framed('Engine cover',rear,.07,.009,material='dark',role='trim',outward=(0,.85,-.35))
for i in range(8):
    t=(i+.5)/8
    z=-.93-.78*t
    y=1.19-.337*t+.012
    w=1.24+.44*t
    box('Engine cover louver',(0,y,z),(w,.024,.065),'grille','trim',.004)

# Front bumper is a frame around three open pockets.
box('Front lower lip',(0,.205,2.29),(1.91,.105,.12),bevel=.016)
box('Front bumper brow',(0,.51,2.28),(1.90,.065,.10),bevel=.008)
for x,w in [(0,.98),(-.76,.35),(.76,.35)]:
    box('Front intake back',(x,.355,2.20),(w,.22,.025),'dark','trim',.006)
    for y in [.265,.295,.325,.355,.385,.415]:
        box('Front grille slat',(x,y,2.233),(w-.025,.008,.022),'grille','trim',.001)
for x in [-.97,-.54,.54,.97]:
    box('Front bumper upright',(x,.355,2.28),(.075,.30,.12),bevel=.012)
for side in [-1,1]:
    box('Driving lamp housing',(side*.765,.425,2.30),(.32,.12,.045),'rubber','trim',.009)
    box('Driving lamp',(side*.765,.43,2.326),(.27,.078,.008),'white','trim',.007)
    box('Front indicator',(side*.91,.27,2.347),(.055,.035,.006),'amber','trim',.002)
    box('Front indicator overlay',(side*.91,.27,2.351),(.053,.033,.003),'amber','blinkerL' if side>0 else 'blinkerR',0)
    box('Popup lid',(side*.73,.752,1.75),(.34,.028,.35),'paint','popupClosed',.012)
    verts=[(side*.73+x,y,z) for x in [-.17,.17] for y,z in [(.711,1.94),(.945,1.94),(.95,1.73),(.775,1.55)]]
    mesh('Raised headlamp pod',verts,[[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]],'popupPaint')
    box('Popup dark bezel',(side*.73,.834,1.95),(.297,.18,.022),'rubber','popupOpen',.009)
    box('Popup reflector',(side*.73,.837,1.964),(.257,.14,.012),'silver','popupOpen',.012)
    box('Popup glass',(side*.73,.837,1.974),(.228,.116,.008),'white','popupOpen',.006)
    box('Head light overlay',(side*.73,.837,1.981),(.220,.108,.003),'white','headOverlay',.004)


def lathe(name, profile, material, role, center=(0,0,0), axis='x', segments=32):
    verts=[]
    for axial,r in profile:
        for i in range(segments):
            a=i*math.tau/segments
            p=(axial,r*math.cos(a),r*math.sin(a)) if axis=='x' else (r*math.cos(a),r*math.sin(a),axial)
            verts.append(tuple(p[k]+center[k] for k in range(3)))
    faces=[]
    for j in range(len(profile)-1):
        for i in range(segments):
            k=j*segments+i
            n=j*segments+(i+1)%segments
            faces.append([k,n,n+segments,k+segments])
    return mesh(name,verts,faces,role,material)


# Tail: paired circular lenses, central plate panel, two hollow exhaust tips.
box('Tail dark panel',(0,.67,-2.33),(1.79,.28,.025),'dark','trim',.012)
box('Tail center',(0,.675,-2.35),(.83,.27,.045),bevel=.008)
box('Tail bumper',(0,.425,-2.28),(1.99,.085,.11),bevel=.012)
box('Tail lower lip',(0,.22,-2.27),(1.94,.085,.13),bevel=.015)
for side in [-1,1]:
    for x,mat,overlay in [(.56,'red','tailOverlay'),(.80,'amber','blinkerL' if side>0 else 'blinkerR')]:
        lathe('Tail bezel',[(-2.34,.115),(-2.355,.125),(-2.367,.107)],'rubber','trim',(side*x,.67,0),axis='z',segments=16)
        lathe('Faceted tail lens',[(-2.365,.100),(-2.376,.090),(-2.382,.025)],mat,'trim',(side*x,.67,0),axis='z',segments=16)
        lathe('Tail light overlay',[(-2.384,.087),(-2.384,.003)],mat,overlay,(side*x,.67,0),axis='z',segments=16)
    box('Rear intake',(side*.64,.31,-2.32),(.62,.135,.025),'dark','trim',.014)
    for k in range(12):
        box('Rear grille rib',(side*(.36+k*.05),.31,-2.337),(.008,.105,.012),'grille','trim',.001)
    box('Reverse lens',(side*.39,.44,-2.344),(.085,.027,.008),'white','trim',.003)
    box('Reverse overlay',(side*.39,.44,-2.350),(.080,.023,.003),'white','reverseOverlay',0)
    lathe('Exhaust rolled tip',[(-2.20,.064),(-2.35,.064),(-2.365,.059),(-2.365,.048),(-2.22,.048)],'silver','trim',(side*.105,.29,0),axis='z',segments=16)
    lathe('Exhaust dark bore',[(-2.23,.048),(-2.23,.002)],'dark','trim',(side*.105,.29,0),axis='z',segments=16)
    verts=[(side*x,y,z) for x in [.87,.95] for y,z in [(.86,-2.23),(1.20,-2.20),(1.20,-1.96),(.87,-1.86)]]
    mesh('Wing pedestal',verts,[[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]])
box('Rear wing',(0,1.198,-2.08),(1.96,.044,.29),bevel=.009)

# One normalized wheel, mirrored internally so either side uses the same cache.
wheel_start=set(bpy.data.objects)
profile=[(-.50,.72),(-.51,.80),(-.49,.89),(-.42,.96),(-.29,.992),(-.14,1.0),(.0,1.0),(.14,1.0),(.29,.992),(.42,.96),(.49,.89),(.51,.80),(.50,.72)]
lathe('Tire shoulder',profile,'rubber','wheel',segments=24)
for side in [-1,1]:
    lathe('Rim lip',[(side*x,r) for x,r in [(.46,.72),(.53,.73),(.55,.69),(.55,.65),(.51,.63),(.22,.63)]],'silver','wheel',segments=24)
    lathe('Brake disc',[(side*.27,.58),(side*.27,.15),(side*.22,.15),(side*.22,.58),(side*.27,.58)],'steel','wheel',segments=16)
    lathe('Hub',[(side*.47,.16),(side*.57,.16),(side*.58,.13),(side*.58,.002)],'steel','wheel',segments=16)
    for i in range(5):
        a=i*math.tau/5
        pts=[]
        for x in [side*.44,side*.54]:
            for r,w in [(.14,-.07),(.65,-.15),(.65,.15),(.14,.07)]:
                pts.append((x,r*math.cos(a)-w*math.sin(a),r*math.sin(a)+w*math.cos(a)))
        mesh('Five spoke wheel',pts,[[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]],'wheel','silver')
        lathe('Wheel lug',[(side*.55,.026),(side*.585,.026),(side*.585,.004)],'silver','wheel',
              (0,.20*math.cos(a),.20*math.sin(a)),segments=8)
wheel_objects=set(bpy.data.objects)-wheel_start

# Keep lamp lenses and exhausts inside the existing game envelope.
for obj in bpy.data.objects:
    if obj.type!='MESH' or obj.get('role')=='wheel':
        continue
    inverse=obj.matrix_world.inverted()
    for vertex in obj.data.vertices:
        p=obj.matrix_world @ vertex.co
        if p.y < -2:
            p.y=-2+(p.y+2)*.90
        elif p.y>2.2:
            p.y=2.2+(p.y-2.2)*.97
        vertex.co=inverse @ p
    obj.data.update()

# Bake the same meshes used by Blender, preserving authored face normals.
groups={}
statistics={'faces':0,'quads':0,'triangles':0,'ngons':0}
for obj in bpy.data.objects:
    if obj.type!='MESH':
        continue
    data=obj.data
    data.calc_loop_triangles()
    role=obj['role']
    group=groups.setdefault(role,{'position':[],'normal':[],'color':[]})
    mat=obj.data.materials[0].name
    rgb=[1,1,1] if role in ['body','popupClosed','popupPaint'] else [((COLORS[mat]>>s)&255)/255 for s in [16,8,0]]
    rgb=[c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in rgb]
    multiplier=4 if role=='wheel' else 1
    for poly in data.polygons:
        statistics['faces']+=multiplier
        statistics['quads' if len(poly.vertices)==4 else 'triangles' if len(poly.vertices)==3 else 'ngons']+=multiplier
    normal_matrix=obj.matrix_world.to_3x3().inverted().transposed()
    for triangle in data.loop_triangles:
        n=normal_matrix @ data.polygons[triangle.polygon_index].normal
        # Swap Y/Z reverses handedness, so reverse the triangle winding too.
        for i in reversed(triangle.vertices):
            p=obj.matrix_world @ data.vertices[i].co
            group['position'].extend(round(v,6) for v in (p.x,p.z,p.y))
            group['normal'].extend(round(v,6) for v in (n.x,n.z,n.y))
            group['color'].extend(round(v,6) for v in rgb)

statistics['renderTriangles']=sum(len(g['position'])//9*(4 if role=='wheel' else 1) for role,g in groups.items())
target=ROOT/'src/app/services/vehicles/stylized/fuoco/model-data.ts'
target.write_text('// Generated by tools/fuoco-model/build.py. Edit the Blender source script.\n'
                  'export interface FuocoMeshData { position: number[]; normal: number[]; color: number[]; }\n'
                  'export const FUOCO_MESHES: Record<string, FuocoMeshData> = '+json.dumps(groups,separators=(',',':'))+';\n'
                  'export const FUOCO_TOPOLOGY = '+json.dumps(statistics)+';\n')

# Put wheels in their game positions for the editable artifact and portable GLB.
for obj in wheel_objects:
    for side in [-1,1]:
        for z,r,w in [(1.21965,.34,.265),(-1.42269,.36,.362)]:
            copy=obj.copy()
            copy.data=obj.data
            bpy.context.collection.objects.link(copy)
            x=side*(2.14*1.085/2-w*.12-.24)
            copy.scale=(w,r,r)
            copy.location=(x,z,r)
    bpy.data.objects.remove(obj,do_unlink=True)
for obj in bpy.data.objects:
    if obj.get('role') in ['popupClosed','headOverlay','tailOverlay','reverseOverlay','blinkerL','blinkerR']:
        obj.hide_render=True
        obj.hide_set(True)
bpy.context.scene.world.color=(.3,.3,.3)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'fuoco.blend'))
bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.data.objects:
    if obj.type=='MESH' and not obj.hide_render:
        obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'fuoco.glb'),use_selection=True,export_format='GLB')
(OUT/'topology.json').write_text(json.dumps(statistics,indent=2)+'\n')
print('FUOCO_TOPOLOGY '+json.dumps(statistics))
