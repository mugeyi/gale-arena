"""Blender 5.3. Build a separate candidate from the preserved first-round source."""
import bpy,math
from pathlib import Path
from mathutils import Vector as V,Quaternion as Q
out=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(out.parent/'pike/pike.blend'),load_ui=False)
rig=bpy.data.objects['Company']
scene=bpy.context.scene
bones=rig.pose.bones
F,U,S=V((1,0,0)),V((0,0,1)),V((0,-1,0))
def point(f,u,s):return f*F+u*U+s*S
def ease(t):
    v=max(0,min(t,1));return v*v*(3-2*v)
def curve(rows,t):
    i=next(i for i in range(len(rows)-1) if t<=rows[i+1][0])
    a,b,c,d=[rows[min(len(rows)-1,max(0,j))] for j in range(i-1,i+3)]
    dt=c[0]-b[0];u=(t-b[0])/dt
    return [b[k]+(c[k]-b[k])*ease(u)+dt*u*(1-u)*(
       (1-u)*(c[k]-a[k])/(c[0]-a[0])-u*(d[k]-b[k])/(d[0]-b[0])) for k in range(1,len(b))]
def arm(side,goal,frame,pole):
    upper,fore,hand=[bones[n+'.'+side] for n in ('Upper','Forearm','Hand')]
    origin=upper.head.copy()
    v=goal-origin
    l=(fore.head-origin).length;r=(hand.head-fore.head).length
    dist=min(l+r-.01,max(.18,v.length));v.normalize()
    pole=(pole-v*pole.dot(v)).normalized()
    x=(l*l-r*r+dist*dist)/(2*dist)
    first=v*x+pole*math.sqrt(max(0,l*l-x*x))
    # Rebuild each segment with a consistent bend plane, independent of
    # source elbow flips. Rest arm is -Z; local X faces the flexor side.
    normal=first.cross(v).normalized()
    def segment(vec):
        from mathutils import Matrix
        z=-vec.normalized()
        y=-normal
        return Matrix((y.cross(z),y,z)).transposed().to_quaternion()
    a=segment(first);b=segment(v*dist-first)
    for bone,delta,prior in [(upper,a,None),(fore,b,a),(hand,frame,b)]:
        parent=bone.parent
        ref=prior@parent.bone.matrix_local.to_quaternion() if prior else parent.matrix.to_quaternion()
        rest=parent.bone.matrix_local.to_quaternion().inverted()@bone.bone.matrix_local.to_quaternion()
        yield bone.name,rest.inverted()@ref.inverted()@delta@bone.bone.matrix_local.to_quaternion()
