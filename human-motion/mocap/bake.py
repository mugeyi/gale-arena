"""Blender background batch. Source files and legacy actions stay untouched."""
import bpy,sys,json,math
from pathlib import Path
from mathutils import Vector as V, Matrix as M, Quaternion as Q
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from source import read,base,np
from transfer import torso,shoulder,carry,slash
diagnostic=base/'.work/chain'
diagnostic.mkdir(parents=True,exist_ok=True)
armed='--bare' not in sys.argv
# Common target stride for distance-driven blends across the two takes.
STRIDE=1.53
assert bpy.app.background
bpy.ops.wm.open_mainfile(filepath=str(out.parent/'v4/company.blend'),load_ui=False)
rig=bpy.data.objects['Company']
scene=bpy.context.scene
scene.render.fps=120
scene.render.fps_base=120*.0083333
scene.frame_start=0
rig.animation_data_clear()
for action in list(bpy.data.actions): bpy.data.actions.remove(action)
rig.animation_data_create()
bones=rig.data.bones
rest={b.name:b.matrix_local.copy() for b in bones}
h={b.name:b.head_local.copy() for b in bones}
T=M.Translation
def turn(a,axis='Z'):return M.Rotation(float(a),3,axis)
def smooth(t):
    t=max(0,min(1,t));return t*t*(3-2*t)
def rot(q):return q.to_matrix() if isinstance(q,Q) else q
def solve(a,b,pole,l,r):
    axis=(b-a).normalized()
    d=min((b-a).length,l+r-.002)
    u=(d*d+l*l-r*r)/(2*d)
    mid=a+axis*u+(pole-axis*pole.dot(axis)).normalized()*math.sqrt(max(0,l*l-u*u))
    return mid,a+axis*d
def align(v,arm=False):
    down=V((0,0,-1));via=V((1,0,0)) if arm else down
    return (via.rotation_difference(v)@down.rotation_difference(via)).to_matrix()
