"""Blender 5.3 --background --factory-startup --python-exit-code 1 --python build-warhorse.py
Original 1470s inspired riding horse. Metres in game coordinates (x, up, right).
"""
import bpy, os, struct, base64, json
from math import sin, cos, pi, exp, sqrt, tau
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
out = os.path.dirname(os.path.abspath(__file__))
scene = bpy.context.scene
data = {}
def rgb(h):
    return tuple(bytes.fromhex(h)) if isinstance(h,str) else h
def tint(col, f):
    return tuple(min(255,max(0,round(c*f))) for c in rgb(col)[:3])
def mix(c,b,f):
    return tuple(round(a+(d-a)*f) for a,d in zip(rgb(c),rgb(b)))
def g(x,w):
    return exp(-(x/w)**2)

# Swept sections. The game material tags are stored separately from display colours.
def grid(rows, n, point, colour, tag=0, closed=True):
    start=len(verts)
    for j,r in enumerate(rows):
        for i in range(n):
            t=tau*i/n if closed else i/(n-1)
            x,y,z=point(r,t)
            verts.append((x,-z,y))
            c=colour(r,t) if callable(colour) else colour
            colours.append((*rgb(c),tag))
            if j and (closed or i<n-1):
                a=start+(j-1)*n+i
                b=start+(j-1)*n+(i+1)%n
                faces.append((a,a+n,b+n,b))

def loft(profile, col, n=16, tag=0, fold=None):
    def pos(r,a):
        h,x,w,d=r
        k=fold(h,a) if fold else 0
        return x+(w+k)*cos(a),h,(d+k)*sin(a)
    grid(profile,n,pos,col,tag)

