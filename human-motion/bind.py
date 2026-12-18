"""Blender 5.3, background only. Build in .work without saving over soldier.blend."""
import bpy, json, sys, hashlib
from pathlib import Path
from math import sin, cos, pi, sqrt, radians
from mathutils import Matrix as M, Vector as V


base=Path(__file__).resolve().parents[1]
mode=sys.argv[-1]
out=base/('.work/motion3' if mode=='march' else '.work/human-r1')
company=mode=='company'
inputs={} if company else json.loads((out/'input.json').read_text(encoding='utf8'))
assert bpy.app.background and mode in ['old','transfer','cut','march','company']
assert company or hashlib.sha256((base/'soldier.blend').read_bytes()).hexdigest()==inputs['hashes']['soldier.blend']
bpy.ops.wm.open_mainfile(filepath=str(base/'soldier.blend'),load_ui=False)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.render.fps=120
scene.frame_start=0
scene.frame_end=30 if company else len(inputs['frames'])-1
T=M.Translation
I=M.Identity(4)
X=lambda a:M.Rotation(a,4,'X')
Y=lambda a:M.Rotation(a,4,'Y')
Z=lambda a:M.Rotation(a,4,'Z')
C=X(pi/2)
def game(seq):
    return C@M([seq[i:i+4] for i in range(0,16,4)]).transposed()@C.inverted()
def soft(x):
    u=max(0,min(x,1))
    return u*u*(3-2*u)
def pivot(p,r):
    return T(p)@r@T(-V(p))

# Positive X is forward, positive Y is the soldier's left. Pelvis at rest is the origin.
sides=[('L',1),('R',-1)]
spec={}
def bone(n,h,t,parent=None):
    spec[n]=(V(h),V(t),parent)
bone('Root',(0,0,-.87),(.18,0,-.87))
bone('Pelvis',(0,0,0),(0,0,.05),'Root')
parent='Pelvis'
for name,start,end in [('Lumbar',.05,.16),('Spine',.16,.29),('Thorax',.29,.43),
                       ('Neck',.43,.51),('Atlas',.51,.565),('Head',.565,.79)]:
    bone(name,(0,0,start),(0,0,end),parent)
    parent=name
for s,d in sides:
    def at(z):return (0,d*.245,z)
    bone('Scapula.'+s,(-.08,d*.06,.30),(-.06,d*.16,.404),'Thorax')
    bone('Clavicle.'+s,(0,d*.07,.412),at(.412),'Scapula.'+s)
    bone('Upper.'+s,at(.412),at(.101),'Clavicle.'+s)
    bone('Biceps.'+s,at(.26),at(.101),'Upper.'+s)
    bone('Forearm.'+s,at(.101),at(-.217),'Upper.'+s)
    bone('Radius.'+s,at(-.06),at(-.217),'Forearm.'+s)
    bone('Hand.'+s,at(-.217),(.065,d*.245,-.217),'Forearm.'+s)
    bone('Grip.'+s,at(-.217),at(-.117),'Hand.'+s)
    for j in range(4):
        z=-.217+.031*j-.045
        pts=[(-.007,.057),(.032,.022),(.039,-.01),(.021,-.043)]
        par='Hand.'+s
        for k in range(3):
            n=f'Finger{j+1}.{k+1}.{s}'
            bone(n,*[(x,d*(.245-y),z) for x,y in pts[k:k+2]],par)
            par=n
    bone('Thumb.1.'+s,(-.04,d*.255,-.17),(-.018,d*.276,-.179),'Hand.'+s)
    bone('Thumb.2.'+s,(-.018,d*.276,-.179),(.015,d*.29,-.20),'Thumb.1.'+s)
    def leg(z):return (0,d*.121,z)
    bone('Thigh.'+s,leg(0),leg(-.438),'Pelvis')
    bone('Quad.'+s,leg(-.22),leg(-.438),'Thigh.'+s)
    bone('Calf.'+s,leg(-.438),leg(-.827),'Thigh.'+s)
    bone('Foot.'+s,leg(-.827),(.135,d*.121,-.909),'Calf.'+s)
    bone('Toe.'+s,(.135,d*.121,-.909),(.205,d*.121,-.909),'Foot.'+s)
