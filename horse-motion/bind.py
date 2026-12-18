"""Background Blender 5.3. Bind the near meshes in a new file. Units are metres, X forward, Z up."""
import bpy, sys, json, hashlib
from math import pi, tau, sin, cos, sqrt, atan2, acos, hypot
from mathutils import Vector as V, Matrix as M
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out = root / '.work/horse-r2'
source = root / 'warhorse.blend'
sample = json.loads((out / 'input.json').read_text())
mode = sys.argv[-1]
assert mode in ('old','transfer','run') and bpy.app.background
assert hashlib.sha256(source.read_bytes()).hexdigest() == sample['hashes']['warhorse.blend']
bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.render.fps = sample['fps']
scene.frame_start, scene.frame_end = 0, len(sample['frames'])-1
period = 72
distance = sample['speed'] * period / scene.render.fps
T = M.Translation
I = M.Identity(4)
def X(a): return M.Rotation(a,4,'X')
def Y(a): return M.Rotation(a,4,'Y')
def Z(a): return M.Rotation(a,4,'Z')
def pivot(p,r): return T(p) @ r @ T(-V(p))
def clamp(x): return max(0,min(1,x))
def smooth(x):
    u = clamp(x)
    return u*u*(3-2*u)
def blend(a,b,f):
    f=clamp(f)
    return {a:1-f,b:f}

# Each limb has a separate touchdown. The right fore is the last to leave.
offsets = {'HL':0,'HR':.145,'FL':.366,'FR':.527}
bones = {}
def bone(n,h,t,p=None): bones[n]=(V(h),V(t),p)
bone('Root',(0,0,0),(.25,0,0))
bone('Barrel',(-.12,0,1.29),(.23,0,1.32),'Root')
bone('Lumbar',(-.12,0,1.29),(-.46,0,1.37),'Barrel')
bone('Pelvis',(-.46,0,1.37),(-.9,0,1.45),'Lumbar')
bone('Chest',(.23,0,1.32),(.51,0,1.39),'Barrel')
bone('Withers',(.34,0,1.44),(.42,0,1.64),'Chest')
bone('Saddle',(-.024,0,1.645),(.17,0,1.645),'Barrel')
neck=[(.51,0,1.39),(.604,0,1.63),(.725,0,1.825),(.851,0,1.995),(.99,0,2.11)]
tail=[(-.90,0,1.45),(-1.107,0,1.329),(-1.165,0,1.10),(-1.235,0,.858),(-1.296,0,.62),(-1.35,0,.32)]
for name,chain,parent in [('Neck',neck,'Chest'),('Tail',tail,'Pelvis')]:
    for j,(a,b) in enumerate(zip(chain,chain[1:])):
        bone(name+str(j),a,b,parent)
        parent=name+str(j)
bone('Head',neck[-1],(1.423,0,1.788),'Neck3')
bone('Jaw',(1.121,0,2.047),(1.388,0,1.741),'Head')
for s,d in [('L',1),('R',-1)]:
    bone('Ear'+s,(1.035,.087*d,2.237),(1.07,.144*d,2.427),'Head')
    bone('Bit'+s,(1.353,.135*d,1.798),(1.388,.135*d,1.798),'Head')
    bone('Iron'+s,(-.105,.295*d,1.55),(.124,.459*d,1.105),'Saddle')
def heights(front):
    lengths=(.355,.409,.451,.151) if front else (.397,.469,.426,.151)
    result=[1.31]
    for l in lengths:result.append(result[-1]-l)
    return result
sculpt=[1.31,.989,.698,.271,.138]
def rebind(z,front):
    h=heights(front)
    for i in range(4):
        if z>=sculpt[i+1] or i==3:
            return h[i]+(z-sculpt[i])*(h[i]-h[i+1])/(sculpt[i]-sculpt[i+1])
