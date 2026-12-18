"""Background Blender 5.3. Bind the near meshes in a new file. Units are metres, X forward, Z up."""
import bpy, sys, json, hashlib
from math import pi, tau, sin, cos, sqrt, atan2, acos, hypot
from mathutils import Vector as V, Matrix as M
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'horse-motion'))
from surface import coat
out=root/'horse-motion'
work=root/'.work/horse-v3'
work.mkdir(parents=True,exist_ok=True)
source=root/'warhorse.blend'
assert bpy.app.background
bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.render.fps=60
period=60
scene.frame_start,scene.frame_end=0,period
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
    if a==b:return {a:1}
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
for j in range(4):
    bone('Mane'+str(j),neck[j],neck[j+1],'Neck'+str(j))
bone('Jaw',(1.121,0,2.047),(1.388,0,1.741),'Head')
for s,d in [('L',1),('R',-1)]:
    bone('Ear'+s,(1.035,.087*d,2.237),(1.07,.144*d,2.427),'Head')
    bone('Bit'+s,(1.353,.135*d,1.798),(1.388,.135*d,1.798),'Head')
    bone('Iron'+s,(-.105,.295*d,1.55),(.124,.459*d,1.105),'Saddle')
def segments(front):
    return (.365,.373,.378,.151) if front else (.387,.397,.385,.151)
def heights(front):
    lengths=segments(front)
    result=[1.211 if front else 1.177]
    for l in lengths:result.append(result[-1]-l)
    return result
for k in offsets:
    x,y=(.693 if k[0]=='F' else -.797),(.232 if k[1]=='L' else -.232)
    front=k[0]=='F'
    bone('Girdle'+k,(x+(-.18 if front else .04),y,1.57),(x,y,heights(front)[0]),'Chest' if front else 'Pelvis')
    hs=heights(front)
    nodes=[(x,y,h) for h in hs+[hs[4]-.136]]
    parent='Girdle'+k
    for name,a,b in zip(['Upper','Elbow' if front else 'Stifle','Carpus' if front else 'Hock','Fetlock','Hoof'],nodes,nodes[1:]):
        bone(name+k,a,b,parent)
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

def chain(names,values,x):
    for i,(l,h) in enumerate(zip(values,values[1:])):
        if x<=h:return blend(names[i],names[i+1],smooth((x-l)/(h-l)))
    return {names[-1]:1}

def body_weights(v,name,index):
    x,y,z=v
    side='L' if y>0 else 'R'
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
    if name=='hair1' and x<1:
        return chain(['Mane0','Mane1','Mane2','Mane3'],[1.55,1.76,1.94,2.1],z)
    if z>2.27 and x>.96 and abs(y)>.057:
        return blend('Head','Ear'+side,smooth((z-2.27)/.054))
    if x>1.28 and z<1.8:return blend('Head','Jaw',smooth((1.8-z)/.065)*.56)
    # Skull and blaze are separate from the remeshed trunk in Blender V2.
    if name=='body1':return {'Head':1}
    if z>1.46 and x>.16 and name!='strap':
        row=chain(['Chest','Neck0','Neck1','Neck2','Neck3','Head'],
                  [1.46,1.61,1.81,1.99,2.12,2.24],z)
        w=smooth((.56-x)/.26)*smooth((1.79-z)/.14)*smooth((z-1.46)/.16)
        return {**{n:f*(1-w) for n,f in row.items()},'Withers':w}
    row=chain(['Pelvis','Lumbar','Barrel','Chest'],[-.71,-.39,-.12,.53],x)
    return row

