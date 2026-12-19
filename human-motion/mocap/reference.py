"""Read the saved Blender actions, not the Python pose generator."""
import bpy
import json
from mathutils import Matrix
from math import pi
from pathlib import Path

assert bpy.app.background
base = Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(base / 'human-motion/mocap/sword.blend'), load_ui=False)
rig = bpy.data.objects['Company']
scene = bpy.context.scene
convert = Matrix.Rotation(pi / 2, 4, 'X')
rows = {}
for a in bpy.data.actions:
    if not a.slots or a.slots[0].target_id_type != 'OBJECT':
        continue
    rig.animation_data.action = a
    rig.animation_data.action_slot = a.slots[0]
    frames = rows[a.name] = {}
    for i in range(int(a.frame_range[1])+1):
        scene.frame_set(i)
        bpy.context.view_layer.update()
        values = frames[i] = {}
        for bone in rig.pose.bones:
            skin = convert.inverted() @ rig.matrix_world @ bone.matrix @ bone.bone.matrix_local.inverted() @ convert
            values[bone.name.replace('.', '')] = [x for column in skin.transposed() for x in column]
print(len(rows),'actions')
(base / '.work/mocap/reference.json').write_text(json.dumps(rows))