if company:
    for s,d in sides:
        for label,parent in [('Wrist','Forearm'),('Ankle','Calf')]:
            child=('Hand' if label=='Wrist' else 'Foot')+'.'+s
            h,t,_=spec.pop(child)
            bone(label+'.'+s,h,h+V((.032,0,0)),parent+'.'+s)
            bone(child,h,t,label+'.'+s)
        h=spec['Hand.'+s][0]
        bone('Weapon.'+s,h,h+V((0,0,.11)),'Hand.'+s)
    bone('Shield',(0,.245,-.217),(.10,.245,-.217),'Hand.L')
    bone('Sheath',(0,.213,.042),(-.18,.213,-.035),'Pelvis')
    bone('Quiver',(-.16,0,.28),(-.21,-.12,.61),'Thorax')
    ordered={}
    while len(ordered)<len(spec):
        for key,value in spec.items():
            if not value[2] or value[2] in ordered:ordered[key]=value
    spec=ordered
bpy.ops.object.select_all(action='DESELECT')
arm=bpy.data.armatures.new('Infantry')
rig=bpy.data.objects.new('JiangYi.Infantry',arm)
scene.collection.objects.link(rig)
rig.select_set(True)
bpy.context.view_layer.objects.active=rig
rig.show_in_front=False
arm.display_type='STICK'
bpy.ops.object.mode_set(mode='EDIT')
for n,(h,t,p) in spec.items():
    b=arm.edit_bones.new(n)
    b.head=h
    b.tail=t
    if p:b.parent=arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
rest={b.name:b.matrix_local.copy() for b in arm.bones}
# Neutralize display transforms and keep the original vertices, seams and pigment.
parts=[]
def bind(obj,mat,weights):
    obj.data=obj.data.copy()
    obj.matrix_world=I.copy()
    obj.data.transform(mat)
    groups={}
    for i,v in enumerate(obj.data.vertices):
        row=weights(v.co,i)
        assert abs(sum(row.values())-1)<1e-5 and len(row)<=4
        for k,w in row.items():
            if w<=0:continue
            if k not in groups:groups[k]=obj.vertex_groups.new(name=k)
            groups[k].add([i],w,'REPLACE')
    obj.parent=rig
    mod=obj.modifiers.new('Infantry skin','ARMATURE')
    mod.object=rig
    parts.append(obj)
def mix(a,b,w):return {a:1-w,b:w}
def torso(v,i):
    x,y,z=v
    if mode=='old':return mix('Pelvis','Thorax',soft((z-.02)/.32))
    if company and z<.02:
        return mix('Pelvis','Thigh.'+('L' if y>0 else 'R'),.63*soft((.025-z)/.12)*soft(abs(y)/.13))
    # The belt remains rigid. Shoulder fabric follows the collar, not the whole arm.
    if .033<=z<=.092 and x>.145:return {'Pelvis':1}
    for a,b,l,h in [('Pelvis','Lumbar',.09,.16),('Lumbar','Spine',.16,.27),
                    ('Spine','Thorax',.27,.37),('Thorax','Neck',.46,.54)]:
        if z<h:
            row=mix(a,b,soft((z-l)/(h-l)))
            s='L' if y>0 else 'R'
            w=soft((abs(y)-.112)/.121)*soft((z-.26)/.124)
            if w:
                row={k:q*(1-w) for k,q in row.items()}
                row['Clavicle.'+s]=w*.68
                row['Scapula.'+s]=w*.32
            return row
    return {'Neck':1}
bind(bpy.data.objects['doublet1'],I,torso)
for name in ['sallet1','head01']:
    bind(bpy.data.objects[name],I,lambda v,i:{'Head':1})