def skin(v):
    x,y,z=v
    f=x>0
    k=('F' if f else 'H')+('L' if y>0 else 'R')
    h,mid,carpus,fet,toe=heights(f)
    proximal='Upper'+k
    lower=('Carpus' if f else 'Hock')+k
    long=('Elbow' if f else 'Stifle')+k
    if z<.742:
        return chain(['Hoof'+k,'Fetlock'+k,lower,lower,long],
                     [toe,toe+.076,fet+.057,carpus-.058,carpus+.058],z)
    # Suppress cross-body influence along the groin and at the girth.
    body=body_weights(v,'Coat',0)
    outside=smooth((abs(y)-.035)/.153)
    attachment=smooth((abs(x)-(.27 if f else .36))/.24)
    influence=attachment*outside*smooth((1.494-z)/.46)
    if z<.91:influence+=(1-influence)*smooth((.91-z)/.129)*attachment
    if influence<1e-5:return body
    limb=chain([long,proximal,'Girdle'+k],[mid-.097,mid+.096,h+.093],z)
    w={n:t*influence for n,t in limb.items()}
    w.update({n:t*(1-influence) for n,t in body.items()})
    return w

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
coat(bpy.data.objects['body1'],skull,heights)
parts=[]
for obj in list(scene.objects):
    if obj==rig:continue
    name=obj.name.split('.')[0]
    if name not in ('Coat','body1','hair1','saddle1','bridle1','stirrup','hoof','Preview leather'):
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
        if name=='Coat':weights=skin(v.co)
        elif name=='hoof':
            k=('F' if x>0 else 'H')+('L' if y>0 else 'R')
            weights={'Hoof'+k:1}
            v.co+=bones['Hoof'+k][0]-V((.59 if x>0 else -.59,.201 if y>0 else -.201,.138))
        else:
            weights=body_weights(v.co,name,v.index)
            if name=='saddle1':
                if x>.39 and z<1.46:
                    v.co.x+=.027*smooth((x-.68)/.17)
                    v.co.y+=(1 if y>0 else -1)*.042*smooth((x-.39)/.23)*smooth(abs(y)/.18)
                # Clearance for the near and far thighs under the cloth.
                spread=smooth((1.46-z)/.33)*smooth((abs(y)-.19)/.123)
                v.co.y+=(1 if y>0 else -1)*spread*(.102*smooth((-x-.14)/.29)+.041*smooth((x-.21)/.16))
                v.co.z+=.066*spread*smooth((-x-.18)/.29)
            if name=='Preview leather':
                # The two loose ends terminate on the pommel for riderless previews.
                j=(v.index%42)//6
                if j==6:v.co+=V((.232,0,-.067))
                if j==5:v.co+=V((.04,0,-.047))
                if j==4:v.co+=V((0,.032 if y>0 else -.032,-.09))
        weights={n:w for n,w in weights.items() if w>0}
        assert abs(sum(weights.values())-1)<1e-5 and len(weights)<=4,(v.co,weights)
        for n,w in weights.items():
            if w<=0:continue
            if n not in groups:groups[n]=obj.vertex_groups.new(name=n)
            groups[n].add([v.index],w,'REPLACE')
    obj.data.update()
    obj.modifiers.new('Horse skin','ARMATURE').object=rig
    parts.append(obj)

def cubic(t,keys):
    for (a,x,dx),(b,y,dy) in zip(keys,keys[1:]):
        if t<=b:
            v=(t-a)/(b-a)
            return x+(y-x)*smooth(v)+(b-a)*v*(1-v)*((1-v)*dx-v*dy)
    return keys[-1][1]

def stride(k,phase):
    front=k[0]=='F'
    contact=support[0 if front else 1]
    if gait=='Idle':return (.075 if front else -.135),0,0,0,0,0,0
    t=(phase-offsets[k])%1
    half=distance*contact/2
    shift=(.081+.038*drive if front else -.131-.037*drive)+(.043 if k[1]=='R' else -.035)*drive
    sweep=sin(tau*(t-.13))
    if t<contact:
        # Linear support in actor space cancels forward travel exactly.
        return shift+half-distance*t,0,0,0,sin(pi*t/contact)**2,sweep,0
    u=(t-contact)/(1-contact)
    v=-distance*(1-contact)
    x=cubic(u,[(0,-half,v),(.134,-half-(.085 if front else .245),0),(.54,.036 if front else -.094,2.78),
               (.88,half+(.15 if front else .088),0),(1,half,v)])
    z=cubic(u,[(0,0,0),(.185,.216 if front else .184,1.22),(.435,.382 if front else .32,0),
               (.752,.198 if front else .145,-1.09),(.94,.021,-.64),(1,0,0)])
    fold=sin(pi*clamp(u/.84))**1.6
    roll=sin(pi*clamp(u/.81))**1.55
    if not front:
        # Continue the push behind the hip before drawing the hock under it.
        x-=.156*sin(pi*clamp(u/.57))**2
        roll+=.265*sin(pi*clamp(u/.45))**2
    if gait in ('Walk','Trot'):
        x=cubic(u,[(0,-half,v),(.10,-half-.036,0),(.9,half+.036,0),(1,half,v)])
    return x+shift,z*lift,fold*lift,roll*lift,0,sweep,u

def place(m,n,a,b):
    h,t,_=bones[n]
    diff=b-a
    q=(t-h).rotation_difference(diff).to_matrix().to_4x4()
    assert abs(diff.length-(t-h).length)<.00001,(n,diff.length)
    m[n]=T(a)@q@T(-h)

def angle(x):return acos(min(1,max(-1,x)))