# Chest-led diagonal, overhead, returning cut, narrow point, transverse, shield strike.
# Phase, palm f/up/right, bearing, elevation, edge roll (radians).
guard=(.27,1.045,.34,-.22,1.09,.16)
paths={
1:[(.21,.09,1.47,.47,1.15,1.58,.59),(.33,.21,1.32,.39,.46,.68,.72),(.436,.405,1.075,.29,-.345,-.066,.78),(.60,.86,1.04,.20,-.32,-.05,.82),(.72,.69,.92,-.07,-1.13,-.20,.74),(.85,.47,1.00,.12,-.91,.35,.37)],
2:[(.36,.17,1.60,.31,.34,2.32,.04),(.53,.59,1.52,.29,.10,1.20,.15),(19/30,.86,1.16,.17,-.14,.07,.14),(.74,.68,.88,.18,-.21,-.53,.13),(.86,.51,.94,.29,-.27,.10,.22)],
3:[(.22,.06,1.03,.46,.46,.41,.36),(.34,.024,.86,.57,.62,-.16,.32),(.414,.09,.746,.53,.32,-.36,.22),(.54,.46,.88,.38,-.12,-.29,.06),(20/30,.864,1.11,.24,-.20,.16,.05),(.79,.54,1.24,.32,-.29,.84,.08),(.88,.27,1.25,.35,-.20,1.19,.13)],
4:[(.29,.175,1.06,.33,-.22,.34,.44),(.40,.36,1.07,.29,.005,-.07,.65),(.6,.95,1.16,.147,-.12,.028,.89),(.67,.96,1.155,.146,-.12,.01,.87),(.82,.433,1.11,.23,-.193,.24,.59)],
5:[(.32,.073,1.185,.56,1.76,.64,1.23),(.49,.56,1.17,.59,.92,.29,1.47),(.6,.87,1.115,.217,-.257,.12,1.49),(.72,.616,1.14,-.10,-1.43,.11,1.21),(.87,.386,1.08,.09,-.91,.39,.78)],
6:[(.25,.134,1.18,.41,.29,1.32,.21),(19/35,.012,1.237,.421,.58,1.49,.11),(.76,.126,1.18,.39,.30,1.24,.17)]}
hits={1:.6,2:19/30,3:20/30,4:.6,5:.6,6:19/35}
def sword(n,t):
    f,h,s,y,p,r=curve([(0,*guard)]+paths[n]+[(1,*guard)],t)
    frame=Q(U,-y)@Q(S,p-math.pi/2)@Q(U,r)@Q(S,.1615)
    yield from arm('R',point(f,h,s),frame,point(-1,-.38,.15) if n==3 else point(-.47,-1,.69))
    a=t-hits[n]
    # Shield comes across before committing, gives room to the blade,
    # then returns after the follow-through.
    w=ease((a+.24)/.21)*(1-ease((a-.095)/.20))
    jab=n==6
    q=point(.636,1.22,-.181).lerp(point(.98,1.28,-.065) if jab else
        point(.57 if n==4 else .43,1.14 if n==4 else .955,-.345 if n!=3 else -.45),w)
    q+=point(.02,.032,-.02)*math.sin(2*math.pi*t)
    yield from arm('L',q,Q(U,.18+w*(.31 if not jab else -.12))@Q(S,.08-.12*w),point(-.48,-1,-.52))
def archery(n,t):
    h=bones['Head'].head.copy()
    draw=ease((t-.21)/.275)
    recoil=ease((t-.52)/.06)*(1-ease((t-.59)/.18))
    rest=ease((t-.62)/.285)
    up=ease((t-.10)/.31)*(1-ease((t-.65)/.25))
    # Follow source scapula and pelvis. Anchor relative to the face.
    grip=point(.45,.86 if n<20 else .77,-.19).lerp(h+point(.66,.008,.078),up)
    take=curve([(0,.27,.91,.28),(.13,-.11,1.47,.34),(.225,.295,1.18,.19),(.31,.345,1.26,.123),(.52,.06,1.39,.09),(1,.27,.92,.27)],t)
    hand=point(*take).lerp(h+point(.038,.016,.096),draw)-F*(.105*recoil)+S*(.026*recoil)
    hand=hand.lerp(point(.26,.92,.28),rest)
    yield from arm('L',grip,Q(F,-.38*(1-up))@Q(U,.1*(1-up)),point(-.17,-.75,-.91))
    yield from arm('R',hand,Q(U,.55*draw)@Q(F,.23*draw),point(-.86,-.81+.98*draw,.64))
    for j in range(1,5):
        name=f'Finger{j}.1.R'
        yield name,Q((0,0,1),-.51*recoil)
for n in [1,2,3,4,5,6,18,19,25,26]:
    action=bpy.data.actions[f'Act_{n:02d}']
    rig.animation_data.action=action
    end=int(action.frame_range[1])
    data=[]
    for f in range(end+1):
        scene.frame_set(f)
        data.append(dict((sword if n<7 else archery)(n,f/end)))
    prev={}
    for f,row in enumerate(data):
        for key,v in row.items():
            if key in prev and v.dot(prev[key])<0:v.negate()
            prev[key]=v
            b=bones[key];b.rotation_quaternion=v
            b.keyframe_insert(data_path='rotation_quaternion',frame=f,group=key)
    print(action.name,end)
rig.animation_data.action=bpy.data.actions['Act_01']
scene.frame_set(72)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True);bpy.context.view_layer.objects.active=rig
for ob in bpy.data.objects:
    if ob.name.startswith('Pike |'): ob.hide_set(True);ob.hide_render=True
bpy.ops.export_scene.gltf(filepath=str(out/'candidate.glb'),export_format='GLB',use_selection=True,
    export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
    export_skins=True,export_vertex_color='ACTIVE',export_frame_range=True,export_optimize_animation_size=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'sword-bow.blend'),compress=True)
