"""Blender 5.3 background. Run arsenal/bake.py first. Outputs a candidate, never overwrites the live GLB."""
import bpy, math, json
from pathlib import Path
from mathutils import Vector as V, Quaternion as Q
here=Path(__file__).resolve().parent
base=here.parents[1]
assert bpy.app.background
bpy.ops.wm.open_mainfile(filepath=str(base/'.work/arsenal/arsenal.blend'),load_ui=False)
rig=bpy.data.objects['Company']
scene=bpy.context.scene
bones=rig.pose.bones
Z=V((0,0,1))
# Frame, rear palm centre in actor axes (front,left,up), yaw, elevation in radians.
# 120 fps source timeline. Kneeling and standing thrusts return to their own guard.
guard=(-.17,-.295,1.045,.116,.093)
low=(-.105,-.265,.528,.114,.36)
high=(-.128,-.272,1.495,.113,-.045)
paths={
7:[(0,*guard),(24,-.235,-.325,1.035,.11,.106),(46,-.27,-.312,1.01,.148,.095),
   (65,-.10,-.285,1.065,.178,.085),(80,.156,-.245,1.125,.182,.061),
   (101,.186,-.236,1.102,.17,.042),(141,-.067,-.278,1.083,.135,.067),(193,-.212,-.304,1.012,.093,.11),(275,*guard)],
8:[(0,*guard),(54,-.24,-.31,1.01,.12,.083),(85,-.285,-.32,.944,.1,.058),
   (108,-.063,-.30,.965,.115,.066),(130,.323,-.253,1.031,.117,.047),
   (138,.34,-.244,1.023,.11,.04),(169,-.056,-.29,1.014,.111,.074),(200,*guard)],
9:[(0,*guard),(56,-.254,-.32,1.108,.124,.126),(86,-.252,-.305,1.149,.168,.124),
   (115,.062,-.275,1.203,.175,.116),(130,.297,-.236,1.24,.147,.088),
   (140,.31,-.242,1.215,.14,.072),(172,-.066,-.31,1.132,.135,.116),(200,*guard)],
10:[(0,*low),(85,-.112,-.268,.539,.118,.353),(192,-.102,-.265,.522,.11,.367),(300,*low)],
11:[(0,*low),(22,-.143,-.275,.519,.115,.352),(42,-.037,-.26,.564,.122,.325),
    (60,.167,-.227,.661,.126,.283),(64,.173,-.225,.656,.12,.28),(75,*low)],
12:[(0,*high),(119,-.133,-.28,1.51,.11,-.052),(224,-.124,-.266,1.486,.117,-.041),(300,*high)],
13:[(0,*high),(19,-.196,-.3,1.464,.115,-.032),(41,-.042,-.269,1.496,.125,-.05),
    (55,.224,-.226,1.537,.118,-.086),(60,.229,-.221,1.526,.118,-.085),(75,*high)]}
def curve(keys,t):
    i=next(i for i in range(len(keys)-1) if t<=keys[i+1][0])
    a,b,c,d=[keys[min(len(keys)-1,max(0,j))] for j in range(i-1,i+3)]
    dt=c[0]-b[0];u=(t-b[0])/dt
    return [b[k]+(c[k]-b[k])*u*u*(3-2*u)+dt*u*(1-u)*(
        (1-u)*(c[k]-a[k])/(c[0]-a[0])-u*(d[k]-b[k])/(d[0]-b[0])) for k in range(1,6)]
def arm(side,goal,axis):
    upper,fore,hand=[bones[n+'.'+side] for n in ('Upper','Forearm','Hand')]
    origin=upper.head.copy()
    v=goal-origin
    l=(fore.head-origin).length;r=(hand.head-fore.head).length
    dist=min(l+r-.006,max(abs(l-r)+.006,v.length));v.normalize()
    pole=V((-.86,-.28,-1.18) if side=='R' else (-.25,.48,-1.15))
    pole=(pole-v*pole.dot(v)).normalized()
    x=(l*l-r*r+dist*dist)/(2*dist)
    first=v*x+pole*math.sqrt(max(0,l*l-x*x))
    old=[b.matrix.to_quaternion() for b in (upper,fore,hand)]
    a=(fore.head-origin).rotation_difference(first)
    b=(a@(hand.head-fore.head)).rotation_difference(v*dist-first)@a
    # Absolute rotations, converted to the target rig's local rest axes.
    parent=upper.parent.matrix.to_quaternion()
    for bone,world in zip((upper,fore,hand),(a@old[0],b@old[1],Z.rotation_difference(axis)@hand.bone.matrix_local.to_quaternion())):
        if bone == hand: parent=b@hand.parent.matrix.to_quaternion()
        rest=bone.parent.bone.matrix_local.to_quaternion().inverted()@bone.bone.matrix_local.to_quaternion()
        yield bone.name,rest.inverted()@parent.inverted()@world
        parent=world
for n,keys in paths.items():
    act=bpy.data.actions[f'Act_{n:02d}']
    rig.animation_data.action=act
    edits=[]
    for f in range(0,keys[-1][0]+1):
        scene.frame_set(f)
        x,y,z,yaw,pitch=curve(keys,f)
        p=V((x,y,z));axis=Q(Z,yaw)@V((math.cos(pitch),0,math.sin(pitch)))
        for _ in range(4):
            for side,offset in [('L',.424),('R',0)]:
                v=p+axis*offset-bones['Upper.'+side].head
                if v.length>.59:p-=v.normalized()*(v.length-.59)
        edits.append(dict(list(arm('R',p,axis))+list(arm('L',p+axis*.424,axis))))
    prev={}
    for f,row in enumerate(edits):
        for name,q in row.items():
            if name in prev and prev[name].dot(q)<0:q.negate()
            prev[name]=q
            b=bones[name];b.rotation_quaternion=q
            b.keyframe_insert(data_path='rotation_quaternion',frame=f,group=name)
    print('Baked',act.name,len(edits))
rig.animation_data.action=bpy.data.actions['Act_07']
scene.frame_set(80)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=str(here/'candidate.glb'),export_format='GLB',use_selection=True,
    export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
    export_skins=True,export_vertex_color='ACTIVE',export_frame_range=True,export_optimize_animation_size=True)
# Authoring guide attached to the hand, excluded from the shipping GLB.
bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.019,depth=3.396)
guide=bpy.context.object;guide.name='Pike | zero slide reference'
guide.parent=rig;guide.parent_type='BONE';guide.parent_bone='Hand.R'
bone=rig.data.bones['Hand.R']
from mathutils import Matrix
guide.matrix_basis=Matrix.Translation((0,-bone.length,0))@bone.matrix_local.to_quaternion().inverted().to_matrix().to_4x4()@Matrix.Translation((0,0,.663))
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(here/'pike.blend'),compress=True)

rig=bpy.data.objects['Company']
frames={}
for i in range(7,14):
    name=f'Act_{i:02d}'
    action=bpy.data.actions[name]
    rig.animation_data.action=action
    rows=[]
    for f in range(0,int(action.frame_range[1])+1,5):
        bpy.context.scene.frame_set(f)
        hand=rig.pose.bones['Hand.R']
        d=(hand.matrix@hand.bone.matrix_local.inverted()).col[2].xyz
        p=hand.head
        rows.append([round(x,5) for x in (p.x,p.z,-p.y,d.x,d.z,-d.y)])
    frames[name+'/upper']=rows
(base/'pike-guides.js').write_text('// Generated by human-motion/pike/bake.py. Root-local palm and shaft vectors at 24 Hz.\nexport const guides = '+json.dumps(frames,indent=None).replace(']], "',']],\n"')+'\n')
