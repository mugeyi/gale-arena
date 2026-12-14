"""Original additive pose guides. Run in a new background Blender process."""
import bpy, os
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=60
scene.frame_start=1
scene.frame_end=12*61
bpy.ops.object.armature_add(enter_editmode=True)
rig=bpy.context.object
rig.name='GaleGuides'
bones=rig.data.edit_bones
bones.remove(bones[0])
# Independent local targets. +X forward, Y up, Z right in game space.
for name,x in [('Pelvis',0),('Chest',0),('Grip',.25),('Wrist',.25)]:
    b=bones.new(name)
    y={'Pelvis':0,'Chest':.32,'Grip':.44,'Wrist':.54}[name]
    b.head=(x,y,0)
    b.tail=(x,y+.1,0)
bpy.ops.object.mode_set(mode='POSE')
# hip shift, sink, roll | pitch, twist, support | hand xyz offsets | equipment pitch, yaw, draw
zero=(0,)*12
for k in range(6):
    for variant in range(2):
        s=1 if variant else -1
        start=1+(2*k+variant)*61
        if k in (0,5):
            r=.23 if k==5 else 1
            keys=[
            (12,(-.06*r,-.06*r,.09*s,.08,-.44,.55,-.27,.45+.14*s,.12,.94,.14,0)),
            (22,(-.023*r,-.08*r,.12*s,-.03,-.31,.8,-.07,.54+.13*s,.14,.48,.18,0)),
            (30,(.098*r,-.038*r,-.08*s,-.19,.36,1,.22,.27+.1*s,-.09,-1.01-.15*s,.08,0)),
            (36,(.105*r,-.068*r,-.14*s,-.24,.54,.84,.084,.09+.056*s,-.38,-1.55,.91,0)),
            (47,(.044*r,-.054*r,-.055*s,-.13,.26,.38,-.008,.06,-.15,-1.04,.5,0))]
        elif k in (1,3):
            r=.28 if k==3 else 1
            push=.38 if k==3 else .29
            keys=[
            (15,(-.065*r,-.06*r,.04,.065,-.28,.42,-.12,.055*s,.025,.07*s,0,0)),
            (22,(-.04*r,-.083*r,.058,-.015,-.21,.71,-.085,.04*s,.02,.04*s,0,0)),
            (30,(.118*r,-.042*r,-.055,-.21,.32,1,push,.096+.044*s,-.015,0,0,0)),
            (34,(.102*r,-.064*r,-.07,-.185,.25,.91,push*.88,.086+.044*s,-.013,-.03,0,0)),
            (47,(-.025*r,-.043*r,.01,.016,-.11,.29,-.036,.03*s,.01,.046,0,0))]
        else:
            q=.52 if k==4 else 1
            keys=[
            (6,(-.016*q,-.026*q,.04*s,.03,.13,.07,-.42,.46,.13,-.04,0,0)),
            (13,(-.024*q,-.04*q,.036*s,.02,.02,.46,-.054,.287,-.225,.3,0,.05)),
            (23,(-.039*q,-.026*q,.063*s,.055,-.32,.96,-.216,.435,-.228,.51,0,.84)),
            (30,(-.037*q,-.027*q,.055*s,.046,-.41,1,-.291,.465,-.236,.52,0,1)),
            (34,(-.05*q,-.034*q,.08*s,.098,-.49,.955,-.409,.476,-.148,.57,0,0)),
            (43,(-.025*q,-.025*q,.038*s,.03,-.24,.81,-.331,.354,-.045,.45,0,0))]
        for fr,values in [(0,zero),*keys,(60,zero)]:
            for i,b in enumerate(rig.pose.bones):
                b.location=values[i*3:i*3+3]
                b.keyframe_insert(data_path='location',frame=start+fr)
        scene.timeline_markers.new(f'role{k}_{variant}_contact',frame=start+30)
bpy.ops.object.mode_set(mode='OBJECT')
scene.frame_set(1)
bpy.ops.export_scene.gltf(filepath=os.path.abspath('motion.glb'),export_format='GLB',export_animations=True,export_force_sampling=True,export_yup=False,export_animation_mode='ACTIVE_ACTIONS')
