import bpy, math,xml.etree.ElementTree as E
from mathutils import Matrix as M,Vector as V,Quaternion as Q
from pathlib import Path
out=Path(__file__).resolve().parent
base=out.parents[1]
work=base/'.work/riders'
work.mkdir(exist_ok=True,parents=True)
assert bpy.app.background
bpy.ops.wm.open_mainfile(filepath=str(base/'human-motion/v4/company.blend'),load_ui=False)
rig=bpy.data.objects['Company']
bones=rig.data.bones
h={b.name:b.head_local.copy() for b in bones}
def fmt(v):return ','.join('%.2f'%x for x in v)
def mat(a):return M([a[i:i+4] for i in range(0,16,4)])
def read(file):
    root=E.parse(file).getroot()
    for e in root.iter():e.tag=e.tag.split('}')[-1]
    tracks={}
    for c in root.iter('animation'):
        if c.find('channel') is None:continue
        key=c.find('channel').get('target').split('/')[0]
        t,values=[list(map(float,x.find('float_array').text.split())) for x in c.findall('source')[:2]]
        if len(values)!=16*len(t):continue
        tracks[key]=[mat(values[i:i+16]) for i in range(0,len(values),16)]
    nodes=[]
    def walk(n,p):
        k=n.get('id')
        nodes.append((k,p,mat(list(map(float,n.findtext('matrix').split())))))
        for x in n.findall('node'):walk(x,k)
    walk(root.find(".//node[@id='Biped']"),None)
    def sample(i):
        r={None:M.Identity(4)}
        for k,p,d in nodes:r[k]=r[p]@(tracks[k][i] if i!=None and k in tracks else d)
        return {k.replace('Biped_',''):v for k,v in r.items() if k}
    return t,sample

import json,hashlib
scene=bpy.context.scene
scene.render.fps=30
scene.render.fps_base=1
scene.frame_start=0
scene.frame_end=75
rig.animation_data_clear()
for action in list(bpy.data.actions):bpy.data.actions.remove(action)
rig.animation_data_create()
rest={b.name:b.matrix_local.copy() for b in bones}
X,Y,Z=map(V,[(1,0,0),(0,1,0),(0,0,1)])
C=M.Rotation(math.pi/2,3,'Z')
T=M.Translation
def grip(v):
    return Z.rotation_difference(v.normalized())
manifest={}
files={'Point':'attack_melee_01','Cut':'attack_melee_shield_01','Shoot':'attack_ranged_back',
       'Bow':'bow_gallop','Fall':'death_01','Lance':'spear_gallop'}
for name,stem in files.items():
    file=base/'dongbu'/(stem+'.dae')
    t,sample=read(file)
    assert all(abs(x-i/30)<.00001 for i,x in enumerate(t))
    manifest[name]=dict(file=file.name,sha256=hashlib.sha256(file.read_bytes()).hexdigest(),frames=len(t))
    rest0=sample(None)
    start=sample(0)['hip'].translation
    action=bpy.data.actions.new('Cavalry'+name)
    action.use_fake_user=True
    rig.animation_data.action=action
    last={}
    for i in range(len(t)):
        a=sample(i)
        def delta(k):
            return (C@a[k].to_quaternion().to_matrix()@rest0[k].to_quaternion().to_matrix().transposed()@C.transposed()).to_quaternion()
        def vec(k,j):return (C@(a[j].translation-a[k].translation)).normalized()
        def link(k,j,axis):
            q=delta(k)
            return (q@axis).rotation_difference(vec(k,j))@q
        m={'Root':M.Identity(4)}
        shift=C@(a['hip'].translation-start)*.35
        if name=='Fall':shift*=.12
        def put(n,r):
            pt=shift+Z*.812 if n=='Pelvis' else m[bones[n].parent.name]@h[n]
            m[n]=T(pt)@r.to_matrix().to_4x4()@T(-h[n])
        for n,k in zip('Pelvis Lumbar Spine Thorax Neck Atlas Head'.split(),'hip spine spine1 chest neck neck head'.split()):
            put(n,delta(k))
        for s,d in [('L',1),('R',-1)]:
            def key(k):return k+'_'+s
            def setb(k,q):put(k+'.'+s,q)
            shoulder=link(key('shoulder'),key('arm'),Y*d)
            setb('Scapula',delta('chest').slerp(shoulder,.4))
            setb('Clavicle',shoulder)
            for n,aux,k,j in [('Upper','Biceps','arm','forearm'),('Forearm','Radius','forearm','hand'),('Thigh','Quad','thigh','leg'),('Calf','Ankle','leg','foot')]:
                q=link(key(k),key(j),-Z)
                setb(n,q);setb(aux,q)
                if n=='Forearm':setb('Wrist',q)
            setb('Foot',delta(key('foot')))
            g=delta(key('hand'))
            if s=='R' and name in ('Point','Lance'):
                axis=C@a['prop-weapon_R'].to_quaternion().to_matrix().col[2]
                if name=='Point':axis.z=max(-.14,axis.z)
                g=grip(axis)
            if s=='R' and name=='Cut':
                keys=[(0,(.24,-.35,1)),(7,(-.7,-.45,.9)),(15,(-1,-.44,.34)),(19,(-.1,-1,.28)),(23,(1,-.44,-.32)),(28,(1,.08,-.47)),(35,(.68,-.27,.75)),(40,(.24,-.35,1))]
                for (j,v),(l,w) in zip(keys,keys[1:]):
                    if j<=i<=l:g=grip(V(v)).slerp(grip(V(w)),(i-j)/(l-j));break
            if s=='L':
                if name in ('Shoot','Bow'):g=Q(X,-.26 if name=='Bow' else -.06)
                else:g=Q(Z,.56).slerp(delta('forearm_L'),.2)
            setb('Hand',g)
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
    print(name,len(t))
(out/'manifest.json').write_text(json.dumps(manifest,indent=2))
bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.data.objects:
    if obj.parent_type=='BONE':
        obj.hide_set(True)
        obj.hide_render=obj.hide_get()
    if obj==rig:
        obj.hide_set(False);obj.select_set(True)
bpy.context.view_layer.objects.active=rig
scene.frame_set(9)
bpy.ops.export_scene.gltf(filepath=str(out/'riders.glb'),export_format='GLB',use_selection=True,
    export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
    export_skins=True,export_vertex_color='ACTIVE',export_frame_range=True,export_optimize_animation_size=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(work/'riders.blend'),compress=True)


