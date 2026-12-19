"""Blender 5.3. --game builds the multi-role work file, omitting Power."""
import bpy,sys,math,json,hashlib
from pathlib import Path
from mathutils import Matrix as M,Vector as V
assert bpy.app.background
base=Path(__file__).resolve().parents[2]
game='--game' in sys.argv
out=base/('.work/mix/live' if game else '.work/mix')
out.mkdir(exist_ok=True,parents=True)
args=[a for a in sys.argv[sys.argv.index('--')+1:] if a not in ('--game','--trace')] if '--' in sys.argv else []
src=Path(args[0]) if args else Path.home()/'Downloads'
clips={}
meta={}
C=M.Rotation(math.pi/2,3,'Z')
inputs={n:'Sword And Shield '+f for n,f in zip(['Walk','Run','Cross','Down','Block'],['Walk','Run','Slash','Slash (1)','Impact'])}
if game:
    inputs.update(Guard='Sword And Shield Idle',Hit='Sword And Shield Impact (1)',Pike='Bayonet Stab',
                  BowWalk='Standing Walk Forward',BowIdle='Standing Idle 01',
                  Nock='Standing Draw Arrow',Loose='Standing Aim Recoil',GreatDown='Great Sword Slash',
                  GreatLow='Great Sword Slash (1)',GreatIdle='Great Sword Idle',GreatWalk='Great Sword Walk',
                  GreatRun='Great Sword Run')
else:inputs['Power']='Sword And Shield Slash (2)'
for name,file in inputs.items():
    f=src/(file+'.fbx')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.fps=60
    bpy.ops.import_scene.fbx(filepath=str(f))
    obj=next(x for x in sc.objects if x.type=='ARMATURE')
    first,last=map(round,obj.animation_data.action.frame_range)
    assert sc.render.fps==60 and first==1
    bones={b.name.split(':')[-1]:b for b in obj.pose.bones}
    inv={n:(obj.matrix_world@b.bone.matrix_local).to_quaternion().inverted() for n,b in bones.items()}
    rows=[]
    for i in range(first,last+1):
        sc.frame_set(i)
        P={n:C@(obj.matrix_world@b.head) for n,b in bones.items()}
        Q={n:(C@((obj.matrix_world@b.matrix).to_quaternion()@inv[n]).to_matrix()@C.transposed()).to_quaternion() for n,b in bones.items()}
        rows.append((P,Q))
        if '--trace' in sys.argv and i%10==1:
            def fmt(v):return ' '.join('%+.2f'%x for x in v)
            print(name,i,fmt(P['RightHand']-P['Hips']),fmt(Q['RightHand']@V((1,0,0))),fmt(Q['LeftHand']@V((0,0,1))),fmt(P['RightFoot']))
    clips[name]=rows
    if name=='Pike':clips[name]=rows[14:121]
    meta[name]=dict(file=f.name,sha256=hashlib.sha256(f.read_bytes()).hexdigest(),frames=last)
assert len(set(m['sha256'] for m in meta.values()))==len(inputs)
if game:
    # C uses the same take as the shield runner with an independent upper-body solve.
    clips['BowRun']=clips['Run']
    meta['BowRun']=dict(meta['Run'],variant='archer-c')

bpy.ops.wm.open_mainfile(filepath=str(base/'human-motion/v4/company.blend'),load_ui=False)
rig=bpy.data.objects['Company']
scene=bpy.context.scene
scene.render.fps=60
scene.render.fps_base=1
scene.frame_start=0
rig.animation_data_clear()
for action in list(bpy.data.actions): bpy.data.actions.remove(action)
rig.animation_data_create()
bones=rig.data.bones
rest={b.name:b.matrix_local.copy() for b in bones}
h={b.name:b.head_local.copy() for b in bones}
T=M.Translation
X,Y,Z=map(V,[(1,0,0),(0,1,0),(0,0,1)])
def frame(x,z):
    y=z.cross(x).normalized()
    return M((y.cross(z).normalized(),y,z.normalized())).transposed().to_quaternion()