for s,d in sides:
    for key,n,length in [('upper','Upper',.311),('lower','Forearm',.318),('thigh','Thigh',1),
                         ('shin','Calf',1),('shoe','Foot',1),('left' if d>0 else 'right','Hand',1)]:
        if company and n not in ('Foot','Hand'):continue
        name=n+'.'+s
        obj=bpy.data.objects[key+'1'+('.001' if d<0 and n!='Hand' else '')]
        pos=spec[name][0]
        mat=T(pos)@(X(pi)@M.Diagonal((1,1,length,1)) if length!=1 else I)
        def influence(v,i):
            if mode=='old':return {name:1}
            along=pos.z-v.z
            if n=='Hand':
                # Each V1 finger consists of three 60-vertex ovals and an 18-vertex seam.
                if i<120:return {name:1}
                j,k=divmod(i-120,198)
                if j<4 and k<180:return {f'Finger{j+1}.{1+k//60}.{s}':1}
                if j==4:return {f'Thumb.{1+k//60}.{s}':1}
                return {name:1}
            if n=='Foot':return mix(name,'Toe.'+s,soft((v.x-.102)/.068))
            if n=='Calf':return mix(name,'Thigh.'+s,.27*soft((.041-along)/.08))
            tw={'Upper':'Biceps','Forearm':'Radius','Thigh':'Quad'}[n]+'.'+s
            w=soft((along/((.438 if n=='Thigh' else length))-.28)/.63)
            row=mix(name,tw,w)
            if n=='Upper':
                a=.45*soft((.061-along)/.106)
                row={k:q*(1-a) for k,q in row.items()}
                row['Clavicle.'+s]=a
            return row
        bind(obj,mat,influence)
    if company:continue
    g=inputs['gear']['gear01' if d<0 else 'gear0-1fine']
    mesh=bpy.data.meshes.new('Dao' if d<0 else 'Shield')
    mesh.from_pydata([C@V(g['p'][j:j+3]) for j in range(0,len(g['p']),3)],[],
                     [g['i'][j:j+3] for j in range(0,len(g['i']),3)])
    attr=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    for j,v in enumerate(attr.data):
        r,green,b=g['c'][3*j:3*j+3]
        v.color=(.36,.016,.012,1) if r>1.5 else (r,green,b-2 if b>1.5 else b,1)
    mesh.materials.append(parts[0].data.materials[0])
    obj=bpy.data.objects.new(mesh.name,mesh)
    scene.collection.objects.link(obj)
    bind(obj,T(spec['Hand.'+s][0]),lambda v,i:{'Grip.'+s:1})
if company:
    bind(bpy.data.objects['hood1'],I,lambda v,i:{'Head':1})
for obj in list(scene.objects):
    if obj not in parts and obj!=rig:bpy.data.objects.remove(obj,do_unlink=True)

def original(f):
    pelvis,chest,head,_=map(game,f['body'])
    m={'Root':I,'Pelvis':pelvis,'Thorax':chest,'Head':head,
       'Lumbar':pelvis.lerp(chest,.32),'Spine':pelvis.lerp(chest,.69),
       'Neck':chest.lerp(head,.28),'Atlas':chest.lerp(head,.74)}
    for i,(s,d) in enumerate(sides):
        for n,key,l in [('Upper','arm0',.311),('Forearm','arm1',.318),('Thigh','leg',1),
                        ('Calf','boot',1),('Foot','shoe',1),('Hand','fingers'+str(-d),1)]:
            name=n+'.'+s
            a=game(f[key][i if n!='Hand' else 0])
            if l!=1:a=a@M.Diagonal((1,1,1/l,1))@X(pi)
            m[name]=a@T(-spec[name][0])
        for n in ['Scapula','Clavicle']:m[n+'.'+s]=chest
    return m

def ik(a,b,pole,upper,lower):
    axis=b-a
    length=axis.length
    axis.normalize()
    b=a+axis*min(length,upper+lower-.002)
    length=(b-a).length
    u=(length**2+upper**2-lower**2)/(2*length)
    radial=(pole-axis*pole.dot(axis)).normalized()
    return a+axis*u+radial*sqrt(max(0,upper**2-u*u)),b

def align(n,start,end):
    h,t,_=spec[n]
    # The forearm crosses vertical. Use forward as its intermediate rest axis
    # to avoid the ambiguous 180-degree twist of a down-to-up shortest arc.
    axis=V((1,0,0)) if n.startswith('Forearm') else t-h
    q=axis.rotation_difference(end-start)@(t-h).rotation_difference(axis)
    return T(start)@q.to_matrix().to_4x4()@T(-h)