for k in offsets:
    x,y=(.59 if k[0]=='F' else -.59),(.201 if k[1]=='L' else -.201)
    front=k[0]=='F'
    bone('Girdle'+k,(x+(-.18 if front else .04),y,1.57),(x,y,1.31),'Chest' if front else 'Pelvis')
    hs=heights(front) if mode=='run' else sculpt
    nodes=[(x,y,h) for h in hs+[hs[4]-.136]]
    parent='Girdle'+k
    for name,a,b in zip(['Upper','Elbow' if front else 'Stifle','Carpus' if front else 'Hock','Fetlock','Hoof'],nodes,nodes[1:]):
        # Legacy scaled instances have independent world matrices. Avoid
        # propagating their non-uniform scale into a child's rotation.
        bone(name+k,a,b,parent if mode=='run' else 'Root')
        parent=name+k

bpy.ops.object.select_all(action='DESELECT')
arm=bpy.data.armatures.new('Warhorse')
rig=bpy.data.objects.new('JiangYi.Warhorse',arm)
scene.collection.objects.link(rig)
rig.select_set(True)
bpy.context.view_layer.objects.active=rig
arm.display_type='STICK'
bpy.ops.object.mode_set(mode='EDIT')
for n,(a,b,p) in bones.items():
    e=arm.edit_bones.new(n)
    e.head,e.tail=a,b
    if p:e.parent=arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
rest={b.name:b.matrix_local.copy() for b in arm.bones}

def legacy(v):
    x,_,z=v
    if x<-.8:return blend('Barrel','Tail0',smooth((-x-.91)/.21)*smooth((1.63-z)/.38))
    if z>1.86 and x>.76:
        return blend('Neck0','Head',1 if x>1.23 else smooth((x-.76)/.32)*smooth((z-1.86)/.14))
    if x>1.3 and z>1.65:return {'Head':1}
    return blend('Barrel','Neck0',smooth((x-.24)/.6)*smooth((z-1.31)/.56))

def chain(names,values,x):
    for i,(l,h) in enumerate(zip(values,values[1:])):
        if x<=h:return blend(names[i],names[i+1],smooth((x-l)/(h-l)))
    return {names[-1]:1}

def body_weights(v,name,index):
    x,y,z=v
    side='L' if y>0 else 'R'
    if mode=='old' and name in ('body1','saddle1','hair1','bridle1'):return legacy(v)
    if name=='Preview leather':
        if x>1.27:return {'Bit'+side:1}
        if x>.65:return {'Neck1':1}
        if z<1.57:return blend('Saddle','Iron'+side,smooth((1.55-z)/.44))
        return {'Saddle':1}
    if name.startswith('stirrup'):return {'Iron'+side:1}
    if name=='saddle1':
        if z<1.51 and (x>.36 or x<-.724):
            return body_weights(v,'strap',0)
        if x<-.54:return blend('Saddle','Pelvis',smooth((-x-.54)/.46)*.68)
        if x>.35:return blend('Saddle','Chest',smooth((x-.35)/.55))
        return {'Saddle':1}
    if name=='bridle1':
        if hypot(x-1.353,z-1.798)<.044:return {'Bit'+side:1}
        return {'Head':1}
    if name=='hair1' and x<0:
        return chain(['Tail4','Tail3','Tail2','Tail1','Tail0'],[.55,.85,1.09,1.31,1.48],z)
    if z>2.27 and x>.96 and abs(y)>.057:
        return blend('Head','Ear'+side,smooth((z-2.27)/.054))
    if x>1.28 and z<1.8:return blend('Head','Jaw',smooth((1.8-z)/.065)*.56)
    # Skull and blaze are separate from the remeshed trunk in Blender V2.
    if name=='body1' and index>=skull:return {'Head':1}
    if z>1.46 and x>.16 and name!='strap':
        row=chain(['Chest','Neck0','Neck1','Neck2','Neck3','Head'],
                  [1.46,1.61,1.81,1.99,2.12,2.24],z)
        w=smooth((.56-x)/.26)*smooth((1.79-z)/.14)*smooth((z-1.46)/.16)
        return {**{n:f*(1-w) for n,f in row.items()},'Withers':w}
    row=chain(['Pelvis','Lumbar','Barrel','Chest'],[-.71,-.39,-.12,.53],x)
    w=.58*smooth((abs(x)-.26)/.31)*smooth((abs(y)-.07)/.17)*smooth((1.55-z)/.26)
    return {**{n:f*(1-w) for n,f in row.items()},'Girdle'+('F' if x>0 else 'H')+side:w}