def build(name,rows):
    action=bpy.data.actions.new('Mix'+name)
    action.use_fake_user=True
    rig.animation_data.action=action
    last={}
    N=len(rows)-1
    scale=.827/(.1+0.85)
    move=name.endswith(('Walk','Run'))
    start=rows[0][0]['Hips'].copy()
    start.z=0
    travel=rows[-1][0]['Hips']-rows[0][0]['Hips']
    meta[name]['travel']=travel.x*scale
    if game and move:
        # Align heel contact, then fit all six takes to one distance clock.
        # Solve the knee only after computing the stance pivot.
        strike=dict(Walk=47,Run=33,BowWalk=54,BowRun=33,GreatWalk=61,GreatRun=26)[name]
        meta[name]['phase']=strike/N
    for i,(p,q) in enumerate(rows):
        if move and i==N:p,q=rows[0]
        origin=start+(travel*(i/N) if move and i<N else V())
        hip=(p['Hips']-origin)*scale+Z*(.909*-1+.009)
        if name=='BowRun':
            # Preserve recorded yaw and roll, unpitch torso and shoulders around pelvis.
            q=q.copy()
            for key in ['Hips','Spine','Spine1','Spine2','Neck','Head','LeftShoulder','RightShoulder','RightArm','RightForeArm','RightHand']:
                ang={'Hips':-.22,'Spine':-.32,'Spine1':-.39,'Spine2':-.42,'Head':-.10,'Neck':-.22}.get(key,-.42)
                q[key]=M.Rotation(ang,3,'Y').to_quaternion()@q[key]
        legs=[]
        for s,d,k in [('L',1,'Left'),('R',-1,'Right')]:
            foot=q[k+'Foot']
            ankle=(p[k+'Foot']-origin)*scale+Y*(.032*d)+Z*(.009-.909)
            if game and move:
                phase=((i-strike)/N+(.5 if d==1 else 0))%1
                duty=.34 if name.endswith('Run') else .55
                # Linear during support, cubic return through swing with C1 joins.
                u=max(0,(phase-duty)/(1-duty))
                ankle.x+=(1.66-travel.x*scale)*(duty/2-phase+u*u*(3-2*u))
                # Anchor the current ground pivot, crossfading through foot flat.
                phase=phase-1 if phase>.8 else phase
                def smooth(t):
                    t=max(0,min(1,t))
                    return t*t*(3-2*t)
                plant=smooth((phase+.09)/.115)*smooth((duty+.09-phase)/.115)
                flat_weight=smooth((phase-.015)/.09)*smooth((duty-.015-phase)/.13)
                foot=foot.slerp(M.Rotation(.045*d,3,'Z').to_quaternion(),flat_weight)
                pivot=-.074+.248*smooth((phase-.08)/.24)
                flat=V((pivot,0,-.082))
                anchor=V((1.66*(duty*.48-phase),.115*d,-.909))+flat-foot@flat
                ankle=ankle.lerp(anchor,plant)
            sole=min((foot@V((x,0,-.082))).z for x in [-.074,.174])
            gap=ankle.z+sole+.909
            ankle.z-=min(gap,max(0,.042-gap)*.5)
            offset=q['Hips']@h['Thigh.'+s]
            v=hip+offset-ankle
            hip.z-=max(0,v.z-math.sqrt(max(.03,.825**2-v.x*v.x-v.y*v.y)))
            legs.append((s,d,k,ankle,foot))
        m={'Root':M.Identity(4)}
        def put(n,r):
            pt=hip+Z*.909 if n=='Pelvis' else m[bones[n].parent.name]@h[n]
            m[n]=T(pt)@r.to_matrix().to_4x4()@T(-h[n])
        for n,k in zip('Pelvis Lumbar Spine Thorax Neck Atlas Head'.split(),'Hips Spine Spine1 Spine2 Neck Neck Head'.split()):put(n,q[k])
        for s,d,k,ankle,foot in legs:
            def setbone(n,r):put(n+'.'+s,r)
            shoulder=q[k+'Shoulder']
            lift=M.Identity(3).to_quaternion()
            if game and name=='Cross' and d<0:
                # The original backhand passes through the larger shield rim.
                # Raise the arm as a chain, keeping elbow flexion intact.
                clearing=math.exp(-((i-40)/6.6)**2)
                axis=(p['RightHand']-p['RightArm']).cross(Z).normalized()
                lift=M.Rotation(.64*clearing,3,axis).to_quaternion()
            setbone('Scapula',q['Spine2'].slerp(shoulder,.45))
            setbone('Clavicle',shoulder)
            for dst,src,aux in [('Upper','Arm','Biceps'),('Forearm','ForeArm','Radius')]:
                r=lift@q[k+src]@M.Rotation(d*math.pi/2,3,'X').to_quaternion()
                setbone(dst,r)
                setbone(aux,r)
            setbone('Wrist',r)
            hand=q[k+'Hand']
            # Thumb side defines the blade axis. Left knuckles define shield normal.
            grip=frame(hand@(-Y),hand@(X-.24*Y)) if d<0 else frame(hand@Z,hand@X)
            if name=='Pike':
                axis=(p['LeftHand']-p['RightHand']).normalized()
                grip=frame(-Z,V((max(.68,axis.x),axis.y*.48,axis.z*.58-.045)))
            elif name.startswith('Bow') or name in ('Nock','Loose'):
                if d>0:
                    # Cant the lower limb away from the thigh during carry.
                    carry=max(0,min(1,(.36-(p['LeftHand']-p['Hips']).z)/.38))
                    grip=frame(X,Z-Y*(.18+carry*.68)+hand@X*.12)
            elif d<0:
                if game and name=='Cross':
                    axis=(grip@Z).cross(Z).normalized()
                    grip=M.Rotation(.47*clearing,3,axis).to_quaternion()@grip
                # The existing curved dao extends farther than the source prop.
                # Soft clearance for its actual tip, in target metre coordinates.
                tip=grip@(V((0,0,1.19)) if name.startswith('Great') else V((.152,0,.933)))
                wrist=m['Wrist.R']@h['Hand.R']
                gap=wrist.z+tip.z-.032
                raise_by=.5*(math.hypot(gap,.044)-gap)
                if raise_by>.001:
                    flat=V((tip.x,tip.y,0)).normalized()
                    z=min(tip.length,tip.z+raise_by)
                    goal=flat*math.sqrt(max(0,tip.length_squared-z*z))+Z*z
                    grip=tip.rotation_difference(goal)@grip
            if name=='BowRun' and d>0:
                arm=m['Clavicle.L']@h['Upper.L']
                swing=p['LeftHand']-p['Hips']
                end=hip+Z*.909+V((.35+.36*swing.x,.392+.36*(swing.y-.28),.09+.34*swing.z))
                line=end-arm
                axis=line.normalized()
                span=min(.626,line.length)
                proj=(span**2+.311**2-.318**2)/(2*span)
                pole=V((-.74,.33,-1))
                mid=axis*proj+(pole-axis*pole.dot(axis)).normalized()*math.sqrt(max(0,.311**2-proj**2))
                for a,b,v in [('Upper','Biceps',mid),('Forearm','Radius',axis*span-mid)]:
                    old=m[a+'.L'].to_quaternion()
                    new=(old@(-Z)).rotation_difference(v.normalized())@old
                    setbone(a,new)
                    setbone(b,new)
                setbone('Wrist',new)
                grip=frame(X,Z*(1+.28*swing.z)-Y*.32+X*(.24+.44*swing.x))
            setbone('Hand',grip)
            a=m['Pelvis']@h['Thigh.'+s]-Z*.909
            line=ankle-a
            u=line.normalized()
            length=min(.8268,line.length)
            proj=(length**2+.438**2-.389**2)/(2*length)
            pole=q[k+'UpLeg']@X
            mid=u*proj+(pole-u*pole.dot(u)).normalized()*math.sqrt(max(0,.438**2-proj**2))
            for dst,v in [('Thigh',mid),('Calf',u*length-mid)]:
                rot=frame(v.cross(pole.cross(u)),-v)
                setbone(dst,rot)
                setbone('Quad' if dst=='Thigh' else 'Ankle',rot)
            setbone('Foot',foot)
            toe=q[k+'ToeBase']
            if game and move:toe=toe.slerp(foot,flat_weight)
            setbone('Toe',toe)
        for b in rig.pose.bones:
            n=b.name
            parent=m[b.parent.name] if b.parent else M.Identity(4)
            if n not in m:m[n]=parent
            local=rest[n].inverted()@parent.inverted()@m[n]@rest[n]
            r=local.to_quaternion()
            if n in last and r.dot(last[n])<0:r.negate()
            last[n]=r.copy()
            b.rotation_quaternion=r
            b.location=local.translation if n=='Pelvis' else (0,0,0)
            b.keyframe_insert(data_path='rotation_quaternion',frame=i,group=n)
            if n=='Pelvis':b.keyframe_insert(data_path='location',frame=i,group=n)
for name,rows in clips.items():build(name,rows)
if game:rig.animation_data.action=bpy.data.actions['MixGuard']
(out/'manifest.json').write_text(json.dumps(meta,indent=2))
scene.frame_end=max(len(rows) for rows in clips.values())-1
bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.data.objects:
    if obj.parent_type=='BONE':
        obj.hide_set(obj.name not in ['Dao','Shield'])
        obj.hide_render=obj.hide_get()
    if obj==rig or (obj.type=='MESH' and obj.find_armature()==rig and obj.parent_type!='BONE'):
        obj.hide_set(False);obj.select_set(True)
bpy.context.view_layer.objects.active=rig
scene.frame_set(9)
bpy.ops.export_scene.gltf(filepath=str(out/'mix.glb'),export_format='GLB',use_selection=True,
    export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
    export_skins=True,export_vertex_color='ACTIVE',export_frame_range=True,export_optimize_animation_size=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'mix.blend'),compress=True)