def oval(x,y,z,w,h,d,c,tag=0,n=10):
    grid([pi*(i/(n//2)-.5)*.997 for i in range(n//2+1)],n,
         lambda r,a:(x+w*cos(r)*cos(a),y+h*sin(r),z+d*cos(r)*sin(a)),c,tag)

def cord(path,w,col,tag=0,n=6):
    pts=[Vector(p) for p in path]
    frames=[]
    ref=Vector((1,0,0))
    for j,p in enumerate(pts):
        axis=(pts[min(len(pts)-1,j+1)]-pts[max(0,j-1)]).normalized()
        if abs(axis.dot(ref))>.97: ref=Vector((0,0,1)) if abs(axis.z)<.9 else Vector((0,1,0))
        v=ref.cross(axis).normalized()
        ref=axis.cross(v).normalized()
        frames.append((p,ref*w,v*w))
    grid(frames,n,lambda r,a:r[0]+r[1]*cos(a)+r[2]*sin(a),col,tag)

def section(rows,y):
    for a,b in zip(rows,rows[1:]):
        if y<=b[0]:
            return [x+(z-x)*(y-a[0])/(b[0]-a[0]) for x,z in zip(a,b)]
    return rows[-1]

leather='42271c'
edge='885634'
iron='939697'
brass='c4a264'
dark='211a19'
# Tag 4 is remapped by coat in the runtime. Tag 5 is the darker mane.
def fur(f):
    return tint('87482e', f)

def smooth(rows,steps):
    for i,(p,q) in enumerate(zip(rows,rows[1:])):
        a,b=rows[max(0,i-1)],rows[min(len(rows)-1,i+2)]
        for j in range(steps):
            t=j/steps
            yield tuple(y+.5*t*(z-x+t*(2*x-5*y+4*z-w+t*(3*(y-z)+w-x))) for x,y,z,w in zip(a,p,q,b))
    yield rows[-1]

def fuse_trunk(split):
    # Close the two lofts before voxel union so no internal collar remains.
    nr,nn=(36,32) if fine else (16,14)
    for a,b,n in [(0,split,nr),(split,len(verts),nn)]:
        faces.extend([tuple(range(a,a+n)),tuple(reversed(range(b-n,b)))])
    mesh=bpy.data.meshes.new('Trunk')
    mesh.from_pydata(verts,[],faces)
    obj=bpy.data.objects.new('Trunk',mesh)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    mesh.remesh_voxel_size=.022 if fine else .041
    bpy.ops.object.voxel_remesh()
    relax=obj.modifiers.new('Blend withers','SMOOTH')
    relax.iterations=7 if fine else 4
    relax.factor=.85
    bpy.ops.object.modifier_apply(modifier=relax.name)
    simplify=obj.modifiers.new('Field budget','DECIMATE')
    simplify.ratio=min(1,(2450 if fine else 580)/len(obj.data.vertices))
    bpy.ops.object.modifier_apply(modifier=simplify.name)
    verts[:]=[tuple(v.co) for v in obj.data.vertices]
    faces[:]=[tuple(f.vertices) for f in obj.data.polygons]
    colours.clear()
    for x,z,y in verts:
        shade=.94+.17*sin(3*(y-1.2))-.115*g(x+.45,.136)*g(y-1.21,.3)
        shade+=.09*g(x-.62+.49*(y-1.32),.11)*g(y-1.35,.32)
        shade+=.055*sin(16*x-8*y)*g(y-1.91,.26)
        colours.append((*fur(shade),4))
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(mesh)

def body():
    # Longitudinal sections through the rump, flank, rib cage and brisket.
    ribs=[(-1.072,1.31,.012,.01),(-1.041,1.3,.178,.158),(-.944,1.278,.305,.274),
          (-.77,1.268,.381,.354),(-.579,1.274,.342,.338),(-.417,1.257,.31,.292),
          (-.218,1.215,.351,.315),(.012,1.188,.384,.332),(.23,1.195,.421,.346),
          (.426,1.222,.462,.329),(.58,1.236,.443,.32),(.742,1.24,.388,.29),
          (.86,1.267,.31,.212),(.945,1.31,.193,.144),(.99,1.342,.018,.015)]
    def flank(r,a):
        x,y,h,w=r
        groove=.023*g(x+.47,.14)*g(cos(a)+.14,.45)
        muscle=.03*g(x-.56+.22*cos(a),.12)*g(cos(a),.64)
        return x,y+h*cos(a),-(w-groove+muscle)*sin(a)
    grid(smooth(ribs,3 if fine else 1),36 if fine else 16,flank,
         lambda r,a:fur(.95+.15*cos(a)-.13*g(r[0]+.48,.14)+.08*sin(3*a)**2),4)
    split=len(verts)
    neck=[(1.15,.596,.26,.174),(1.28,.58,.342,.223),(1.458,.584,.357,.261),(1.614,.64,.336,.245),
          (1.758,.695,.307,.202),(1.887,.787,.262,.17),(2.045,.865,.209,.141),
          (2.161,.917,.172,.125),(2.242,.999,.126,.11),(2.27,1.042,.06,.05)]
    loft(list(smooth(neck,3 if fine else 1)),lambda r,a:fur(.98-.13*cos(a)+.08*sin(4*a+r[0]*3)),32 if fine else 14,4,
         lambda y,a:.009*sin(a*6+y*6)*g(y-1.8,.26))
    fuse_trunk(split)
    # Local section normal of the inclined skull, from lower lip to poll.
    skull=[(0,1.436,1.714,.012,.013),(.05,1.419,1.751,.082,.092),
           (.118,1.398,1.807,.119,.116),(.201,1.354,1.87,.118,.104),
           (.318,1.277,1.972,.124,.109),(.409,1.215,2.026,.164,.142),
           (.52,1.141,2.115,.178,.157),(.625,1.095,2.21,.137,.128),
           (.693,1.069,2.265,.095,.101),(.74,1.046,2.29,.012,.015)]
    def face(r,a):
        t,x,y,w,d=r
        v=w*cos(a)+.008*g(t-.388,.08)*cos(a*3)
        return x+.827*v,y+.562*v,(d+.009*g(t-.515,.061)*sin(a)**2)*sin(a)
    def shade(r,a):
        t=r[0]
        c=fur(.99+.13*cos(a)-.14*g(t-.487,.043))
        return mix(c,'362a25',min(1,max(0,1.38-t*7.9)))
    grid(smooth(skull,4 if fine else 1),36 if fine else 16,face,shade,4)
    for s in [-1,1]:
        ear=[(2.21,1.039,.041,.043,.085),(2.288,1.031,.052,.049,.098),
             (2.357,1.033,.032,.044,.121),(2.422,1.063,.014,.022,.14),(2.439,1.073,.002,.003,.147)]
        grid(ear,12 if fine else 7,lambda r,a:(r[1]+r[2]*cos(a),r[0],s*r[4]+r[3]*sin(a)),
             lambda r,a:fur(.39 if cos(a)>.5 and r[0]>2.28 else .89),4)
        oval(1.205,2.132,.153*s,.039,.023,.022,'140f0e',n=12 if fine else 6)
        oval(1.479,1.847,.09*s,.032,.019,.019,'21191a',n=10 if fine else 6)
        if fine:
            oval(1.221,2.139,s*.173,.005,.004,.003,'f4dfc2',n=6)
            cord([(1.158,2.134,s*.166),(1.183,2.157,s*.17),(1.21,2.16,s*.167),(1.246,2.14,s*.141)],.009,fur(.8),4)
            cord([(1.45,1.858,s*.103),(1.474,1.869,s*.1),(1.505,1.85,s*.083),(1.502,1.829,s*.08)],.007,'5d4539')
            cord([(1.36,1.78,s*.091),(1.398,1.774,s*.098),(1.426,1.76,s*.093),(1.46,1.767,s*.083),(1.49,1.795,0)],.004,dark)
    # Irregular white blaze along the nasal bridge.
    def blaze(t,u):
        r=section(skull,t)
        x,y,z=face(r,(u-.47)*(.21+.11*sin(34*t)+.26*g(t-.59,.076))+.04*sin(t*17))
        return x+.008,y+.006,z
    if fine:
        grid([.14+i*.032 for i in range(17)],5,blaze,'e4cfb2',0,False)

def hair():
    # Tapered locks, tied into the crest and dock rather than a flat card.
    count=31 if fine else 11
    for j in range(count):
        t=j/(count-1)
        x=.294+.57*t-.067*sin(pi*t)
        y=1.675+.618*t+.017*sin(t*5)
        l=.177+.043*sin(j*7)+.052*(1-t)
        w=.031 if fine else .061
        path=[(y-l,x-.093,.003,.003,.203-.062*t),(y-l*.52,x-.072,w,.028,.168-.061*t),
              (y-.04,x-.041,w*1.4,.045,.084),(y+.019,x,w,.046,.03),(y+.038,x+.02,.003,.004,0)]
        grid(path,7 if fine else 5,lambda r,a:(r[1]+r[2]*cos(a),r[0],r[4]+r[3]*sin(a)),
             tint('291f1b',.88+.23*sin(4*j)),5)
    for j in range(13 if fine else 5):
        a=j*2.4
        path=[(.36+.12*sin(j*5),-1.35+.068*cos(a),.004,.004,.093*sin(a)),
              (.63,-1.292+.056*cos(a),.05,.043,.055*sin(a)),
              (1.01,-1.193+.05*cos(a),.044,.047,.04*sin(a)),
              (1.326,-1.124+.032*cos(a),.055,.043,.048*sin(a)),(1.48,-.969,.049,.038,.027*sin(a))]
        grid(path,7 if fine else 5,lambda r,b:(r[1]+r[2]*cos(b),r[0],r[4]+r[3]*sin(b)),tint('2b201a',.93+.24*sin(j*5)),5)

def ring(x,y,z,r):
    n=18 if fine else 9
    cord([(x+r*cos(tau*i/n),y+r*sin(tau*i/n),z) for i in range(n+1)],.007,brass,1,6 if fine else 4)

def bridle():
    for s in [-1,1]:
        def strap(points,w=.016,c=leather):
            cord([(x,y,z*s) for x,y,z in points],w,c,n=7 if fine else 5)
        strap([(1.039,2.292,0),(1.04,2.269,.129),(1.086,2.166,.167),(1.142,2.039,.166),(1.27,1.893,.13),(1.353,1.798,.13)])
        strap([(1.06,2.218,.153),(1.179,2.23,.117),(1.221,2.262,.072),(1.224,2.279,0)],.017)
        strap([(1.226,1.841,0),(1.266,1.87,.084),(1.345,1.891,.112),(1.42,1.934,.079),(1.444,1.958,0)],.017)
        strap([(1.084,2.151,.165),(.992,1.991,.142),(1.064,1.925,.097),(1.083,1.905,0)],.013)
        ring(1.353,1.798,s*.135,.035)
        strap([(1.353,1.798,.135),(1.37,1.79,0)],.008,iron)
        if fine:
            for x,y,z in [(1.08,2.175,.182),(1.259,1.905,.151),(1.341,1.89,.129),(1.189,2.24,.128)]:
                oval(x,y,z*s,.012,.013,.006,brass,1,n=8)
            strap([(1.078,2.197,.178),(1.142,2.05,.18),(1.27,1.898,.143)],.003,edge)

def saddle():
    # Padded caparison wraps over the barrel. Its lower corners are cut back.
    def cloth(u,v):
        a=(.5-v)*3.99
        x=-.72+1.067*u+.058*(1-2*u)*abs(cos(a*.79)-1)**3
        w=.354+.026*g(x+.685,.16)+.005*cos(u*42+a)
        return x,1.236+(.375+.064*g(x+.72,.22)+.057*g(x-.36,.16))*cos(a)+.075*(2*u-1)**4*abs(v*2-1),w*sin(a)
    n=28 if fine else 10
    grid([i/n for i in range(n+1)],n+1,cloth,'8f3030',2,False)
    for side in [0,1]:
        for f in [lambda t:cloth(t,side),lambda t:cloth(side,t)]:
            cord([f(i/n) for i in range(n+1)],.016,leather,n=6)
            if fine: cord([(x,y+.006,z*1.04) for x,y,z in [f(i/n) for i in range(n+1)]],.006,'c39a63')
    # Raised cantle and pommel on a leather-covered tree
    loft([(1.516,-.028,.352,.262),(1.584,-.027,.333,.293),(1.628,-.02,.31,.244),
          (1.645,-.024,.245,.188),(1.646,0,.001,.002)],'513123',28 if fine else 12)
    for sign in [-1,1]:
        path=[]
        for i in range(13):
            t=i/6-1
            path.append((sign*(.31-.09*t*t),1.58+(.222 if sign<0 else .165)*(1-t*t),.24*t))
        # Cantle rises from the side bars, with a continuous rolled rim.
        def panel(r,a):
            x,y,z=r
            h=(y-1.50)*.5
            return x+.032*cos(a),1.50+h*(1+sin(a)),z
        grid(path[::-1],14 if fine else 8,panel,leather)
        cord(path,.023,edge,n=7)
        if fine:
            for x,y,z in path[2:-2:2]:
                oval(x+.032*sign,y-.054,z,.009,.009,.009,brass,1,n=6)
    for s in [-1,1]:
        # Saddle skirts, girth, breast strap, crupper and punched brass mounts.
        def band(p,w,c=leather):
            cord([(x,y,s*z) for x,y,z in p],w,c,n=8 if fine else 5)
        band([(.239,1.581,.225),(.208,1.38,.35),(.183,1.167,.372),(.166,.981,.3),(.165,.84,.185),(.164,.773,0)],.037)
        band([(-.18,1.626,.186),(-.172,1.5,.322),(-.088,1.286,.365),(.146,1.196,.366)],.023,'583524')
        if fine:
            # Quilted piping tracks the folds of the saddlecloth.
            for u in [.06,.14,.22,.30,.38]:
                band([(x,y,abs(z)+.004) for x,y,z in [cloth(u,.04+i*.016) for i in range(18)]],.003,'713e2b')
        band([(.218,1.475,.31),(.397,1.335,.353),(.66,1.279,.342),(.822,1.234,.268),(.946,1.19,.113),(.976,1.185,0)],.026)
        band([(-.234,1.543,.267),(-.575,1.454,.356),(-.789,1.412,.369),(-.963,1.34,.297),(-1.053,1.317,.15),(-1.067,1.32,0)],.022)
        if fine:
            ring(.396,1.343,s*.372,.042)
            for x,y,z in [(.536,1.306,.379),(.667,1.28,.365),(.83,1.236,.289),(-.446,1.492,.356),(-.655,1.44,.387),(-.854,1.394,.376)]:
                oval(x,y,z*s,.015,.015,.007,brass,1,n=8)
            band([(.134,1.149,.393),(.219,1.149,.393),(.219,1.222,.39),(.134,1.222,.39),(.134,1.149,.393)],.007,brass)

def leg(name):
    if name in ('fore','hind'):
        f=name=='fore'
        rows=[(-.69,0,.014,.016),(-.629,.006,.066,.064),(-.572,0,.073,.066),
              (-.466,-.021 if f else .041,.077,.073),(-.342,-.045 if f else .061,.122,.093),
              (-.222,-.037 if f else .051,.163 if f else .186,.125),
              (-.082,0,.183 if f else .206,.149),(.051,.003,.164,.13),(.18,0,.048,.05)]
        loft(rows,lambda r,a:fur(.54+.47*g(r[0],.44)),14,4)
    elif name=='cannon':
        loft([(-.603,0,.012,.012),(-.56,0,.052,.055),(-.491,-.024,.055,.048),(-.427,-.033,.069,.061),
              (-.347,-.015,.046,.041),(-.239,-.006,.044,.039),(-.115,0,.048,.045),(-.04,.004,.066,.058),
              (.025,0,.066,.06),(.068,0,.03,.035)],'382822',11,5)
        cord([(-.072,-.409,0),(-.049,-.279,0),(-.052,-.115,0),(-.067,-.035,0)],.012,'382821',5)
    elif name=='hoof':
        loft([(-.134,.022,.001,.001),(-.134,.022,.097,.079),(-.119,.022,.098,.078),
              (-.056,.01,.085,.07),(-.023,0,.071,.066),(-.016,0,.065,.063)],'443831',14)
        loft([(-.136,.022,.096,.078),(-.125,.022,.099,.079)],'70655b',14,1)
        loft([(-.032,0,.072,.066),(.001,-.003,.065,.06),(.062,-.009,.042,.04)],'332620',12,5)
    else:
        cord([(.097,.09,0),(.097,.066,-.059),(.097,.003,-.082),(.097,-.089,-.086),
              (.097,-.089,.086),(.097,.003,.082),(.097,.066,.059),(.097,.09,0)],.01,iron,1)
        cord([(.097,-.09,-.087),(.097,-.09,.087)],.018,iron,1)

mat=bpy.data.materials.new('Field colours')
mat.use_nodes=True
node=mat.node_tree.nodes.new('ShaderNodeVertexColor')
node.layer_name='Pigment'
mat.node_tree.links.new(node.outputs[0],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])

def save(name,loc=(0,0,0)):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    assert not mesh.validate()
    mesh.polygons.foreach_set('use_smooth',[True]*len(faces))
    attr=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
    for v,c in zip(attr.data,colours):
        v.color_srgb=(*[i/255 for i in c[:3]],1)
    mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh)
    collection.objects.link(obj)
    obj.location=loc
    # 13-byte records + uint16 triangles. Use Blender's smoothed vertex normals.
    assert len(verts)<65536
    raw=bytearray(struct.pack('<H',len(verts)))
    for v,c in zip(mesh.vertices,colours):
        x,z,y=v.co
        u,w,b=v.normal
        raw.extend(struct.pack('<3h3b4B',*[round(f*10000) for f in (x,y,-z)],*[round(f*127) for f in (u,b,-w)],*c))
    for tri in mesh.loop_triangles:
        raw.extend(struct.pack('<3H',*tri.vertices))
    data[name]=base64.b64encode(raw).decode()
    return obj

for fine in (False,True):
    collection=bpy.data.collections.new('Near' if fine else 'Field')
    scene.collection.children.link(collection)
    collection.hide_viewport=collection.hide_render=not fine
    for func in (body,hair,bridle,saddle):
        verts,faces,colours=[],[],[]
        func()
        save(func.__name__+str(int(fine)))

# The GLB is a static assembly. Runtime poses each side independently.
for name in ['fore','hind','cannon','hoof','stirrup']:
    verts,faces,colours=[],[],[]
    leg(name)
    obj=save(name)
    for i,end in enumerate(([1] if name in ('fore','stirrup') else [-1] if name=='hind' else [-1,1])):
        for j,s in enumerate([-1,1]):
            part=obj
            if i or j:
                part=obj.copy()
                collection.objects.link(part)
            part.location=(.59*end,.201*s,dict(fore=1.31,hind=1.31,cannon=.698,hoof=.138,stirrup=1.015)[name])
            if name=='stirrup': part.location=(.027,.459*s,1.015)
verts,faces,colours=[],[],[]
for s in [-1,1]:
    cord([(.124,1.105,s*.459),(.031,1.386,s*.37),(-.105,1.55,s*.295)],.018,leather)
    cord([(1.353,1.798,s*.135),(.73,1.717,s*.264),(.341,1.724,s*.151),(.04,1.69,s*.106)],.011,leather)
save('Preview leather')
del data['Preview leather']
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out,'warhorse.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out,'warhorse.glb'),use_visible=True,export_vertex_color='ACTIVE')
with open(os.path.join(out,'warhorse-data.js'),'w',encoding='utf8') as f:
    f.write('// Generated by build-warhorse.py at 10000 units per metre.\nexport default '+json.dumps(data,indent=2)+'\n')

