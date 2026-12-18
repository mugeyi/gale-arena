"""Editable FK and matched IK controls, kept out of the runtime skin."""
import bpy,json
from mathutils import Quaternion
from math import pi,atan2

def authoring(rig,actions,period,work):
    scene=bpy.context.scene
    coat=bpy.data.objects['Coat']
    samples={}
    keys=['HL','HR','FL','FR']
    targets={}
    for name,action in actions.items():
        rig.animation_data.action=action
        samples[name]={}
        targets[name]=[]
        for i in range(period+1):
            scene.frame_set(i)
            p=rig.pose.bones
            row={}
            for k in keys:
                joint=p[('Carpus' if k[0]=='F' else 'Hock')+k]
                mid=joint.head
                root=joint.parent.head
                axis=(joint.tail-root).normalized()
                pole=mid-root-axis*(mid-root).dot(axis)
                row['IK_'+k]=joint.tail.copy()
                row['Pole_'+k]=mid+pole.normalized()*.42
            targets[name].append(row)
            if i%5==0:
                ev=coat.evaluated_get(bpy.context.evaluated_depsgraph_get())
                samples[name][i]=[[v.co.x,v.co.z,-v.co.y] for v in list(ev.data.vertices)[::57]]
    (work/'blender.json').write_text(json.dumps(samples))
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active=rig
    ctrl=rig.data.collections.new('IK • targets and poles')
    bpy.ops.object.mode_set(mode='EDIT')
    for key in row:
        b=rig.data.edit_bones.new(key)
        b.head=(0,0,0)
        b.tail=(0,.14,0)
        b.use_deform=False
        ctrl.assign(b)
    bpy.ops.object.mode_set(mode='POSE')
    for key in row:
        rig.data.bones[key].color.palette='THEME04' if key.startswith('IK') else 'THEME03'
    for k in keys:
        b=rig.pose.bones[('Carpus' if k[0]=='F' else 'Hock')+k]
        ik=b.constraints.new('IK')
        ik.name='FK → IK'
        ik.target=rig
        ik.subtarget='IK_'+k
        ik.pole_target=rig
        ik.pole_subtarget='Pole_'+k
        ik.chain_count=2
        ik.use_stretch=False
        ik.pole_angle=0 if k[0]=='F' else pi
        ik.influence=0
        for joint in [b,b.parent]:joint.ik_stretch=0
    for name,action in actions.items():
        rig.animation_data.action=action
        for i,values in enumerate(targets[name]):
            for key,point in values.items():
                b=rig.pose.bones[key]
                b.location=point
                b.keyframe_insert(data_path='location',frame=i,group=key)
    # Blender measures the pole from the rolled local axes, not simply
    # from sagittal X. Compensate the measured residual about the IK line.
    joints={k:rig.pose.bones[('Carpus' if k[0]=='F' else 'Hock')+k] for k in keys}
    for name,action in actions.items():
        rig.animation_data.action=action
        worst=0
        for i,values in enumerate(targets[name]):
            scene.frame_set(i)
            fk={k:j.head.copy() for k,j in joints.items()}
            for j in joints.values():j.constraints[0].influence=1
            bpy.context.view_layer.update()
            for k,j in joints.items():
                origin=j.parent.head
                axis=(j.tail-origin).normalized()
                a=j.head-origin
                b=fk[k]-origin
                a-=axis*a.dot(axis)
                b-=axis*b.dot(axis)
                angle=atan2(axis.dot(a.cross(b)),a.dot(b))
                ctrlbone=rig.pose.bones['Pole_'+k]
                ctrlbone.location=origin+Quaternion(axis,angle)@(ctrlbone.location-origin)
                ctrlbone.keyframe_insert(data_path='location',frame=i,group=ctrlbone.name)
            bpy.context.view_layer.update()
            worst=max(worst,max((j.head-fk[k]).length for k,j in joints.items()))
            for j in joints.values():j.constraints[0].influence=0
        print('IK switch',name,worst)
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.animation_data.action=actions['Gallop']
    scene.frame_set(8)
    rig.show_in_front=False
    ctrl.is_visible=False
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':area.spaces.active.overlay.show_overlays=False
