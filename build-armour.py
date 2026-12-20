"""European field armour. Blender 5.3, game units in metres.
Run with --background --factory-startup --python-exit-code 1 --python build-armour.py.
Meshes stay in the company bind frame. Colour tags 1 steel and 2 livery.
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
        raw.extend(struct.pack('<3h3b4B',*[round(f*20000) for f in (x,y,-z)],*[round(f*127) for f in (u,b,-w)],*c))
    for tri in mesh.loop_triangles:
        raw.extend(struct.pack('<3H',*tri.vertices))
    data[name]=base64.b64encode(raw).decode()
    return obj

steel='727f89'
polish='879299'
shadow='374149'
iron='49515a'
latten='be9652'
hide='41291e'
wool='842e26'
binding='342720'

def rim(path,w,c=polish,tag=1):
    cord(path,w,c,tag,6)

def stud(x,y,z,c=latten,size=.004):
    if fine:
        oval(x,y,z,size,size,size,c,1,n=6)

def trace(f,n=32):
    return [f(i*tau/n) for i in range(n+1)]

def helmet(kind):
    n=40 if fine else 14
    if kind=='cap':
        loft([(.697,0,.117,.097),(.726,-.004,.124,.099),(.76,-.018,.124,.101),
              (.803,-.033,.098,.082),(.818,-.046,.051,.046),(.82,-.054,.002,.002)],wool,n,2)
        loft([(.695,0,.118,.098),(.702,0,.124,.101),(.734,-.006,.131,.106),(.74,-.006,.123,.096)],'4a382d',n)
        if fine: rim(trace(lambda a:(.125*cos(a),.706,.102*sin(a))),.002,'a77d4d',0)
        return
    broad=kind=='kettle'
    closed=kind in ['visor','captain']
    rimcol=latten if kind=='captain' else polish
    def point(r,a):
        y,x,w,d,fall=r
        return x+w*cos(a), y-fall*(1-cos(a))*.5,d*sin(a)
    lip=(.702,-.012,.197,.179,.047) if broad else (.707,-.043,.183,.118,.111)
    if kind=='rider': lip=(.708,-.011,.144,.116,.058)
    shell=[(.703,0,.108,.094,.04),lip,(lip[0]+.008,*lip[1:]),(.739,-.012,.136,.111,.047),
        (.755,-.007,.128,.107,.024),(.791,-.009,.109,.095,.009),(.825,-.014,.076,.066,.002),
        (.841,-.013,.04,.035,0),(.846,-.012,.002,.002,0)]
    grid(shell,n,point,lambda r,a:tint(steel,.91+.07*cos(2*a)),1)
    if fine:
        rim(trace(lambda a:point(lip,a),40),.004,rimcol)
        rim(trace(lambda a:point(shell[3],a)),.004,shadow)
        for i in range(14): stud(*point(shell[4],i*tau/14),rimcol,.0048)
        rim([point(r,0) for r in shell[3:]]+[point(r,pi) for r in shell[-2:2:-1]],.005,rimcol)
    if not broad:
        # Cheek pieces leave the lower face open on infantry sallets.
        for side in [-1,1]:
            def cheek(y,t):
                a=.81+1.62*t
                return .123*cos(a),y+.02*(1-t),side*.107*sin(a)
            grid([.566,.587,.649,.701][::side],11 if fine else 5,cheek,iron,1,False)
            if fine:
                rim([cheek(.566,i/10) for i in range(11)],.003,polish)
                stud(.012,.683,.112*side,latten,.009)
    if closed:
        # Separate upper visor and lower bevor leave an actual sight slit.
        for rows in [[(.554,.097),(.569,.128),(.602,.155),(.652,.167),(.656,.166)],
                     [(.672,.168),(.68,.173),(.706,.153),(.735,.133)]]:
            def visor(r,t):
                a=(t-.5)*3.32
                return r[1]*cos(a), r[0]+(.703-r[0])*.59*(1-cos(a)),.124*sin(a)
            grid(rows,27 if fine else 11,visor,steel,1,False)
            if fine:
                for r in [rows[0],rows[-1]]:
                    rim([visor(r,i/24) for i in range(25)],.003,rimcol)
        for side in [-1,1]:
            oval(.004,.695,.123*side,.019,.019,.008,latten,1,n=10 if fine else 6)
            if fine:
                for j in range(4):
                    for i in range(3):
                        y=.61+i*.013
                        x,z=(.161+i*.002),.032+j*.014
                        a=side*(.23+j*.125)
                        oval(x*cos(a),y+(.703-y)*.59*(1-cos(a)),.125*sin(a),.004,.004,.004,'17191b',n=6)
                rim([(.099,.554,0),(.132,.569,0),(.159,.602,0),(.17,.655,0)],.003,rimcol)

def collar():
    # Dark mail standard and a folded linen welt.
    loft([(.422,.002,.178,.267),(.46,.001,.16,.254),(.5,0,.133,.211),
          (.522,0,.114,.139),(.55,0,.105,.106),(.574,0,.094,.096)],'444b4d',32 if fine else 12,1)
    if fine:
        rim(trace(lambda a:(.002+.18*cos(a),.424,.269*sin(a))),.0055,'38291e',0)
        rim(trace(lambda a:(.002+.177*cos(a),.437,.267*sin(a))),.0027,'99845d',1)
        oval(.185,.435,0,.006,.019,.019,latten,1,n=10)
        oval(.192,.435,0,.003,.011,.011,iron,1,n=8)
    loft([(.557,0,.106,.107),(.57,0,.101,.105),(.575,0,.091,.092)],binding,20 if fine else 10)

def torso(kind):
    n=44 if fine else 14
    plate=kind in ('plate','captain')
    quilt=kind=='jack'
    rows=[(.092,.003,.151,.193),(.135,.004,.146,.19),(.207,.009,.153,.196),
          (.293,.012,.174,.226),(.362,.011,.178,.24),(.421,.003,.159,.259),
          (.463,-.003,.14,.241),(.489,-.006,.119,.199),(.514,-.006,.103,.129)]
    def fit(y,a):
        _,x,w,d=section(rows,y)
        q=cos(a)
        f=.011*g(a if a<pi else tau-a,.18) if plate else 0
        if quilt: f=.005*cos(a*24)
        return x+(w+f)*q,y,(d+f)*sin(a)
    grid([r[0] for r in rows],72 if fine and quilt else n,fit,
         steel if plate else 'b69a70' if quilt else wool,1 if plate else 0 if quilt else 2)
    if kind=='light':
        for side in [-1,1]:
            path=[fit(.15+i*.025,side*(.16+.085*i)) for i in range(12)]
            rim(path,.014,hide,0)
            for i in [1,6,10]:
                x,y,z=path[i]
                stud(x+.012,y,z,latten,.006)
    if plate:
        # Lower reinforcing plackart rises to a central point on the breast.
        def overlap(t,a):
            y=.107+t*(.126+.106*max(0,1-abs(sin(a))*1.4)*max(0,cos(a)))
            x,y,z=fit(y,a)
            return x+.012*cos(a),y,z+.01*sin(a)
        grid([0,.33,.65,1],n,overlap,'76838c',1)
        if fine:
            rim(trace(lambda a:overlap(1,a),44),.004,latten if kind=='captain' else polish)
            rim([fit(r[0],0) for r in rows[4:]],.004,polish)
            for a in [-.8,-.42,0,.42,.8]: stud(*overlap(.91,a),latten,.006)
            for side in [-1,1]:
                a=side*.8
                rim([fit(y,a) for y in [.414,.459,.488,.514]],.014,hide,0)
                stud(*fit(.431,a),latten,.009)
    else:
        if fine:
            for j in range(24):
                a=tau*j/24
                if quilt:
                    rim([fit(r[0],a) for r in rows],.0026,'725539',0)
                else:
                    for i in range(5):
                        y=.151+.065*i
                        stud(*fit(y,a),latten if kind=='brig' else polish,.0049)
                        if j%2==0 and kind=='brig':
                            stud(*fit(y+.014,a-.034),iron,.0035)
                            stud(*fit(y+.014,a+.034),iron,.0035)
        for a in [-.063,.063]:
            rim([fit(r[0],a) for r in rows],.006,binding,0)
        for y in [.171,.261,.351,.44]:
            rim([fit(y,a) for a in [-.157,0,.157]],.009,hide,0)
            stud(*fit(y,.129),latten,.008)
    if fine:
        for a in [-1,1]:
            rim([fit(r[0],a*1.34) for r in rows],.005,shadow if plate else hide,1 if plate else 0)

def waist(kind):
    n=32 if fine else 12
    if kind=='steel':
        for j in range(3):
            y=-.084+j*.054
            w,d=.212-.016*j,.279-.02*j
            loft([(y,0,w-.01,d-.01),(y+.006,0,w,d),(y+.062,0,w-.013,d-.017)],'73808a',n,1)
            if fine:
                rim(trace(lambda a:(w*cos(a),y+.007,d*sin(a))),.003,polish)
                for a in [.78,-.78,2.36,-2.36]:
                    stud(w*cos(a),y+.016,d*sin(a))
    loft([(.05,0,.179,.231),(.058,0,.184,.24),(.112,0,.165,.21),(.121,0,.154,.202)],hide,n)
    if fine:
        for y in [.062,.106]:
            rim(trace(lambda a:((.184-.32*(y-.058))*cos(a),y,(.24-.53*(y-.058))*sin(a))),.0027,'976440',0)
        for i in range(1,18):
            a=i*tau/18
            stud(.177*cos(a),.082,.228*sin(a),latten,.005)
    rim([(.187,.063,-.034),(.187,.11,-.034),(.187,.11,.034),(.187,.063,.034),(.187,.063,-.034)],.006,latten)
    rim([(.19,.085,-.033),(.19,.085,.012)],.004,latten)

def limb(name):
    n=22 if fine else 9
    if name in ('spauld','pauld'):
        big=name=='pauld'
        r=.124 if big else .114
        loft([(.35,0,r*.94,r*.94),(.392,0,r,r),(.433,0,r,r),
              (.468,0,r*.86,r*.86),(.494,0,r*.57,r*.57),(.509,0,.023,.023),(.511,0,.002,.002)],steel,n,1)
        for i in range(4 if big else 2):
            y=.363-i*.043
            d=r-.006*i
            loft([(y-.01,0,d-.012,d-.012),(y,0,d,d),(y+.036,0,d-.005,d-.005),
                  (y+.051,0,d-.013,d-.013)],'758089' if i%2 else '8d989e',n,1)
            if fine:
                rim(trace(lambda a:(d*cos(a),y+.002,d*sin(a)),22),.003,polish)
                for a in [.78,-.78,2.36,-2.36]: stud(d*cos(a),y+.018,d*sin(a),latten,.0055)
        return
    if name=='rerebrace':
        loft([(.121,0,.08,.082),(.144,0,.089,.087),(.269,0,.098,.098),(.309,0,.105,.105)],iron,n,1)
        loft([(.169,0,.094,.094),(.205,0,.096,.096)],wool,n,2)
        if fine:
            for y in [.17,.204]:
                rim(trace(lambda a:(.096*cos(a),y,.096*sin(a)),18),.003,polish)
        return
    if name=='gauntlet':
        # Dorsal metacarpal shell leaves the palm free for the weapon grip.
        def back(r,t):
            a=.14+t*2.95
            return -.008+r[1]*cos(a),r[0],.004+r[1]*sin(a)
        grid([(-.277,.044),(-.255,.062),(-.211,.071),(-.169,.064),(-.158,.054)],13 if fine else 7,back,iron,1,False)
        if fine:
            for y,d in [(-.25,.064),(-.219,.071),(-.185,.069)]:
                rim([back((y,d),i/12) for i in range(13)],.004,polish)
        return
    if name=='tasset':
        for i in range(3):
            y=-.237+i*.061
            def plate(t,u):
                a=(u-.5)*2.3
                return (.134-i*.002-.009*t)*cos(a),y+t*.073+.016*(1-cos(a)),.109*sin(a)
            grid([0,.14,1],14 if fine else 7,plate,steel,1,False)
            if fine:
                rim([plate(0,u/12) for u in range(13)],.004,polish)
                for u in [.14,.86]: stud(*plate(.37,u),latten,.006)
        return
    rows={
       'bracer':[(-.164,.063),(-.14,.069),(-.054,.078),(.049,.086),(.067,.08)],
       'vambrace':[(-.169,.063),(-.156,.068),(-.058,.078),(.054,.088),(.085,.081)],
       'couter':[(.048,.085),(.063,.094),(.103,.105),(.137,.097),(.171,.083)],
       'poleyn':[(-.52,.09),(-.482,.097),(-.44,.106),(-.396,.098),(-.368,.087)],
       'greave':[(-.766,.068),(-.713,.069),(-.633,.083),(-.562,.091),(-.501,.086)]
    }[name]
    metal=name!='bracer'
    loft([(y,0,d,.965*d) for y,d in rows],iron if metal else '68412b',n,int(metal))
    for y,d in [rows[0],rows[-1]]:
        loft([(y-.007,0,d+.005,d+.003),(y+.009,0,d+.005,d+.003)],polish if metal else hide,n,int(metal))
        if fine:
            for a in [-.55,.55]: stud((d+.005)*cos(a),y,(d+.003)*sin(a))
    if fine and metal:
        rim([(d+.002,y,0) for y,d in rows],.003,polish)

kits=[
    ('open','brig','belt','spauld','vambrace','couter'),
    ('kettle','plate','steel','spauld','bracer'),
    ('cap','jack','belt','bracer'),
    ('visor','plate','steel','pauld','rerebrace','vambrace','couter','gauntlet','tasset','poleyn','greave'),
    ('rider','light','belt','bracer'),
    ('captain','plate','steel','pauld','rerebrace','vambrace','couter','gauntlet','tasset','poleyn','greave')]
names=['Shield','Pike','Archer','Lancer','Horsebow','Captain']
for fine in (False,True):
    master=bpy.data.collections.new('Near' if fine else 'Field')
    scene.collection.children.link(master)
    master.hide_viewport=master.hide_render=not fine
    originals={}
    for k,kit in enumerate(kits):
        collection=bpy.data.collections.new(names[k]+str(int(fine)))
        master.children.link(collection)
        for index,name in enumerate(kit+('mail',)):
            if name not in originals:
                verts,faces,colours=[],[],[]
                if name=='mail': collar()
                elif index==0: helmet(name)
                elif index==1: torso(name)
                elif index==2: waist(name)
                else: limb(name)
                obj=save(name+str(int(fine)))
                originals[name]=obj
            else:
                obj=originals[name].copy()
                collection.objects.link(obj)
            obj.location.y=(k-2.5)*1.04
            if index>2 and name!='mail':
                off=.121 if name in ('tasset','poleyn','greave') else .245
                twin=obj.copy()
                collection.objects.link(twin)
                obj.location.y+=off
                twin.location.y-=off
                if name=='gauntlet': obj.scale.y=-1
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out,'armour.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out,'armour.glb'),use_visible=True,export_vertex_color='ACTIVE')
with open(os.path.join(out,'armour-data.js'),'w',encoding='utf8') as f:
    f.write('// Generated by build-armour.py. Each kit begins with helmet, chest and waist.\nexport const kits = '+json.dumps(kits,indent=2)+'\nexport default '+json.dumps(data,indent=2)+'\n')
