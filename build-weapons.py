"""V4 field weapons. Run Blender 5.3 --background --factory-startup --python-exit-code 1 --python build-weapons.py.
Game grip space in metres. The display positions are not baked into the packed data.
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
    raw=bytearray(struct.pack('<H',len(verts)))
    for v,c in zip(mesh.vertices,colours):
        x,z,y=v.co
        u,w,b=v.normal
        raw.extend(struct.pack('<3h3b4B',*[round(f*10000) for f in (x,y,-z)],*[round(f*127) for f in (u,b,-w)],*c))
    for tri in mesh.loop_triangles:
        raw.extend(struct.pack('<3H',*tri.vertices))
    data[name]=base64.b64encode(raw).decode()
    return obj

steel='717c84'
bright='b8c1c6'
iron='38424c'
bronze='b28a46'
leather='503222'
edge='87603a'
black='2c211b'
wood='986337'
linen='d8c79d'
red='8f3030'

def band(y,r,h,col,tag=1,d=1,n=12):
    if not fine:
        loft([(y-h*.5,0,r,r*d),(y+h*.5,0,r,r*d)],col,7,tag)
        return
    loft([(y-h*.5,0,r*.92,r*d*.92),(y-h*.36,0,r,r*d),
          (y+h*.36,0,r,r*d),(y+h*.5,0,r*.92,r*d*.92)],col,n,tag)

def grip(low,high,r):
    loft([(low,0,r*.91,r*.91),(low+.018,0,r,r),(high-.018,0,r,r),(high,0,r*.91,r*.91)],black,10)
    if fine:
        count=int((high-low)/.022)*6
        cord([(r*cos(i*pi/3),low+(high-low)*i/count,r*sin(i*pi/3)) for i in range(count+1)],.0021,edge,n=3)
    for y in (low,high): band(y,r+.002,.009,bronze,n=8)

def patch(points,c,tag=0):
    start=len(verts)
    for x,y,z in points:
        verts.append((x,-z,y))
        colours.append((*rgb(c),tag))
    faces.append(tuple(range(start,start+len(points))))

def facets(rows):
    # Hard bevels, a dark recessed fuller and polished cutting edges.
    cross=[(-1,0),(-.72,.8),(-.27,1),(-.17,.72),(.17,.72),(.27,1),(.72,.8),(1,0)]
    if not fine: cross=[(-1,0),(-.67,.84),(0,1),(.67,.84),(1,0)]
    for side in [-1,1]:
        for j,(a,b) in enumerate(zip(cross,cross[1:])):
            def point(row,v):
                y,x,w,d=row
                return x+v[0]*w,y,v[1]*d*side
            for r,t in zip(rows,rows[1:]):
                c=bright if j in (0,len(cross)-2) else iron if fine and j==3 else steel
                patch([point(r,a),point(r,b),point(t,b),point(t,a)][::side],c,1)

def blade(name):
    long=name=='longsword'
    arming=name in ('arming','command')
    low=-.248 if long else -.127
    grip(low,.078,.023)
    oval(0,low-.025,0,.036,.037,.026,steel,1,n=12 if fine else 8)
    for s in [-1,1]:
        oval(0,low-.025,s*.024,.021,.021,.005,bronze,1,n=8)
        if fine: oval(0,low-.025,s*.03,.009,.009,.004,iron,1,n=6)
    w=.165 if long else .139 if name=="command" else .122
    guard=bronze if name=='command' else steel
    for s in [-1,1]:
        rise=.031 if name=="command" else .015
        cord([(0,.09,0),(.052*s,.09,0),(w*.84*s,.094+rise*.36,0),(w*s,.094+rise,0)],.015,guard,1,8)
        oval(w*s,.094+rise,0,.014,.019,.015,guard,1,n=8)
    if name=='command':
        band(low+.012,.026,.009,bronze,1)
        for s in [-1,1]:
            oval(0,.093,s*.029,.019,.022,.006,bronze,1,n=8)
            oval(0,.093,s*.034,.011,.014,.004,red,1,n=8)
    band(.096,.048,.028,guard,1,.62)
    if arming:
        # Straight double edge. Preserve the reach used by the contact solver.
        rows=[(.105,0,.034,.006),(.206,0,.032,.0055),(.535,0,.026,.0046),
              (.755,0,.020,.0038),(.863,0,.013,.003),(sqrt(.152**2+.933**2),0,.0003,.00025)]
    else:
        h=1.04 if long else .826
        rows=[(.103,0,.036,.009),(.19,0,.035,.009),(.68*h,0,.027,.007),(.87*h,0,.019,.005),(h,0,.0003,.00025)]
    facets(rows)

def shaft(rider):
    end=2.45 if rider else 2
    n=12 if fine else 8
    def grain(r,a):
        return tint(wood,.91+.12*sin(4*a+r[0]*.7)+.07*cos(a*11+.6*r[0]))
    rows=[(-1.035,0,.019,.019),(-.944,0,.029,.029),(-.16,0,.025,.025),
          (.136,0,.024,.024),(.41,0,.036 if rider else .024,.036 if rider else .024),
          (end-.4,0,.022,.022),(end,0,.019,.019)]
    loft(rows,grain,n)
    loft([(-1.035,0,.01,.01),(-1.013,0,.029,.029),(-.929,0,.031,.031)],iron,n,1)
    grip(-.103,.105,.027)
    if not rider: grip(.321,.527,.027)
    else:
        loft([(.129,0,.04,.04),(.147,0,.108,.108),(.156,0,.109,.109),
              (.209,0,.063,.063),(.259,0,.035,.035)],steel,n,1)
        band(.151,.111,.011,bronze)
        for j in range(3): band(.28+j*.038,.036,.016,red,2)
    loft([(end-.158,0,.026,.026),(end-.029,0,.023,.023),(end+.04,0,.017,.017)],iron,n,1)
    for y in (end-.155,end-.023): band(y,.028,.013,steel)
    for s in [-1,1]:
        cord([(.019*s,end-.322,0),(.022*s,end-.262,0),(.023*s,end-.131,0)],.006,iron,1,5)
    facets([(end+.012,0,.014,.012),(end+.065,0,.049 if not rider else .032,.011),
            (end+.18,0,.035 if not rider else .022,.008),(end+.361,0,.0003,.0003)])
    band(end-.189,.026,.04,red,2)
    if fine:
        for i in range(4):band(end-.215-i*.009,.025,.005,black,0,n=8)

def shield(small):
    # Radius and face direction match the posed shield probes. Face normal +X.
    radius=.287 if small else .435
    n=48 if fine else 20
    def depth(r): return (.079 if small else .098)-.049*r*r
    def point(r,a,dx=0):
        return depth(r)+dx,radius*r*cos(a),radius*r*sin(a)
    def circle(r,dx,width,c,tag=1):
        if fine:
            cord([point(r,tau*i/n,dx) for i in range(n+1)],width,c,tag,6)
        else:
            grid([r-width/radius,r+width/radius],n,lambda v,a:point(v,a,dx),c,tag)
    grid([.001,.34,.62,.83,.98],n,point,red,2)
    grid([.98,.75,.48,.001],n,lambda r,a:point(r,a,-.031),
         lambda r,a:tint(wood,.72+.15*sin(31*r*cos(a))+.06*cos(13*a)),0)
    grid([0,-.031],n,lambda d,a:point(.977,a,d),leather)
    circle(.97,-.013,radius*.029,black,0)
    circle(.951,.002,.007,edge,0)
    circle(.928,.003,.004,steel)
    # A painted ivory chevron on foot shields, quartering cross on horse shields.
    def stripe(t,u):
        v=(u-.5)*2
        y=(.365-.69*abs(v) if not small else 0)+t
        return depth(sqrt(y*y+v*v))+.003,radius*y,radius*v
    for axis in range(2 if small else 1):
        def paint(t,u):
            x,y,z=stripe(t,.5+(u-.5)*(.88 if small else .84))
            return (x,-z,y) if axis else (x,y,z)
        grid([-.104,.104],33 if fine else 15,paint,linen,0,False)
    if not small:
        # Small cross patt茅e charges at the three open fields.
        for cy,cz in [(-.585,0),(.335,-.541),(.335,.541)]:
            for j in range(4):
                def emblem(t,u):
                    a=pi*.5*j
                    w=(u-.5)*(.044+.081*t)
                    y=cy+.128*t*cos(a)-w*sin(a)
                    z=cz+.128*t*sin(a)+w*cos(a)
                    return depth(sqrt(y*y+z*z))+.004,y*radius,z*radius
                grid([0,1],2,emblem,linen,0,False)
    # Iron boss with a domed crown, recessed flange and hammered rivets.
    boss=.113 if small else .133
    base=depth(0)
    grid([(.001,.081),(.36,.075),(.61,.057),(.76,.021),(.8,.009),(1,.009),(1.01,-.005)],
         24 if fine else 14,lambda r,a:(base+r[1],r[0]*boss*cos(a),r[0]*boss*sin(a)),iron,1)
    circle(boss*.779/radius,.021,.004,steel)
    for j in range(8 if fine else 0):
        a=tau*j/8
        oval(base+.011,boss*.9*cos(a),boss*.9*sin(a),.005,.008,.008,bronze,1,n=6)
    if fine:
        for j in range(24):
            a=tau*(j+.5)/24
            oval(*point(.889,a,.006),.005,.007,.007,steel,1,n=6)
        for j in [-.72,-.49,-.24,.24,.49,.72]:
            h=sqrt(.928-j*j)
            cord([(depth(sqrt(j*j+(i*h/6)**2))-.032,i*h*radius/6,j*radius) for i in range(-6,7)],.0023,black,n=4)
        for j in range(43):
            a=j*2.4
            r=.85-.31*abs(sin(j*4.19))
            patch([point(r,a,.004),point(r+.014,a,.004),point(r+.021,a+.043,.004)],edge)
    cord([(.047,-.153,0),(0,-.099,0),(0,.099,0),(.048,.153,0)],.018,leather,n=8)
    for s in [-1,1]:
        cord([(.031,-.12,s*.112),(-.043,-.088,s*.112),(-.043,.088,s*.112),(.032,.12,s*.112)],.013,leather)

def bow(short):
    x,h=(-.135,.616) if short else (-.168,.76)
    def limb(t):
        curve= -.18*t*t-.06*t+.105*t**9 if short else x*(.24*t+.76*t*t)
        return curve*g(max(0,.18-t),.06)
    n=26 if fine else 12
    rows=[]
    for j in range(-n,n+1):
        t=abs(j/n)
        rows.append((h*j/n,limb(t),.019-.011*t,.024-.015*t))
    loft(rows,lambda r,a: 'ceb182' if cos(a)>.5 else '4a3022' if short else '8a552d',10 if fine else 7)
    grip(-.088,.088,.025)
    for sign in [-1,1]:
        for t in ([.24,.52,.81] if fine else [.26]):
            y=h*t*sign
            w=.022-.011*t
            loft([(y-.012,limb(t-.012/h*sign),w,w+.003),(y+.012,limb(t+.012/h*sign),w,w+.003)],black,8)
        cord([(limb(.927),sign*h*.927,0),(x,sign*h,0)],.011,'e1caa5' if short else black,n=7)

def feathered(start,axis,length,scale,phase=0):
    a=Vector(start)
    axis=Vector(axis).normalized()
    q=axis.cross(Vector((0,0,1))).normalized()
    h=q.cross(axis)
    def pos(t,d=0,angle=0):
        return a+t*axis+scale*d*(q*cos(angle)+h*sin(angle))
    cord([pos(0),pos(length)],.007*scale,wood,n=7 if fine else 5)
    for j in range(3):
        angle=phase+j*tau/3
        pts=[pos(t,d,angle) for t,d in [(.023,.004),(.031,.027),(.072,.023),(.153,.006),(.15,.004)]]
        # Separate thin faces avoid relying on a double-sided scene material.
        patch(pts,linen if j else 'bda276')
        patch([v+.0007*scale*h for v in pts[::-1]],linen if j else 'bda276')
    for t,c in [(.015,black),(.156,linen)]:
        cord([pos(t-.009),pos(t+.009)],.0085*scale,c,n=6)
    if fine: cord([pos(.095),pos(.103)],.009*scale,black,n=6)

def arrow():
    feathered((-.689,0,0),(1,0,0),.643,1)
    grid([(-.083,.009),(-.051,.011),(-.044,.018),(0,.00025)],4,
         lambda r,a:(r[0],r[1]*cos(a),-r[1]*sin(a)),steel,1)

def quiver():
    foot=Vector((-.15,.012,-.14))
    axis=Vector((-.048,.598,.309)).normalized()
    right=Vector((1,0,0)).cross(axis).normalized()
    front=axis.cross(right)
    def center(y): return foot+axis*y
    def shell(r,a):
        return center(r[0])+r[1]*(front*cos(a)+right*sin(a))
    lofts=[(0,.002),(.01,.063),(.08,.066),(.548,.081),(.661,.092),(.665,.08),(.596,.078),(.591,.003)]
    grid(lofts,22 if fine else 12,shell,lambda r,a:tint(leather,.95+.09*sin(a*7)+.04*cos(a*19)))
    for y,r in [(.032,.069),(.134,.072),(.518,.085),(.632,.095)]:
        grid([(y-.019,r),(y+.019,r)],16,shell,black)
        if fine:
            for side in [-1,1]:
                cord([shell((y+.016*side,r),tau*i/18) for i in range(19)],.0026,edge,n=5)
        oval(*shell((y,r),pi),.006,.009,.009,bronze,1,n=6)
    for y,r in [(.017,.068),(.659,.094)]:grid([(y-.008,r),(y+.008,r)],16,shell,bronze,1)
    for y in [.135,.52]:
        cord([shell((y,.086),pi),shell((y,.095),pi+.66),center(y)+Vector((.13,0,0))],.017,leather)
    for j in range(8 if fine else 5):
        a=j*2.4
        start=shell((.597,.056 if j else .009),a)
        tail=shell((.875+.051*sin(j*1.7),.083 if j else .008),a)
        feathered(tail,start-tail,(tail-start).length,.88,a)

def scabbard(long):
    h=1.057 if long else .85
    w=.043
    rows=[(.116,0,w,.018),(.196,0,w,.019),(.67*h,0,.034,.016),(.87*h,0,.024,.013),(h,0,.006,.007)]
    loft(rows,leather,12)
    for y in [.132,.223,.399,h-.061]:
        _,x,r,d=section(rows,y)
        band(y,r+.006,.032,bronze if y==.132 or y>h-.1 else black,int(y==.132 or y>h-.1),.56)
    loft([(h-.085,0,.022,.014),(h-.027,0,.014,.012),(h+.006,0,.006,.006)],steel,10,1)
    for y in [.213,.392]:
        cord([(-.033,y,.006),(-.058,y,-.031),(-.024,.214,-.107 if long else -.14)],.011,black)
        oval(-.045,y,0,.009,.014,.014,bronze,1,n=6)
    if fine:
        for side in [-1,1]:cord([(r*.91,y,d*.53*side) for y,_,r,d in rows],.0024,edge,n=5)

def arming_case():
    rows=[(.104,0,.043,.018),(.27,0,.041,.018),(.535,0,.035,.016),
          (.755,0,.029,.014),(.863,0,.022,.012),(.956,0,.008,.008)]
    loft(rows,leather,12)
    for y in [.124,.21,.38,.877]:
        _,x,w,d=section(rows,y)
        loft([(y-.01,x,w+.004,d+.005),(y+.01,x,w+.004,d+.005)],
             bronze if y==.124 else black,10,int(y==.124))
    loft([(.886,0,.026,.016),(.933,0,.018,.012),(.966,0,.006,.008)],steel,10,1)
    for y in [.21,.38]:
        cord([(.012,y,0),(.024,y,.053),(.047,.205,.098)],.01,black)
    if fine:
        for side in [-1,1]:
            cord([(x+w*.85,y,side*d*.65) for y,x,w,d in rows],.002,edge,n=5)

def carrier():
    for y in [-.73,-.52]:
        band(y,.043,.062,black,0)
        for d in [-.027,.027]:band(y+d,.045,.009,steel)
        cord([(0,y,0),(.047,y,-.051),(.059,y+.014,-.145)],.014,leather)

def purse():
    loft([(-.092,0,.009,.017),(-.079,0,.041,.069),(-.043,0,.05,.084),
          (.01,0,.041,.078),(.046,0,.025,.067)],leather,16)
    grid([-.038,.003,.041],11,lambda y,t:(.053-.024*(2*t-1)**2,y+.018*(2*t-1)**2,(t-.5)*.143),edge,0,False)
    for z in [-.046,.046]:
        cord([(-.018,.014,z),(-.025,.09,z),(.009,.089,z),(.014,.039,z)],.012,black)
    cord([(.05,.041,0),(.057,-.009,0),(.052,-.058,0)],.011,black)
    oval(.066,-.033,0,.006,.009,.009,bronze,1,n=8)

for fine in (False,True):
    collection=bpy.data.collections.new('Near' if fine else 'Field')
    scene.collection.children.link(collection)
    collection.hide_viewport=collection.hide_render=not fine
    for name,fn,y,z in [
        ('shield',lambda:shield(False),-2.65,.64),('buckler',lambda:shield(True),-2.65,1.47),
        ('arming',lambda:blade('arming'),-1.91,.35),('command',lambda:blade('command'),-1.57,.35),
        ('sword',lambda:blade('sword'),-1.22,.35),('longsword',lambda:blade('longsword'),-.84,.35),
        ('scabbard',lambda:scabbard(False),-.57,.35),('longcase',lambda:scabbard(True),-.38,.35),
        ('pike',lambda:shaft(False),0,1.05),('lance',lambda:shaft(True),.38,1.05),
        ('longbow',lambda:bow(False),.88,.91),('shortbow',lambda:bow(True),1.27,.84),
        ('quiver',quiver,2.08,.28),('arrow',arrow,2.45,.88),('carrier',carrier,2.54,1.22),
        ('purse',purse,2.59,1.31),('armingCase',arming_case,2.97,.35)]:
        verts,faces,colours=[],[],[]
        fn()
        obj=save(name+str(int(fine)),(0,y,z))
        if name in ('shield','buckler'): obj.rotation_euler.z=-pi*.5
        if name=='arrow': obj.rotation_euler.y=pi*.5

bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out,'weapons.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out,'weapons.glb'),use_visible=True,export_vertex_color='ACTIVE')
with open(os.path.join(out,'weapons-data.js'),'w',encoding='utf8') as f:
    f.write('// Generated by build-weapons.py. 10000 units per metre.\nexport default '+json.dumps(data,indent=2)+'\n')