# Find the connected trunk without assuming a particular decimation count.
mesh=bpy.data.objects['body1'].data
adj=[[] for _ in mesh.vertices]
for e in mesh.edges:
    a,b=e.vertices
    adj[a].append(b)
    adj[b].append(a)
seen=set()
todo=[0]
while todo:
    i=todo.pop()
    if i not in seen:
        seen.add(i)
        todo.extend(adj[i])
skull=len(seen)
assert max(seen)==skull-1 and 1800<skull<3000,skull
parts=[]
for obj in list(scene.objects):
    if obj==rig:continue
    if obj.type!='MESH' or obj.name.endswith('0'):
        bpy.data.objects.remove(obj,do_unlink=True)
        continue
    obj.data=obj.data.copy()
    mat=obj.matrix_world.copy()
    obj.matrix_world=I.copy()
    obj.data.transform(mat)
    obj.parent=rig
    groups={}
    name=obj.name.split('.')[0]
    for v in obj.data.vertices:
        x,y,z=v.co
        if name in ('fore','hind','cannon','hoof'):
            k=('F' if x>0 else 'H')+('L' if y>0 else 'R')
            mid=('Elbow' if x>0 else 'Stifle')+k
            lower=('Carpus' if x>0 else 'Hock')+k
            if name=='hoof':weights={'Hoof'+k:1}
            elif mode=='old':weights={lower if name=='cannon' else 'Upper'+k:1}
            elif name=='cannon':
                if z>.6:weights=blend(lower,mid,.38*smooth((z-.612)/.15))
                else:weights=blend('Fetlock'+k,lower,smooth((z-.204)/.145))
            elif z<.8:weights=blend(lower,mid,smooth((z-.634)/.16))
            elif z>1.185:weights=blend('Upper'+k,'Girdle'+k,smooth((z-1.185)/.218))
            else:weights=blend(mid,'Upper'+k,smooth((z-.865)/.239))
            if mode=='run':
                v.co.z=z+heights(x>0)[4]-.138 if name=='hoof' else rebind(z,x>0)
        else:
            weights=body_weights(v.co,name,v.index)
            if name=='Preview leather':
                # The two loose ends terminate on the pommel for riderless previews.
                j=(v.index%42)//6
                if j==6:v.co+=V((.232,0,-.067))
                if j==5:v.co+=V((.04,0,-.047))
                if j==4:v.co+=V((0,.032 if y>0 else -.032,-.09))
        assert abs(sum(weights.values())-1)<1e-5 and len(weights)<=4
        for n,w in weights.items():
            if w<=0:continue
            if n not in groups:groups[n]=obj.vertex_groups.new(name=n)
            groups[n].add([v.index],w,'REPLACE')
    obj.data.update()
    obj.modifiers.new('Horse skin','ARMATURE').object=rig
    parts.append(obj)

def original(frame):
    def convert(seq):
        a=M([seq[j:j+4] for j in range(0,16,4)]).transposed()
        return X(pi/2)@a@X(-pi/2)
    barrel,neck0,head,tail0=map(convert,frame['body'])
    m={'Root':I,'Barrel':barrel,'Head':head,'Tail0':tail0}
    for i in range(4):m['Neck'+str(i)]=neck0
    for k,leg in frame['legs'].items():
        front=k[0]=='F'
        a=bones['Upper'+k][0]
        b=bones[('Carpus' if front else 'Hock')+k][0]
        c=bones['Hoof'+k][0]
        top=barrel@a
        mid=top+Y(-leg['upper'])@V((0,0,-.626*leg['scale']))
        hoof=V((c.x+leg['x'],c.y,.135+leg['lift']))
        def link(p,q,z,angle):
            return T(q)@Y(-angle)@M.Diagonal((1,1,z,1))@T(-p)
        m['Upper'+k]=m[('Elbow' if front else 'Stifle')+k]=link(a,top,.626*leg['scale']/.612,leg['upper'])
        m[('Carpus' if front else 'Hock')+k]=m['Fetlock'+k]=link(b,mid,.613*leg['scale']/.56,leg['lower'])
        m['Hoof'+k]=link(c,hoof,1,-.92*leg['lift'])
    return m

