# Runs from bind.py -- company. All points in metres, X forward, Z up.
out=base/'human-motion/v4'
scene.render.fps=30
scene.frame_end=30
for c in bpy.data.collections:
    c.hide_viewport=c.hide_render=False
for o in parts:o.hide_set(False)
rig.name='Company'
# A single sleeve and trouser surface across each hinge. Densest rings at
# olecranon and patella, with a narrow cuff kept clear of the gripping palm.
def sleeve(s,d,arm):
    start=.412 if arm else 0
    j=.311 if arm else .438
    lateral=.245 if arm else .121
    rows=([(-.078,.014),(-.061,.063),(-.032,.086),(0,.096),(.042,.093),(.084,.087),
          (.14,.081),(.207,.077),(.25,.074),(.279,.071),(.298,.071),(.311,.072),
          (.325,.071),(.345,.07),(.371,.073),(.415,.071),(.49,.06),(.544,.055),
          (.548,.058),(.56,.057),(.59,.05),(.608,.049),(.623,.043)]
          if arm else [(-.042,.021),(-.02,.083),(.025,.101),(.07,.108),(.1,.107),(.184,.104),
          (.255,.095),(.335,.084),(.38,.078),(.41,.078),(.428,.078),(.438,.079),(.45,.078),
          (.47,.074),(.51,.075),(.57,.077),(.64,.066),(.708,.054),(.73,.055),(.733,.061),
          (.748,.062),(.793,.057),(.83,.053)])
    vs=[];faces=[];n=20
    for r,(z,radius) in enumerate(rows):
        for i in range(n):
            a=i*2*pi/n
            rr=radius*(1+.024*sin(6*a+14*z)+.022*cos(3*a-16*z))
            x=.012*sin(pi*z/j) if not arm else -.006*sin(pi*z/j)
            vs.append((x+rr*cos(a),d*lateral+.935*rr*sin(a),start-z))
            if r:
                k=r*n+i;l=r*n+(i+1)%n
                faces.append((k-n,k,l,l-n))
    faces.extend([tuple(range(n)),tuple(reversed(range(len(vs)-n,len(vs))))])
    name=('Sleeve' if arm else 'Trouser')+'.'+s
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vs,[],faces)
    mesh.polygons.foreach_set('use_smooth',[True]*len(faces))
    mesh.materials.append(parts[0].data.materials[0])
    attr=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
    for i,c in enumerate(attr.data):
        t=rows[i//n][0]
        rgb=(83,52,37) if t>(.545 if arm else .731) else ((131,47,39) if arm else (81,72,63))
        c.color_srgb=(*(v/255 for v in rgb),1)
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    def weight(v,i):
        t=start-v.z
        a,b,c,e=[k+'.'+s for k in (['Upper','Biceps','Forearm','Radius'] if arm else ['Thigh','Quad','Calf','Ankle'])]
        if t<.09:
            parent='Clavicle.'+s if arm else 'Pelvis'
            return mix(a,parent,soft((.09-t)/.16)*.69)
        bend=soft((t-j+.063)/.126)
        twist=.60*soft((t-.09)/(j-.09))
        sup=.65*soft((t-j-.03)/.24) if arm else .23*soft((t-.79)/.04)
        return {a:(1-bend)*(1-twist),b:(1-bend)*twist,c:bend*(1-sup),e:bend*sup}
    bind(obj,I,weight)
for s,d in sides:
    sleeve(s,d,True)
    sleeve(s,d,False)
# Helm and hood are mutually exclusive attachments in the game.
bpy.ops.object.select_all(action='DESELECT')
for obj in parts:
    if obj.name not in ('hood1','sallet1'):obj.select_set(True)
bpy.context.view_layer.objects.active=parts[0]
bpy.ops.object.join()
body=bpy.context.object
body.name='Uniform'
assert all(0<len(v.groups)<=4 and abs(sum(g.weight for g in v.groups)-1)<.0001 for v in body.data.vertices)
print('Uniform',len(body.data.vertices),'vertices',len(spec),'bones')
# A keyed stride in normalized time. Horizontal support is sampled in
# metres, with heel/toe rock and distinct passing poses for walk and flight.
def stride(t,run):
    duty=.40 if run else .62
    span=1.43 if run else 1.18
    reach=span*duty*.5
    if t<duty:
        q=t/duty
        return (reach-t*span,0,-.16*soft(1-q/.19)+(.55 if run else .39)*soft((q-.68)/.32))
    q=(t-duty)/(1-duty)
    return curve(q,[(0,-reach,0,.55 if run else .39),(.22,-reach-.079,.211 if run else .073,.98 if run else .53),
      (.48,-.09,.267 if run else .082,.59 if run else .22),(.77,reach*.81,.112 if run else .049,-.11),(1,reach,0,-.16)])
def keys(t,*pairs):
    return curve(t,list(pairs))[0]
def gait(t,r):
    return curve((t*2)%1,[(0,.842 if r else .815,-.07),(.29,.749 if r else .789,.02),
        (.66,.822 if r else .838,.097),(.87,.863 if r else .832,.02),(1,.842 if r else .815,-.07)])
strikes=out/'strikes.py'
exec(compile(strikes.read_text(encoding='utf-8-sig'),str(strikes),'exec'))
def pose(name,t):
    ride=name.startswith('Ride')
    walk=name.endswith('Walk')
    run=name.endswith('Run')
    step=walk or run
    attack=name in paths or name in ['Thrust','Repeat','LowThrust','RideLance','Loose','RideLoose','Slash']
    brace=name=='RideBrace'
    bow=name.startswith('Bow') or name in ('Loose','RideLoose','RideBow')
    spear=name.startswith('Pike') or name in ('Thrust','Repeat','LowThrust')
    draw=name in ('Loose','RideLoose')
    shot=soft((t-.29)/.26)*(1-soft((t-.69)/.205)) if draw else 0
    load=soft(t/.32)*(1-soft((t-.32)/.21)) if attack else 0
    drive=soft((t-.31)/.25)*(1-soft((t-.62)/.38)) if attack else 0
    guard=soft(t/.28)*(1-soft((t-.64)/.36)) if name in blocks else 0
    bank=0
    hit=soft(t/.19)*(1-soft((t-.19)/.81)) if name=='Hit' else 0
    dead=soft((t-.09)/.83) if name=='Death' else 0
    breath=keys(t,(0,0),(.43,1),(1,0))
    swing=keys(t,(0,1),(.25,0),(.5,-1),(.75,0),(1,1)) if step else 0
    side=keys(t,(0,0),(.23,1),(.5,0),(.73,-1),(1,0)) if step else 0
    sit=keys(t,(0,0),(.28,-1),(.64,1),(1,0)) if ride else 0
    speed={'RideWalk':.22,'RideTrot':.48,'RideCanter':.72,'RideGallop':1}.get(name,0)
    height=gait(t,run)[0] if step else (.83+.005*breath)
    shift=0; yaw=-.10*swing;turn=.16*swing
    lean=(.215 if run else .09 if walk else .075)+.022*breath
    if ride:
        height=.83+.019*speed*sit
        lean=.10+.28*speed+.072*speed*sit
    if spear:
        yaw-=.24;turn-=.69
        shift=-.079*load+.112*drive
        height-=.065*load+.06*drive
        yaw+=.26*drive-.13*load
        turn+=.48*drive-.24*load
        lean+=.19*drive
    if bow:
        yaw-=.12+.195*shot
        turn-=.26+.79*shot
        lean-=.056*shot
    if name in ('Slash','RideLance'):
        yaw+=-.23*load+.18*drive
        turn+=-.75*load+.69*drive
        lean+=.24*drive
    if name in paths:
        yaw,turn,delta,shift,drop,bank=windup(name,t)
        height+=drop
        lean+=delta
    if brace:
        # The force passes from the tucked arm into the trunk. There is
        # no elbow extension at the instant of contact.
        lean=.34+.019*sit
        yaw=-.083
        turn=-.178
        height=.814+.009*sit
    if name=='HighBlock':
        height-=.04*guard
        lean+=.09*guard
    elif name=='Parry':
        turn-=.87*guard
        bank=-.18*guard
        yaw=-.29*guard
    height-=.063*guard+.08*hit+.691*dead
    turn+=.34*guard-.47*hit
    lean+=.08*guard-.36*hit-1.67*dead
    shift-=.093*hit+.24*dead
    m={'Root':I,'Pelvis':T((shift,side*(.022 if run else .036),height))@Z(yaw)@Y(.18*lean-.88*dead)}
    prev=m['Pelvis']
    for n,w in [('Lumbar',.22),('Spine',.59),('Thorax',1),('Neck',.68),('Atlas',.33),('Head',.10)]:
        p=spec[n][0]
        upper=n in ('Neck','Atlas','Head')
        r=Z(turn*w if upper else yaw+(turn-yaw)*w)@Y(lean*(.24+.76*w) if not dead else lean)@X((bank+.043*side)*w+.17*hit)
        prev=m[n]=T(prev@p)@r@T(-p)
    # All targets are relative to a common pelvis-height reference plane.
    A=V((shift,0,height))
    if spear:
        elev=(.32 if run else .53 if walk else .105)+.039*side-.103*drive
        rear=A+V((.072-.163*load+.148*drive+.042*swing,-.287,.159+.076*drive+.026*side))
        if name=='Repeat':
            rear.z+=.098*load+.061*drive
            elev-=.081*drive
        if name=='LowThrust':
            rear+=V((-.075*load+.045*drive,-.063*load,-.13*load-.103*drive))
            elev+=.133*drive-.197*load
        shaft=Z(.35-.17*drive)@Y(pi/2-elev)
    for s,d in sides:
        left=d==1
        def put(n,a):m[n+'.'+s]=a
        hip=m['Pelvis']@spec['Thigh.'+s][0]
        x,lift,pitch=stride((t+(0 if d<0 else .5))%1,run) if step else (.155*d,0,0)
        if spear and left:
            x+=.13*drive;lift+=.07*sin(pi*drive)
        if name in paths and not ride:
            strideOut=soft((t-.21)/.29)*(1-soft((t-.762)/.22))
            if left:
                x+=.142*strideOut
                lift=.062*sin(pi*strideOut)
            else:pitch=.28*drive
        if ride:
            x,lift,pitch=.04,.151+.014*speed*sit,-.045
        if dead:x+=(.45 if left else .641)*dead
        point=V((x,d*(.462 if ride else .117 if step else .171),.085+lift))
        shoe=T(point)@Z(d*.12)@pivot((.165 if pitch>0 else -.069,0,-.082),Y(pitch))
        knee,ank=ik(hip,shoe.translation,V((1,d*(.62 if ride else .12),0)),.438,.389)
        put('Thigh',align('Thigh.'+s,hip,knee))
        put('Calf',align('Calf.'+s,knee,ank))
        shoe.translation=ank
        put('Foot',shoe@T(-spec['Foot.'+s][0]))
        put('Toe',m['Foot.'+s]@pivot(spec['Toe.'+s][0],Y(-max(0,pitch)*.73*(1-soft(lift/.06)))))
        pro=.05+.27*drive if not bow else (.12+.32*shot if left else -.13*shot)
        shrug=.055+.11*guard+(.015 if left else .075)*shot
        scap=m['Thorax']@pivot(spec['Scapula.'+s][0],Z(-d*pro*.45)@X(d*shrug*.34))
        clav=scap@pivot(spec['Clavicle.'+s][0],Z(-d*pro*.55)@X(d*shrug*.66))
        put('Scapula',scap);put('Clavicle',clav)
        shoulder=clav@spec['Upper.'+s][0]
        pole=V((-.52,.94*d,-1.25))
        wrist=V((.256+.111*d*swing,.349*d,.19+.068*side))
        grip=Y(.34+.18*d*swing)@X(-.13*d)
        if left:
            wrist=V((.308+.061*swing+.125*guard,.305-.176*guard,.31+.19*guard+.033*side))
            grip=Z(.14-.28*guard)@Y(-.11)
        if spear:
            wrist=rear+(shaft@V((0,0,.424)) if left else V((0,0,0)))-A
            grip=shaft
            pole=V((-.9 if not left else -.23,.18 if left else -.16,-1.25))
        if left and name=='HighBlock':
            wrist+=V((-.077,-.058,.178))*guard
            grip=Y(-.12-.58*guard)
        if left and name=='Parry':
            wrist+=V((-.156,.196,-.105))*guard
            grip=Z(.86*guard)@Y(-.06)
        if ride and not bow:
            if left:wrist=V((.377,.144,.163+.04*speed*sit))
            elif name not in ('RideCut','RideSword'):
                wrist=V((.163+.244*drive-.082*load,-.376,.231+.062*drive))
                grip=Y(.53+speed*.78+.99*drive-.09*load)
                if name=='RideLance':
                    wrist=V((.174+.341*drive-.218*load,-.37-.067*load,.199+.078*drive+.117*load))
                    grip=Y(.62+1.087*drive+.517*load)
                if brace:
                    wrist=V((.131,-.416,.205))
                    grip=Y(pi/2+.103)
        if name=='Slash' and not left:
            wrist=curve(t,[(0,.267,-.36,.238),(.315,-.083,-.502,.768),(.448,.293,-.523,.71),
                      (.56,.686,-.32,.44),(.69,.49,-.153,.092),(1,.267,-.36,.238)])
            grip=Z(-.39*load+.33*drive)@Y(keys(t,(0,.34),(.32,-.75),(.56,1.36),(.69,2.16),(1,.34)))
        if name in paths:
            sword,edge=slash(name,t)
            if not left:
                wrist,grip=sword,edge
                pole=V((-.54,-.71,-1.02+.39*load))
            elif name.startswith('Great'):
                wrist=sword+edge@V((0,0,-.166))
                grip=edge
                pole=V((-.38,.69,-1.14))
            else:
                wrist=V((.314-.14*drive,.259+.154*drive,.314+.068*load-.13*drive))
                grip=Z(.21+.53*drive)@Y(-.14-.19*load)
        if bow:
            if left:
                wrist=V((.345+.056*swing,.313,.201+.055*side))
                if draw:wrist=curve(t,[(0,.345,.313,.201),(.25,.376,.166,.308),(.39,.489,.13,.507),
                    (.565,.772,-.088,.582),(.69,.775,-.088,.579),(.8,.671,.064,.505),(1,.345,.313,.201)])
                grip=Y(-.35*(1-shot))@X(.22*(1-shot)+.085*shot)
            else:
                wrist=V((.199-.126*swing,-.303,.112))
                if draw:
                    wrist=curve(t,[(0,.199,-.303,.112),(.137,-.14,-.316,.741),(.205,.034,-.335,.68),
                     (.295,.199,.027,.31),(.44,.231,.024,.514),(.558,.081,-.104,.563),
                     (.66,.073,-.104,.564),(.73,-.057,-.154,.543),(.86,.048,-.31,.239),(1,.199,-.303,.112)])
                    pole=V((-.59,-.78,-1.13)).lerp(V((-1,-.55,-.29)),shot)
                    grip=Y(-.37)@X(.45)
        if name=='Idle':
            wrist.z-=.065
            wrist.x-=.083
            grip=grip@Y(.34 if not left else .08)
        if name=='RideLoose':
            wrist.z+=(.039 if left else .009)*shot
            wrist.y-=.018*shot
        if draw and left:
            # Straighten the bow arm against the expanding back without
            # locking the elbow, then keep it up after the string departs.
            line=A+wrist-shoulder
            wrist+=line.normalized()*(.624-line.length)*shot
            pole=V((-.17,.93,-.81))
        if hit or dead:
            wrist=V((.21,d*.39,.21)).lerp(V((-.315,d*.536,.017)),dead)
            if dead:grip=Z(d*.54*dead)@Y(.34+1.18*dead)
        elbow,end=ik(shoulder,A+wrist,pole,.311,.318)
        put('Upper',align('Upper.'+s,shoulder,elbow));put('Forearm',align('Forearm.'+s,elbow,end))
        hand=T(end)@grip@T(-spec['Hand.'+s][0])
        put('Hand',hand)
        for n,parent,angle in [('Quad','Thigh',.08*side),('Biceps','Upper',.18*d*(load-drive)),('Radius','Forearm',.32*d*(shot+drive-.5*load))]:
            put(n,m[parent+'.'+s]@pivot(spec[n+'.'+s][0],Z(angle)))
        for j in range(4):
            for k in range(3):
                n=f'Finger{j+1}.{k+1}.{s}'
                spread=.45*soft((t-.66)/.045)*(1-soft((t-.76)/.17)) if draw and not left else 0
                m[n]=m[spec[n][2]]@pivot(spec[n][0],Z(d*(spread-.056*drive)))
    return m

bpy.context.view_layer.objects.active=rig
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
rig.animation_data_create()
clips=['Idle','Walk','Run','Guard','Block','Cut','Slash','PikeWalk','PikeRun','PikeGuard','Thrust','Repeat',
       'BowWalk','BowRun','BowGuard','Loose','RideWalk','RideTrot','RideCanter','RideGallop','RideLance',
       'RideSword','RideBow','RideLoose','Hit','Death','LowThrust','RideBrace','HighBlock','Parry',*paths]
for name in clips:
    last={}
    action=bpy.data.actions.new(name)
    action.use_fake_user=True
    rig.animation_data.action=action
    for i in range(31):
        t=i/30
        m=swing(t*144) if name=='Cut' else pose(name,t)
        for n,(_,_,parent) in spec.items():
            if n not in m:m[n]=m[parent]
            rel=m[parent].inverted()@m[n] if parent else m[n]
            delta=rest[n].inverted()@rel@rest[n]
            b=rig.pose.bones[n]
            pos,q,sc=delta.decompose()
            if n in last and last[n].dot(q)<0:q.negate()
            last[n]=q.copy()
            b.location=pos
            b.rotation_quaternion=q
            for channel in ['location','rotation_quaternion']:
                b.keyframe_insert(data_path=channel,frame=i,group=n)
    print('Baked',name)
scene.frame_set(0)
bpy.ops.export_scene.gltf(filepath=str(out/'company.glb'),export_format='GLB',
    export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
    export_skins=True,export_vertex_color='ACTIVE',export_frame_range=True,export_optimize_animation_size=True)
# Optional live constraints for editing the FK bake. Match targets to the
# current pose before increasing a chain's IK influence.
rig.animation_data.action=bpy.data.actions['Thrust']
scene.frame_set(17)
bpy.context.view_layer.update()
ctrl=bpy.data.objects.new('Controls',bpy.data.armatures.new('Controls'))
scene.collection.objects.link(ctrl)
ctrl.show_in_front=True
ctrl.data.display_type='STICK'
ctrl.select_set(True);rig.select_set(False)
bpy.context.view_layer.objects.active=ctrl
targets=[]
for s,d in sides:
    for n,child,pole in [('Calf','Foot',(1,d*.18,0)),('Forearm','Hand',(-.4,d,-.74))]:
        b=rig.pose.bones[n+'.'+s]
        targets.append((n+'.'+s,b.tail.copy(),b.head+V(pole)*.38,child+'.'+s))
bpy.ops.object.mode_set(mode='EDIT')
for n,h,p,child in targets:
    for label,pt in [('IK.',h),('Pole.',p),('Roll.',h+V((.15,0,-.08)))]:
        b=ctrl.data.edit_bones.new(label+n)
        b.head=pt;b.tail=pt+V((0,0,.12));b.use_deform=False
    if n.startswith('Calf'):ctrl.data.edit_bones['IK.'+n].parent=ctrl.data.edit_bones['Roll.'+n]
shaft=ctrl.data.edit_bones.new('Shaft')
shaft.head=targets[3][1];shaft.tail=targets[1][1]
for s,d in sides:ctrl.data.edit_bones['IK.Forearm.'+s].parent=shaft
bpy.ops.object.mode_set(mode='OBJECT')
for n,h,p,child in targets:
    b=rig.pose.bones[n];b.ik_stretch=0;b.parent.ik_stretch=0
    c=b.constraints.new('IK')
    c.name='FK 0 to IK 1'
    c.target=ctrl;c.subtarget='IK.'+n;c.chain_count=2;c.use_stretch=False
    c.pole_target=ctrl;c.pole_subtarget='Pole.'+n
    c.influence=0
    if n.startswith('Calf'):
        c=rig.pose.bones[child].constraints.new('COPY_ROTATION')
        c.target=ctrl;c.subtarget='Roll.'+n;c.mix_mode='ADD'
        c.target_space=c.owner_space='LOCAL'
# Add actual game props after GLB export. In Three.js the instances change
# equipment without duplicating the skinned geometry.
props=json.loads((base/'.work/human4/props.json').read_text())
ref=bpy.data.collections.new('Preview weapons - toggle for each action')
scene.collection.children.link(ref)
for name,g in props.items():
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata([C@V(g['p'][i:i+3]) for i in range(0,len(g['p']),3)],[],
                     [g['i'][i:i+3] for i in range(0,len(g['i']),3)])
    attr=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    for i,c in enumerate(attr.data):
        r,green,blue=g['c'][3*i:3*i+3]
        c.color=(.25,.029,.018,1) if r>1.5 else (r,green,blue-2 if blue>1.5 else blue,1)
    mesh.materials.append(body.data.materials[0])
    obj=bpy.data.objects.new(name,mesh)
    ref.objects.link(obj)
    n=g['bone']
    obj.parent=rig
    obj.parent_type='BONE'
    obj.parent_bone=n
    obj.matrix_parent_inverse=(rest[n]@T((0,arm.bones[n].length,0))).inverted()
    obj.matrix_basis=T(spec[n][0])
    obj.hide_set(name!='Pike')
    obj.hide_render=name!='Pike'
bpy.context.view_layer.update()
assert (bpy.data.objects['Pike'].matrix_world.translation-rig.pose.bones['Weapon.R'].head).length<.0001
ctrl.hide_set(True)
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.data.objects['hood1'].hide_set(True)
bpy.data.objects['hood1'].hide_render=True
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.shading.color_type='VERTEX'
        area.spaces.active.region_3d.view_distance=3.25
        area.spaces.active.region_3d.view_location=(.1,0,1)
        area.spaces.active.region_3d.view_rotation=V((-1,4,-.32)).to_track_quat('-Z','Y')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'company.blend'),compress=True)