def solve_limb(upper,hoof,front,pastern,bend,guide):
    sign=1 if front else -1
    fet=hoof+V((-.151*sin(pastern),0,.151*cos(pastern)))
    a,b,c,_=segments(front)
    dx,dz=fet.x-upper.x,upper.z-fet.z
    length=(fet-upper).length
    maxbend=angle(((length-a)**2-b*b-c*c)/(2*b*c))
    bend=min(maxbend*.97,bend)
    chord=sqrt(b*b+c*c+2*b*c*cos(bend))
    axis=atan2(dx,dz)
    first=axis-sign*angle((length*length+a*a-chord*chord)/(2*length*a))
    # Limit the upper limb's swing about the shoulder/hip. Otherwise folding
    # the carpus can drive the elbow back up through the rib cage.
    planar=hypot(dx,dz)
    reach=angle((length*length+a*a-(b+c)**2)/(2*planar*a))
    if guide is not None:first=guide
    first=max(axis-reach+.003,min(axis+reach-.003,max(-1.02,min(.91,first))))
    mid=upper+V((a*sin(first),0,-a*cos(first)))
    line=fet-mid
    along=(line.length_squared+b*b-c*c)/(2*line.length)
    across=V((-line.z,0,line.x)).normalized()
    wrist=mid+line.normalized()*along+sign*across*sqrt(max(0,b*b-along*along))
    return mid,wrist,fet,atan2(fet.x-wrist.x,wrist.z-fet.z)

def run(phase,guide=None):
    p=tau*phase
    # Suspension peaks between the last fore lift and the next hind plant.
    heave=.061*cos(p+.58)+.021*cos(2*p+1.22)-.017
    pitch=.068*sin(p-2.03)
    if gait=='Idle':heave,pitch=.007*sin(p),.006*cos(p)
    if gait=='Walk':heave,pitch=.017*sin(2*p-.41),.024*cos(2*p)
    if gait=='Trot':heave,pitch=.039*cos(2*p+.41),.012*sin(p)
    if gait=='Canter':heave,pitch=.048*cos(p+.7)+.01*cos(2*p+1.2),.051*sin(p-1.87)
    base=T((0,.017*(1-drive)*sin(p),heave))@pivot((0,0,1.26),Y(pitch)@X((.011+.008*drive)*sin(p-.7)))
    m={'Root':I,'Barrel':base,'Saddle':base}
    m['Lumbar']=base@pivot(bones['Lumbar'][0],Y(motion*.032*sin(p+.56)))
    m['Pelvis']=m['Lumbar']@pivot(bones['Pelvis'][0],Y(.11*(1-drive)+motion*.079*sin(p+.78))@Z(motion*.043*sin(p-.65)))
    m['Chest']=base@pivot(bones['Chest'][0],Y(motion*.038*cos(p+.13)))
    m['Withers']=m['Chest']@pivot(bones['Withers'][0],Y(.022*cos(p)))
    parent=m['Chest']
    for j in range(4):
        n='Neck'+str(j)
        parent=m[n]=parent@pivot(bones[n][0],Y(.015+.077*drive+motion*.045*sin(p-1.55-j*.26)))
        m['Mane'+str(j)]=parent@pivot(neck[j],Y(.089*motion*sin(p-2.22-j*.48))@X(.06*motion*cos(p-j*.69)))
    m['Head']=parent@pivot(neck[-1],Y(-.05-.13*drive-motion*.094*sin(p-2.77))@Z(.022*sin(p-.12)))
    m['Jaw']=m['Head']@pivot(bones['Jaw'][0],Y(.018+.012*sin(p)))
    for s,d in [('L',1),('R',-1)]:
        for name,r in [('Ear',Y(-.32+.085*sin(p+.86*d))),('Iron',Y(.18+.145*sin(p+.44*d)))]:
            n=name+s
            m[n]=m[bones[n][2]]@pivot(bones[n][0],r)
    parent=m['Pelvis']
    for j in range(5):
        n='Tail'+str(j)
        parent=m[n]=parent@pivot(tail[j],Y((.07+.37*drive if not j else .066*drive)+.087*motion*sin(p-1.05-j*.62))@X(.047*sin(p-j*.74)))
    for k in offsets:
        front=k[0]=='F'
        x,z,fold,roll,load,sweep,u=stride(k,phase)
        h=bones['Upper'+k][0]
        body=m['Chest' if front else 'Pelvis']
        if front:
            slide=-.132*motion*sweep
            dip=(.051*motion+.033*(gait=='Trot'))*max(0,cos(tau*(phase-offsets[k]-support[0])))**4
            m['Girdle'+k]=body@T((slide,0,-dip))@pivot(h,Y(.31*motion*sweep))
        else:
            m['Girdle'+k]=body
        upper=m['Girdle'+k]@h
        hoof=V(((.59 if front else -.59)+x,.201 if h.y>0 else -.201,.138+z))
        # Angle from the downward vertical. Keep the coronet following
        # the short pastern through breakover and recovery.
        rest=.38 if front else .29
        pastern=rest+(.22 if front else .14)*load-(1.56 if front else 1.06)*roll
        bend=(.113+2.18*fold+.42*lift*sin(pi*clamp(u/.42))**2 if front else .73-.11*drive+.95*fold)+.09*load
        # Fit the pastern relative to the cannon, including at late stance.
        # Re-solve for the same planted hoof and keep all bone lengths fixed.
        desired=pastern
        aim=guide[k] if guide else None
        for _ in range(14):
            mid,wrist,fet,cannon=solve_limb(upper,hoof,front,pastern,bend,aim)
            pastern=.4*pastern+.6*min(cannon+.435,max(cannon-.456,desired))
        mid,wrist,fet,_=solve_limb(upper,hoof,front,pastern,bend,aim)
        toe=(rest-pastern)*(.85 if front else .9)*smooth(clamp(u/.21))*smooth(clamp((1-u)/.25))
        m['Hoof'+k]=T(hoof)@Y(toe)@T(-bones['Hoof'+k][0])
        place(m,'Upper'+k,upper,mid)
        place(m,('Elbow' if front else 'Stifle')+k,mid,wrist)
        place(m,('Carpus' if front else 'Hock')+k,wrist,fet)
        place(m,'Fetlock'+k,fet,hoof)
    return m