def cubic(t,keys):
    for (a,x,dx),(b,y,dy) in zip(keys,keys[1:]):
        if t<=b:
            v=(t-a)/(b-a)
            return x+(y-x)*smooth(v)+(b-a)*v*(1-v)*((1-v)*dx-v*dy)
    return keys[-1][1]

def stride(k,phase):
    front=k[0]=='F'
    contact=.265 if front else .258
    t=(phase-offsets[k])%1
    half=distance*contact/2
    shift=(.088 if front else -.05)+(.043 if k[1]=='R' else -.035)
    sweep=sin(tau*(t-.13))
    if t<contact:
        # Linear support in actor space cancels forward travel exactly.
        return shift+half-distance*t,0,0,0,sin(pi*t/contact)**2,sweep
    u=(t-contact)/(1-contact)
    v=-distance*(1-contact)
    x=cubic(u,[(0,-half,v),(.134,-half-(.103 if front else .175),0),(.54,-.025,2.78),
               (.88,half+(.15 if front else .088),0),(1,half,v)])
    z=cubic(u,[(0,0,0),(.185,.19,1.22),(.435,.474 if front else .355,0),
               (.752,.242 if front else .145,-1.09),(.94,.021,-.64),(1,0,0)])
    fold=sin(pi*clamp(u/.88))**1.6
    pitch=(.95 if front else .82)*fold-.18*sin(pi*clamp((u-.69)/.31))**2
    return x+shift,z,fold,pitch,0,sweep

def place(m,n,a,b):
    h,t,_=bones[n]
    diff=b-a
    q=(t-h).rotation_difference(diff).to_matrix().to_4x4()
    assert abs(diff.length-(t-h).length)<.00001,(n,diff.length)
    m[n]=T(a)@q@T(-h)