def build(c):
    P,R,dt=read(c['id'])
    start=c['start']-1
    N=c['end']-c['start']
    assert 0<start and start+N<len(P['Hips']) and abs(dt-scene.render.fps_base/120)<1e-8
    cut='contact' in c
    travel=P['Hips'][start+N]-P['Hips'][start]
    C=turn(-c.get('heading',math.atan2(travel[1],travel[0])))
    stride=math.hypot(*travel[:2])
    run=c['name']=='CMURun'
    # Source kinematics for the synchronized inspection rig, prior to loop correction.
    if not armed:
        rows=[]
        for i in range(N+1):
            k=start+i
            origin=P['Hips'][start].copy()
            if not cut:origin+=travel*(i/N)
            origin[2]=.04
            rows.append({n:list(C@V(p[k]-origin)) for n,p in P.items()})
        (diagnostic/(c['name']+'.json')).write_text(json.dumps(rows))
    # Crossfade both sides of the boundary using adjacent real samples.
    def sample(i,correction=None):
        j=start+i
        other=j; w=0
        if not cut and min(i,N-i)<10:
            other=j+N if i<10 else j-N
            w=.5*smooth(1-min(i,N-i)/10)
        def relative(n):
            a=P[n]-P['Hips']
            return C@V(a[j]*(1-w)+a[other]*w)
        def delta(n):
            # Include all intermediate joints, including the zero-length hips.
            def q(k):return (C@M(R[n][k]@R[n][0].T)).to_quaternion()
            return q(j).slerp(q(other),w)
        def drift(k):
            raw=P['Hips'][k]-P['Hips'][start]
            if not cut:raw=raw-travel*((k-start)/N)
            return C@V(raw)
        shift=drift(j).lerp(drift(other),w)
        shift.z=P['Hips'][j,2]*(1-w)+P['Hips'][other,2]*w-.063
        if not cut:shift.z-=.071 if run else .044
        if cut:shift+=V((-.074,.067,-.048))
        else:shift.y-=.01
        m={'Root':M.Identity(4)}
        def put(n,q,p=None):
            if p is None:p=m[bones[n].parent.name]@h[n]
            m[n]=T(p)@rot(q).to_4x4()@T(-h[n])
        swing=(relative('RightHand')-relative('LeftHand')).x
        unloaded=shift.copy()
        torso_pose=torso(delta('Hips'),delta,shift,j+1,run,cut,armed,swing)
        hip=torso_pose['Pelvis']
        for n,q in torso_pose.items():put(n,q,shift if n=='Pelvis' else None)
        legs=[]
        for s,d,prefix in [('L',1,'Left'),('R',-1,'Right')]:
            def n(k):return k+'.'+s
            def pt(k):return relative(prefix+k)
            def angle(k):return delta(prefix+k)
            # Reconstruct ankle pitch from the calibrated foot and toe.
            fq=angle('Foot'); toe=angle('ToeBase')
            foot=fq.slerp(toe,.12)
            ankle=shift+pt('Foot')-pt('UpLeg')+hip@h[n('Thigh')]
            sole=min((foot@V((x,0,-.082))).z for x in [-.074,.174])
            if not cut:
                phase=((j+1-c['right'])/N+(.5 if d==1 else 0))%1
                duty=c['stance']
                u=phase-1 if phase>.83 else phase
                lock=smooth((u+.12)/.12)*smooth((duty+.12-u)/.12)
                pivot=.174 if (foot@V((1,0,0))).z<0 else -.074
                # Limit overshoot before heel strike and after toe release.
                phase_x=u if 0<=u<=duty else (max(u,-.01) if u<0 else min(u,duty+.015))
                x=STRIDE*(duty*.48-phase_x)+pivot-(foot@V((pivot,0,-.082))).x
                ankle.y-=(foot@V((pivot,0,-.082))).y*lock
                sidepoint=.098*d-(foot@V((pivot,0,-.082))).y
                ankle.x+=lock*(x-ankle.x)
                ankle.y+=lock*(sidepoint-ankle.y)
                # The stride correction must release the toe before opposite
                # heel strike. Do not lower the airborne ankle with the hip.
                clearance=.003
                if run:
                    away=smooth((phase-duty)/.115)*smooth((1-phase)/.115)
                    clearance+=away*.058
                ankle.z=max(-sole+clearance,(ankle.z+(.065 if run else .017))*(1-lock)+(-sole+.003)*lock)
            else:
                ankle.y+=.045*d
                # Use the recorded foot on the ground as a pivot for the lunge.
                ankle-=shift-unloaded
                ankle.z=.004-sole
            a=m['Pelvis']@h[n('Thigh')]
            pole=angle('UpLeg')@V((1,0,0))+(pt('Leg')-pt('UpLeg'))*.52
            legs.append((s,a,ankle,pole,foot,toe))
            chest=torso_pose['Thorax']
            arm,fore,wrist=pt('Arm'),pt('ForeArm'),pt('Hand')
            clav=shoulder(chest,arm,fore,d,armed,cut,j+1)
            put(n('Scapula'),chest.slerp(clav,.42))
            put(n('Clavicle'),clav)
            a=m[n('Clavicle')]@h[n('Upper')]
            if not armed:
                elbow=a+(fore-arm).normalized()*.311
                end=elbow+(wrist-fore).normalized()*.318
                grip=angle('Hand')@turn(d*math.pi/2).to_quaternion()
            elif cut:
                goal,grip=slash(j+1,d,wrist)
                pole=(fore-arm)*1.7+V((-.31,.29*d,-.37))
                elbow,end=solve(a,shift+goal,pole,.311,.318)
            else:
                k=start+(i-5)%N
                previous=C@V(P[prefix+'Hand'][k]-P['Hips'][k])
                hand=(angle('Hand')@V((1,0,0))).z
                u,v,grip=carry(chest,arm,fore,wrist,hand,previous,d,run)
                elbow=a+u*.311
                end=elbow+v*.318
            put(n('Upper'),align(elbow-a))
            put(n('Forearm'),align(end-elbow,True))
            m[n('Wrist')]=m[n('Forearm')]
            put(n('Hand'),grip)
            # Distribute axial rotation through the existing sleeve weights.
            twist=(fore-arm).normalized().cross((wrist-fore).normalized()).z
            put(n('Biceps'),m[n('Upper')].to_quaternion()@turn(.29*twist).to_quaternion())
            put(n('Radius'),m[n('Forearm')].to_quaternion()@turn(.39*twist).to_quaternion())
            for finger in range(1,5):
                for seg in range(1,4):
                    b=n('Finger%d.%d'%(finger,seg))
                    put(b,m[bones[b].parent.name].to_quaternion()@turn(-d*.04).to_quaternion())
        # Lower the entire pelvis before solving both legs to avoid clipping
        # the reachable sphere at heel strike. Never change the link lengths.
        drop=max([0]+[a.z-e.z-math.sqrt(max(.25,.814**2-(a.x-e.x)**2-(a.y-e.y)**2))
                    for _,a,e,_,_,_ in legs])
        if correction is None:return drop
        drop=correction
        for name in m:
            if name!='Root':m[name].translation-=V((0,0,drop))
        for s,a,ankle,pole,foot,toe in legs:
            a.z-=drop
            knee,end=solve(a,ankle,pole,.438,.389)
            put(n('Thigh'),align(knee-a))
            put(n('Calf'),align(end-knee))
            m[n('Ankle')]=m[n('Calf')]
            put(n('Foot'),foot)
            put(n('Toe'),foot.slerp(toe,.7))
        for b in bones:
            if b.name not in m:m[b.name]=m[b.parent.name]
        return m
    action=bpy.data.actions.new(c['name'])
    action.use_fake_user=True
    rig.animation_data.action=action
    # A smooth upper envelope anticipates reach limits, avoiding a one-frame
    # straight knee when support switches from one leg to the other.
    drops=np.array([sample(i) for i in range(N if not cut else N+1)])
    last={}
    for i in range(N+1):
        dist=np.abs(np.arange(len(drops))-i)
        if not cut:dist=np.minimum(dist,N-dist)
        drop=.006*np.log(np.exp((drops-.00042*dist**2)/.006).sum())
        pose=sample(i,float(drop))
        for b in rig.pose.bones:
            n=b.name
            parent=pose[b.parent.name] if b.parent else M.Identity(4)
            local=rest[n].inverted()@parent.inverted()@pose[n]@rest[n]
            q=local.to_quaternion()
            if n in last and q.dot(last[n])<0:q.negate()
            last[n]=q.copy()
            b.rotation_quaternion=q
            b.location=local.translation if n=='Pelvis' else (0,0,0)
            b.keyframe_insert(data_path='rotation_quaternion',frame=i,group=n)
            if n=='Pelvis':b.keyframe_insert(data_path='location',frame=i,group=n)
    print(c['name'],N,dt*N,stride)
    return dict(**c,duration=N*dt,stride=stride)