# Non-uniform cubic keys. Shoulder, heel, pelvis and edge have separate clocks.
def curve(t,keys):
    if len(keys[0])==2:keys=[(*row,0) for row in keys]
    if t<=keys[0][0]:return V(keys[0][1:])
    if t>=keys[-1][0]:return V(keys[-1][1:])
    for i in range(len(keys)-1):
        a,b=keys[i:i+2]
        if t>b[0]:continue
        prev=keys[max(0,i-1)]
        nex=keys[min(len(keys)-1,i+2)]
        span=b[0]-a[0]
        u=(t-a[0])/span
        left=(V(b[1:])-V(prev[1:]))*(span/(b[0]-prev[0])) if i else V(a[1:])*0
        right=(V(nex[1:])-V(a[1:]))*(span/(nex[0]-a[0])) if i+2<len(keys) else V(a[1:])*0
        return V(a[1:]).lerp(V(b[1:]),soft(u))+u*(1-u)*((1-u)*left-u*right)

def swing(t):
    m={'Root':I}
    # Sink on the rear leg before the right foot steps. Turn through the planted foot.
    x,y,z=curve(t,[(0,-.106,0,.802),(18,-.138,.018,.789),(31,-.177,.061,.718),
                    (41,-.095,.022,.748),(54,.056,-.047,.748),(65,.098,-.057,.693),
                    (84,.035,-.028,.739),(115,-.071,.012,.783),(144,-.106,0,.802)])
    def swivel(time):
        return curve(time,[(0,-12),(15,-15),(30,-43),(40,-23),(50,21),(58,36),
                           (70,31),(99,-6),(122,-16),(144,-12)])[0]
    h=radians(swivel(t+4))*.51
    chest=radians(swivel(t-2))*1.18
    lean,bank=map(radians,curve(t,[(0,5,0),(29,11,-7),(43,5,1),(59,21,9),
                                  (70,18,6),(105,6,-2),(144,5,0)]))
    m['Pelvis']=T((x,y,z))@Z(h)@Y(lean*.22)
    prev=m['Pelvis']
    for n,w in [('Lumbar',.24),('Spine',.62),('Thorax',1)]:
        r=Z(h+(chest-h)*w)@Y(lean*(.22+.78*w))@X(bank*w)
        p=spec[n][0]
        prev=m[n]=T(prev@p)@r@T(-p)
    for n,w in [('Neck',.4),('Atlas',.75),('Head',1)]:
        p=spec[n][0]
        r=Z(chest*(1-.87*w))@Y(lean*(1-.84*w)+.07*w)@X(bank*(1-w))
        prev=m[n]=T(prev@p)@r@T(-p)
    load=soft((t-8)/22)*(1-soft((t-32)/19))
    reach=soft((t-36)/20)*(1-soft((t-65)/28))
    step=soft((t-26)/22)
    back=soft((t-88)/31)
    for s,d in sides:
        def put(n,v):m[n+'.'+s]=v
        left=d==1
        root=m['Pelvis']@spec['Thigh.'+s][0]
        heel=radians(24)*soft((t-30)/23)*(1-soft((t-61)/25)) if left else 0
        shift=step-back
        up=.074*(sin(pi*step)+sin(pi*back))
        shoe=V((-.308 if left else .175+.235*shift, .196*d,.084+(0 if left else up)))
        yaw=.32 if left else -.16
        foot=T(shoe)@Z(yaw)@pivot((.135,0,-.082),Y(heel))
        knee,ankle=ik(root,foot.translation,V((1,.29*d,0)),.438,.389)
        put('Thigh',align('Thigh.'+s,root,knee))
        put('Calf',align('Calf.'+s,knee,ankle))
        foot.translation=ankle
        put('Foot',foot@T(-spec['Foot.'+s][0]))
        put('Toe',m['Foot.'+s]@pivot(spec['Toe.'+s][0],Y(-heel)))
        put('Quad',m['Thigh.'+s]@pivot(spec['Quad.'+s][0],Z(.13*d*reach)))
        pro=(.08*load-.21*reach) if left else (-.15*load+.24*reach)
        shrug=(.05*reach if left else .16*load+.075*reach)
        scap=m['Thorax']@pivot(spec['Scapula.'+s][0],Z(-d*pro*.45)@X(d*shrug*.36))
        clav=scap@pivot(spec['Clavicle.'+s][0],Z(-d*pro*.55)@X(d*shrug*.64))
        put('Scapula',scap)
        put('Clavicle',clav)
        shoulder=clav@spec['Upper.'+s][0]
        if left:
            target=curve(t,[(0,.29,.245,1.16),(30,.36,.23,1.25),(44,.31,.35,1.18),
                            (57,.09,.445,1.03),(71,.04,.418,.994),(97,.23,.36,1.14),(144,.29,.245,1.16)])
            grip=Z(.12+.71*reach)@Y(-.12-.17*load)@X(.08)
            pole=V((-.48,.83,-1.2))
        else:
            target=curve(t,[(0,.187,-.357,1.09),(14,.131,-.408,1.175),(29,-.245,-.487,1.493),
               (38,-.179,-.526,1.59),(46,.251,-.532,1.573),(54,.674,-.262,1.246),
               (62,.689,-.076,.942),(72,.53,-.082,.858),(88,.395,-.312,.95),
               (109,.241,-.417,1.181),(144,.187,-.357,1.09)])
            elev,az=map(radians,curve(t,[(0,75,-12),(17,92,-21),(33,144,-13),(42,125,-18),
                       (49,74,-16),(54,21,-3),(61,-21,12),(70,-32,16),(89,9,-16),
                       (113,72,-19),(144,75,-12)]))
            grip=Z(az)@Y(pi/2-elev)
            pole=V((-.42,-1,-.83+.29*load))
        elbow,wrist=ik(shoulder,target,pole,.311,.318)
        put('Upper',align('Upper.'+s,shoulder,elbow))
        put('Forearm',align('Forearm.'+s,elbow,wrist))
        for n,parent,angle in [('Biceps','Upper',.21*d*(load-reach)),('Radius','Forearm',d*(.36*reach-.29*load))]:
            put(n,m[parent+'.'+s]@pivot(spec[n+'.'+s][0],Z(angle)))
        hand=T(wrist)@grip@T(-spec['Hand.'+s][0])
        put('Hand',hand)
        for j in range(4):
            for k in range(3):
                n=f'Finger{j+1}.{k+1}.{s}'
                m[n]=m[spec[n][2]]@pivot(spec[n][0],Z(-d*.053*(load+reach)))
        for k in (1,2):
            n=f'Thumb.{k}.{s}'
            m[n]=m[spec[n][2]]@pivot(spec[n][0],Z(d*.048*(load+reach)))
    return m

