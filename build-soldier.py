"""Blender 5.3 --background --factory-startup --python-exit-code 1 --python build-soldier.py
Original fitted field clothing. Dimensions in metres, +X forward, Y up in game.
Edit the loft profiles here to regenerate both editable meshes and runtime LODs.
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

def head(fine,style):
    skin=['c88e6e','b57957','d59e7d'][style]
    hair=['412b21','281e19','754529'][style]
    loft([(.435,-.01,.088,.086),(.53,.0,.067,.067),(.62,.004,.063,.062),(.67,.01,.074,.068)],'976043',14)
    # chin, mandible, zygomatic arch, temples and cranial vault
    skull=[(.543,.073,.009,.015),(.55,.063,.038,.038),(.567,.044,.065,.056),
           (.592,.024,.084,.069),(.615,.013,.093,.074),(.646,.009,.096,.081),
           (.675,.01,.093,.078),(.702,.009,.099,.078),(.734,.005,.101,.081),
           (.76,0,.091,.076),(.792,-.005,.068,.057),(.809,-.007,.009,.009)]
    def face(y,a):
        _,x,w,d=section(skull,y)
        z=d*sin(a)*(1+(.05*style-.035)*g(y-.59,.046))
        x+=w*cos(a)
        if cos(a)>0:
            q=abs(z)
            x+=.009*g(q-.045,.024)*g(y-.643,.019)
            x-=.012*g(q-.034,.023)*g(y-.669,.014)
            x+=.008*g(q-.032,.028)*g(y-.688,.009)
            x+=(.027+.002*style)*g(q,.011)*g(y-.644,.041)
            x+=.017*g(q,.014)*g(y-.627,.011)+.012*g(q-.014,.008)*g(y-.622,.008)
            x+=.005*g(q,.027)*g(y-.595,.012)+.003*g(q,.021)*g(y-.592,.004)+.002*g(q,.02)*g(y-.6,.004)-.004*g(q,.022)*g(y-.578,.005)
            x+=.005*g(q,.023)*g(y-.563,.011)
            x-=.003*g(q-.022-(.619-y)*.36,.004)*g(y-.604,.021)
        return x,y,z
    def tone(y,a):
        x,_,z=face(y,a)
        q=abs(z)
        c=mix(skin,'a55042',.32*g(y-.636,.018)*max(cos(a),0))
        shade=1-.34*g(y-.67,.012)*g(q-.034,.027)-.25*g(y-.616,.005)*g(q,.022)
        beard=.608+.053*(1-cos(a))-.016*g(q,.029)
        f=min(1,max(0,(beard-y+.002*sin(a*43))/.011))
        c=mix(c,hair,f*[.23,.96,.8][style])
        if cos(a)>0:
            lip=y-.596+.002*(q/.024)**2
            c=mix(c,'a25749',g(lip,.006)*g(q,.021))
            c=mix(c,'542c25',g(lip,.0017)*g(q,.024))
            shade-=.12*g(y-.651,.005)*g(q-.034,.017)
            shade-=.09*g(y-.681,.006)*g(q-.034,.025)
            shade-=.08*g(y-.708-.003*cos(a*9),.0018)*g(q,.052)
            shade-=.12*g(q-.023-(.619-y)*.41,.003)*g(y-.605,.015)
        return tint(c,shade*(.99+.01*sin(a*61+y*158)))
    heights=sorted([.543+.266*i/62 for i in range(63)]+[.589,.592,.594,.595,.596,.597,.598,.601])
    grid(heights if fine else [r[0] for r in skull],80 if fine else 20,face,tone)
    for s in (-1,1):
        oval(.003,.65,s*.079,.017,.031,.011,skin)
        if fine:
            oval(.003,.651,s*.088,.011,.021,.003,'995a48')
            oval(.007,.646,s*.09,.006,.009,.003,skin)
            # exposed sclera bounded by upper and lower lid arcs
            def lid(t,upper):
                u=2*t-1
                return (.093-.008*u-.004*u*u,.667+.0005*u+upper*(1-u*u),s*(.034+.016*t*2-.016))
            grid([-.0036,.005][::s],13,lambda r,t:lid(t,r),'bda694',closed=False)
            oval(.094,.667,s*.033,.002,.0046,.0053,'49392b')
            oval(.096,.667,s*.033,.001,.0028,.0028,'211a15')
            for r,c in [(.005,'502e20'),(-.004,'a56349')]:
                cord([lid(i/10,r) for i in range(11)],.0016,c)
            cord([(face(.686,s*a)[0],.682+.006*sin(a*4)-.002*cos(a*5),s*.078*sin(a)) for a in [.16,.29,.42,.56,.69,.81]],.0028,hair)
            oval(.124,.62,s*.012,.004,.0024,.004,'542f25')
            if style:
                cord([(.117,.61,s*.003),(.115,.608,s*.012),(.109,.602,s*.022),(.103,.594,s*.026)],.005,hair)
        else:
            oval(.095,.67,s*.032,.005,.005,.014,'472e24',n=6)
    # layered nape and sideburns, shaped around the ears
    def locks(t,a):
        q=cos(a)
        y=.61+.115*max(q,0)+.019*q+.011*sin(13*a+style)+.005*sin(29*a)
        h=y+(.805-y)*t
        _,x,w,d=section(skull,h)
        r=.009+.003*cos(27*a+3*t)+.003*sin(11*a)
        return x+(w+r)*q,h,(d+r)*sin(a)
    grid([0,.13,.42,.76,1],64 if fine else 18,locks,lambda r,a:tint(hair,.92+.19*cos(27*a+3*r)))

def cap(fine,steel):
    n=36 if fine else 14
    if steel:
        def shell(r,a):
            y,x,w,d=r
            return x+w*cos(a),y-.086*(1-cos(a))*.5*g(y-.716,.049),d*sin(a)
        grid([(.71,-.009,.113,.088),(.71,-.029,.168,.108),(.715,-.028,.17,.11),(.724,-.018,.146,.104),(.74,-.009,.13,.102),(.776,-.01,.11,.092),(.81,-.01,.082,.069),(.832,-.014,.034,.031),(.838,-.014,.002,.002)],n,shell,'849097',1)
        if fine:
            cord([shell((.712,-.029,.169,.109),tau*i/n) for i in range(n+1)],.0035,'454347',1)
            for i in range(12):
                oval(*shell((.733,-.014,.14,.104),i*tau/12),.004,.004,.004,'bea574',1,n=6)
    else:
        loft([(.707,0,.112,.09),(.72,-.003,.119,.094),(.752,-.01,.122,.097),(.79,-.024,.11,.093),(.811,-.048,.067,.065),(.818,-.07,.001,.001)],'563b30',n,2)
        loft([(.704,.003,.116,.094),(.709,.003,.12,.098),(.736,-.003,.126,.101),(.74,-.003,.12,.097)],'544337',n)

def doublet(fine):
    n=64 if fine else 20
    # Close the hips under the short doublet, including when the legs straddle a saddle.
    loft([(-.104,0,.02,.05),(-.083,0,.097,.152),(-.039,0,.115,.194),(.036,0,.121,.179)],'51483f',n//2)
    rows=[(-.087,0,.178,.246),(-.076,0,.175,.244),(-.048,0,.164,.231),(-.02,0,.154,.217),
          (.055,.002,.127,.174),(.127,.004,.124,.164),(.19,.005,.132,.174),
          (.28,.006,.146,.204),(.355,.006,.15,.219),(.423,0,.136,.25),
          (.463,-.006,.12,.229),(.496,-.01,.108,.169),(.519,-.01,.087,.093)]
    def padded(y,a):
        _,x,w,d=section(rows,y)
        ripple=.004*cos(22*a+.9*y)+.002*sin(15*a+13*y)
        ripple+=.007*sin(84*y+5*cos(a)+sin(5*a))*g(y-.132,.061)
        ripple+=.008*sin(19*a+3*y)*g(y+.08,.067)
        return x+(w+ripple)*cos(a),y,(d+ripple)*sin(a)
    grid([-.087+.606*i/38 for i in range(39)] if fine else [r[0] for r in rows],n,padded,'832f27',2)
    loft([(.46,-.01,.107,.117),(.505,-.004,.099,.101),(.542,0,.09,.091),(.546,0,.082,.082)],'483832',n//2)
    loft([(.539,.001,.084,.083),(.553,.002,.082,.081),(.555,.002,.072,.074)],'c0ac87',n//2)
    loft([(.033,0,.145,.193),(.039,0,.149,.195),(.086,0,.142,.186),(.092,0,.138,.182)],'462c21',n//2)
    cord([(.153,.04,-.035),(.153,.086,-.035),(.153,.086,.035),(.153,.04,.035),(.153,.04,-.035)],.006,'b79557',1)
    if fine:
        for a in [-.09,.09]:
            cord([padded(.094+i*.013,a) for i in range(33)],.003,'513629')
        for j in range(12):
            x,y,z=padded(.119+.034*j,0)
            oval(x+.004,y,0,.007,.007,.007,'aa8b59',1,n=8)
        for y in [-.081,.044,.08]:
            if y<0:
                cord([padded(y,i*tau/n) for i in range(n+1)],.004,'513629')
            else:
                cord([((.148-.149*(y-.044))*cos(i*tau/n),y,(.194-.19*(y-.044))*sin(i*tau/n)) for i in range(n+1)],.002,'855a38')
        for j in range(8):
            a=.41+j*.23
            oval(.148*cos(a),.062,.194*sin(a),.005,.005,.005,'a08860',1,n=6)

def glove(side,fine):
    # Closed around the origin of the existing grip socket.
    n=10 if fine else 6
    oval(-.023,0,side*.022,.045,.065,.038,'56382a',n=n)
    oval(-.008,0,side*.042,.042,.056,.021,'603e2a',n=n)
    for i in range(4):
        y=.031*i-.045
        x=.032-.003*(i-2)**2
        oval(x,y,side*.022,.028,.017,.035,'724b35',n=n)
        oval(x+.007,y,-side*.01,.02,.016,.028,'623e28',n=n)
        if fine:
            oval(.021,y,-side*.032,.023,.015,.014,'492e22',n=n)
            cord([(-.018,y,side*.059),(.006,y,side*.063),(.029,y,side*.05)],.0017,'957456')
    oval(-.018,.038,-side*.031,.032,.026,.022,'5d3928',n=n)
    oval(.009,.022,-side*.045,.032,.019,.019,'78523a',n=n)

def limb(name,fine):
    n=16 if fine else 9
    if name=='upper' or name=='lower':
        top=name=='upper'
        rows=([(-.233,0,.005,.005),(-.16,0,.063,.057),(0,0,.092,.084),(.24,0,.084,.078),(.58,0,.079,.076),(.89,0,.067,.068),(1.07,0,.058,.059),(1.16,0,.01,.01)]
          if top else [(-.19,0,.009,.009),(-.09,0,.058,.058),(.14,0,.073,.068),(.38,0,.067,.062),(.73,0,.052,.05),(.91,0,.046,.045),(1,0,.04,.04)])
        if fine:
            rows=[section(rows,rows[0][0]+(rows[-1][0]-rows[0][0])*j/22) for j in range(23)]
        loft(rows,'832f27',n,2,lambda y,a:.003*sin(11*a+y*3)+.006*sin(32*y+sin(3*a)+2*cos(a))*g(y-(.86 if top else .18),.26))
        if fine and top:
            for y in (.29,.32):
                cord([((.082+.003*sin(11*i*tau/n+y*3))*cos(i*tau/n),y,(.077+.003*sin(11*i*tau/n+y*3))*sin(i*tau/n)) for i in range(n+1)],.003,'5a382a')
        if not top:
            loft([(.76,0,.053,.055),(.8,0,.055,.056),(.91,0,.05,.05),(.94,0,.047,.047)],'503425',n)
            loft([(.94,0,.046,.046),(.981,0,.045,.045)],'bca682',n)
    elif name=='thigh':
        loft([(-.482,0,.012,.011),(-.45,.005,.063,.064),(-.408,.008,.077,.074),(-.33,.008,.079,.076),(-.21,.009,.095,.092),(-.105,0,.098,.091),(-.028,-.006,.093,.075),(.017,-.009,.077,.059),(.044,0,.015,.01)],'51483f',n,0,lambda y,a:.004*sin(76*y+2*sin(a*2)))
    elif name=='shin':
        loft([(-.418,0,.045,.046),(-.312,0,.044,.044),(-.24,-.005,.055,.055),(-.157,-.018,.074,.067),(-.106,-.012,.073,.069),(-.056,0,.063,.061),(.012,0,.069,.067),(.056,0,.018,.018)],'51483f',n)
        loft([(-.414,0,.054,.056),(-.38,0,.059,.056),(-.346,0,.055,.055),(-.33,0,.062,.06),(-.316,0,.061,.059)],'503527',n)
    else:
        loft([(-.082,.067,.001,.001),(-.082,.067,.133,.051),(-.072,.067,.14,.057),(-.063,.067,.14,.058)],'291e17',n)
        loft([(-.064,.066,.139,.057),(-.049,.066,.138,.059),(-.027,.058,.128,.057),(-.019,.028,.096,.056),(.013,0,.065,.056),(.059,0,.057,.055)],'543727',n)
        loft([(.02,0,.065,.057),(.039,0,.064,.058),(.04,0,.048,.044)],'36231a',n)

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

for fine in (False,True):
    collection=bpy.data.collections.new('Near' if fine else 'Field')
    scene.collection.children.link(collection)
    collection.hide_viewport=collection.hide_render=not fine
    variants=bpy.data.collections.new('Alternate heads and cap '+collection.name)
    scene.collection.children.link(variants)
    variants.hide_viewport=variants.hide_render=True
    for name in ['head0','head1','head2','sallet','hood','doublet','upper','lower','thigh','shin','shoe','left','right']:
        verts,faces,colours=[],[],[]
        if name.startswith('head'): head(fine,int(name[-1]))
        elif name in ('sallet','hood'): cap(fine,name=='sallet')
        elif name=='doublet': doublet(fine)
        elif name in ('left','right'): glove(1 if name=='right' else -1,fine)
        else: limb(name,fine)
        if name.startswith('head'):
            colours=[(*c[:3],3) for c in colours]
        obj=save(name+str(int(fine)))
        if name in ('head1','head2','hood'):
            collection.objects.unlink(obj)
            variants.objects.link(obj)
        if name in ('left','right'):
            obj.location=(0,.245 if name=='left' else -.245,-.19)
        if name in ('upper','lower','thigh','shin','shoe'):
            obj.location.y=.245 if name in ('upper','lower') else .121
            obj.location.z={'upper':.412,'lower':.11,'thigh':0,'shin':-.424,'shoe':-.79}[name]
            if name in ('upper','lower'):
                obj.rotation_euler.x=pi
                obj.scale.z=.30
            twin=obj.copy()
            collection.objects.link(twin)
            twin.location.y*=-1
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out,'soldier.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out,'soldier.glb'),use_visible=True,export_vertex_color='ACTIVE')
with open(os.path.join(out,'soldier-data.js'),'w',encoding='utf8') as f:
    f.write('// Generated by build-soldier.py. Local rest meshes for the synchronous renderer.\nexport default '+json.dumps(data,indent=2)+'\n')