rows=[build(c) for c in json.loads((out/'clips.json').read_text(encoding='utf-8-sig'))]
for row in rows:
    row['phase']=(row.get('right',row.get('contact'))-row['start'])/(row['end']-row['start'])
profile={'stride':STRIDE,'clips':{r['name']:r for r in rows}}
if armed:(base/'mocap-timing.js').write_text('// Generated by human-motion/mocap/bake.py\nexport const timing = '+json.dumps(profile,indent=2)+'\n',newline='\n')
scene.frame_end=max(c['end']-c['start'] for c in rows)
bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.data.objects:
    if obj.parent_type=='BONE':
        obj.hide_set(obj.name not in ['Dao','Shield'])
        obj.hide_render=obj.hide_get()
    if obj==rig or (obj.type=='MESH' and obj.find_armature()==rig and obj.parent_type!='BONE'):
        obj.hide_set(False);obj.select_set(True)
bpy.context.view_layer.objects.active=rig
scene.frame_set(next(r['contact']-r['start'] for r in rows if 'contact' in r))
# Blender 5.3 glTF uses the reciprocal base when sampling actions.
scene.render.fps_base=1/(120*.0083333)
bpy.ops.export_scene.gltf(filepath=str(out/'sword.glb' if armed else diagnostic/'bare.glb'),export_format='GLB',use_selection=True,
    export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
    export_skins=True,export_vertex_color='ACTIVE',export_frame_range=True,export_optimize_animation_size=True)
scene.render.fps_base=120*.0083333
bpy.context.preferences.filepaths.save_version=0
if armed:bpy.ops.wm.save_as_mainfile(filepath=str(out/'sword.blend'),compress=True)