if company:
    program=base/'human-motion/v4/company.py'
    exec(compile(program.read_text(encoding='utf-8-sig'),str(program),'exec'))
    sys.exit(0)
last={}
for i,f in enumerate(inputs['frames']):
    mats=swing(i) if mode=='cut' else original(f)
    for n,(_,_,p) in spec.items():
        if n not in mats:mats[n]=mats[p]
        rel=mats[p].inverted()@mats[n] if p else mats[n]
        delta=rest[n].inverted()@rel@rest[n]
        b=rig.pose.bones[n]
        pos,q,sc=delta.decompose()
        if n in last and last[n].dot(q)<0:q.negate()
        last[n]=q.copy()
        b.location=pos
        b.rotation_quaternion=q
        b.scale=sc
        for channel in ['location','rotation_quaternion','scale']:
            b.keyframe_insert(data_path=channel,frame=i,group=n)
rig.animation_data.action.name='Infantry.'+mode
markers=[(0,'Guard'),(30,'Load'),(43,'Drive'),(54,'Strike'),(69,'Brake'),(109,'Recover')]
if mode=='march':
    markers=[(i,'Plant '+str(j)) for i,f in enumerate(inputs['frames'])
             for j,on in enumerate(f['contact']) if on and (i==0 or not inputs['frames'][i-1]['contact'][j])]
for frame,name in markers:
    scene.timeline_markers.new(name,frame=frame)
scene.frame_set(0)
bpy.context.view_layer.update()
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.shading.color_type='VERTEX'
        area.spaces.active.region_3d.view_distance=3.3
        area.spaces.active.region_3d.view_location=(.25,0,1.17)
        area.spaces.active.region_3d.view_rotation=V((-1.7,4.45,-.36)).to_track_quat('-Z','Y')
        area.spaces.active.overlay.show_bones=True
if mode=='march':bpy.ops.wm.save_as_mainfile(filepath=str(out/'march.blend'),compress=True)
if mode=='cut':bpy.ops.wm.save_as_mainfile(filepath=str(out/'infantry.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(out/(mode+'.glb')),export_format='GLB',
    export_animations=True,export_force_sampling=True,export_skins=True,export_vertex_color='ACTIVE',
    export_frame_range=True, export_optimize_animation_size=True)
print('OK',mode,len(spec),'bones',len(parts),'meshes')