# Stride (m), stance ratios, phases HL HR FL FR, lift, extension, axial motion.
gaits={
 'Idle':(0,(1,1),(0,0,0,0),0,0,.18),
 'Walk':(1.48,(.625,.635),(0,.5,.25,.75),.30,.18,.39),
 'Trot':(2.19,(.429,.429),(0,.5,.5,0),.53,.43,.52),
 'Canter':(3.07,(.298,.30),(0,.274,.274,.531),.8,.78,.79),
 'Gallop':(3.81,(.265,.258),(0,.145,.366,.527),1,1,1)}
rig.animation_data_create()
actions={}
for gait,(distance,support,times,lift,drive,motion) in gaits.items():
    print('Bake',gait,flush=True)
    offsets=dict(zip(offsets,times))
    action=bpy.data.actions.new(gait)
    action.use_fake_user=True
    actions[gait]=action
    rig.animation_data.action=action
    # Smooth proximal swing cyclically, then solve again with locked hoof targets.
    poses=[run(i/period) for i in range(period)]
    guides=[{} for _ in poses]
    for k in offsets:
        n='Upper'+k
        directions=[m[n].to_3x3()@V((0,0,-1)) for m in poses]
        angles=[atan2(d.x,-d.z) for d in directions]
        for i,g in enumerate(guides):
            g[k]=sum((6-abs(j))*angles[(i+j)%period] for j in range(-5,6))/36
    poses=[run(i/period,g) for i,g in enumerate(guides)]
    previous={}
    for i in range(period+1):
        mats=poses[i%period]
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
    for k,f in offsets.items():action.pose_markers.new(k).frame=round(period*f)
rig.animation_data.action=actions['Gallop']
scene.frame_set(0)
bpy.context.view_layer.update()
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.shading.color_type='VERTEX'
        view.region_3d.view_distance=4.85
        view.region_3d.view_location=(0,0,1.15)
        view.region_3d.view_rotation=V((-1.1,5,-.32)).to_track_quat('-Z','Y')

bpy.ops.export_scene.gltf(filepath=str(out/'horse.glb'),export_format='GLB',export_animations=True,
    export_animation_mode='ACTIONS',export_force_sampling=True,export_skins=True,
    export_vertex_color='ACTIVE',export_frame_range=True,export_optimize_animation_size=True)
# Reuse the same rest matrices and clips with a second, lighter field mesh.
bpy.ops.object.select_all(action='DESELECT')
field=[]
for obj in parts:
    if obj.name.startswith(('Preview','stirrup')):continue
    low=obj.copy()
    low.data=obj.data.copy()
    scene.collection.objects.link(low)
    low.select_set(True)
    field.append(low)
    bpy.context.view_layer.objects.active=low
    mod=low.modifiers.new('Field','DECIMATE')
    mod.ratio=.29 if obj.name=='Coat' else .16
    bpy.ops.object.modifier_move_to_index(modifier=mod.name,index=0)
    bpy.ops.object.modifier_apply(modifier=mod.name)
rig.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=str(out/'field.glb'),export_format='GLB',export_animations=False,
    export_skins=True,use_selection=True,export_vertex_color='ACTIVE')
for obj in field:bpy.data.objects.remove(obj,do_unlink=True)
from controls import authoring
authoring(rig,actions,period,work)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'horse.blend'),compress=True)