def angle(x):return acos(min(1,max(-1,x)))
def run(phase):
    p=tau*phase
    # Suspension peaks between the last fore lift and the next hind plant.
    heave=.061*cos(p+.58)+.021*cos(2*p+1.22)-.017
    pitch=.068*sin(p-2.03)
    base=T((0,0,heave))@pivot((0,0,1.26),Y(pitch)@X(.019*sin(p-.7)))
    m={'Root':I,'Barrel':base,'Saddle':base}
    m['Lumbar']=base@pivot(bones['Lumbar'][0],Y(.032*sin(p+.56)))
    m['Pelvis']=m['Lumbar']@pivot(bones['Pelvis'][0],Y(.079*sin(p+.78))@Z(.041*sin(p-.65)))
    m['Chest']=base@pivot(bones['Chest'][0],Y(.038*cos(p+.13)))
    m['Withers']=m['Chest']@pivot(bones['Withers'][0],Y(.022*cos(p)))
    parent=m['Chest']
    for j in range(4):
        n='Neck'+str(j)
        parent=m[n]=parent@pivot(bones[n][0],Y(.092+.045*sin(p-1.55-j*.26)))
    m['Head']=parent@pivot(neck[-1],Y(-.18-.094*sin(p-2.77))@Z(.022*sin(p-.12)))
    m['Jaw']=m['Head']@pivot(bones['Jaw'][0],Y(.018+.012*sin(p)))
    for s,d in [('L',1),('R',-1)]:
        for name,r in [('Ear',Y(-.32+.085*sin(p+.86*d))),('Iron',Y(.18+.145*sin(p+.44*d)))]:
            n=name+s
            m[n]=m[bones[n][2]]@pivot(bones[n][0],r)
    parent=m['Pelvis']
    for j in range(5):
        n='Tail'+str(j)
        parent=m[n]=parent@pivot(tail[j],Y((.44 if not j else .066)+.087*sin(p-1.05-j*.62))@X(.047*sin(p-j*.74)))
    for k in offsets:
        front=k[0]=='F'
        sign=1 if front else -1
        x,z,fold,toe,load,sweep=stride(k,phase)
        h=bones['Upper'+k][0]
        body=m['Chest' if front else 'Pelvis']
        # Slide shoulder and croup along the barrel in counterphase.
        upper=body@h+V((-(.098 if front else .085)*sweep,0,.022*fold-.026*load))
        upper.y=h.y
        m['Girdle'+k]=T(upper)@Y(.18*sweep)@T(-h)
        hoof=V((h.x+x,h.y,.138+z))
        m['Hoof'+k]=T(hoof)@Y(toe)@T(-bones['Hoof'+k][0])
        pastern=.33+.49*load-(1.24 if front else .76)*fold
        fet=hoof+V((-.151*sin(pastern),0,.151*cos(pastern)))
        # Fix carpal/tarsal fold, then solve from the limb root to the fetlock.
        # Front elbow folds back, stifle folds forward. No frame history.
        a,b,c=(.355,.409,.451) if front else (.397,.469,.426)
        dx,dz=fet.x-upper.x,upper.z-fet.z
        length=hypot(dx,dz)
        maxbend=angle(((length-a)**2-b*b-c*c)/(2*b*c))
        bend=min(maxbend*.98,(.24+1.93*fold if front else .87+.87*fold)+.13*load)
        chord=sqrt(b*b+c*c+2*b*c*cos(bend))
        axis=atan2(dx,dz)
        first=axis-sign*angle((length*length+a*a-chord*chord)/(2*length*a))
        second=axis+sign*(angle((length*length+chord*chord-a*a)/(2*length*chord))+
                          atan2(c*sin(bend),b+c*cos(bend)))
        mid=upper+V((a*sin(first),0,-a*cos(first)))
        wrist=mid+V((b*sin(second),0,-b*cos(second)))
        place(m,'Upper'+k,upper,mid)
        place(m,('Elbow' if front else 'Stifle')+k,mid,wrist)
        place(m,('Carpus' if front else 'Hock')+k,wrist,fet)
        place(m,'Fetlock'+k,fet,hoof)
    return m


previous={}
for i,frame in enumerate(sample['frames']):
    mats=run((i%period)/period) if mode=='run' else original(frame)
    for n,(_,_,p) in bones.items():
        if n not in mats:mats[n]=mats[p]
        local=mats[p].inverted()@mats[n] if p else mats[n]
        pos,q,sc=(rest[n].inverted()@local@rest[n]).decompose()
        if n in previous and previous[n].dot(q)<0:q.negate()
        previous[n]=q.copy()
        b=rig.pose.bones[n]
        b.location,b.rotation_quaternion,b.scale=pos,q,sc
        for channel in ['location','rotation_quaternion','scale']:
            b.keyframe_insert(data_path=channel,frame=i,group=n)
rig.animation_data.action.name='Warhorse.'+mode
for cycle in [0,1]:
    for k,f in offsets.items():scene.timeline_markers.new(k,frame=round(period*(cycle+f)))
scene.frame_set(0)
bpy.context.view_layer.update()
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.shading.color_type='VERTEX'
        view.region_3d.view_distance=4.85
        view.region_3d.view_location=(0,0,1.15)
        view.region_3d.view_rotation=V((-1.1,5,-.32)).to_track_quat('-Z','Y')
if mode=='run':bpy.ops.wm.save_as_mainfile(filepath=str(out/'warhorse-run.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(out/(mode+'.glb')),export_format='GLB',export_animations=True,
    export_force_sampling=True,export_skins=True,export_vertex_color='ACTIVE',export_frame_range=True)
print('OK',mode,len(bones),'bones',len(parts),'meshes',skull,'trunk vertices')
