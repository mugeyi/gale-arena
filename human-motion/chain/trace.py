"""Raw CMU curves. Run in Blender's Python, using the exact reference-axis conversion."""
import sys,json,math
from pathlib import Path
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'mocap'))
from source import read,np,base
mapping={'Hips':'Pelvis','LowerBack':'Lumbar','Spine':'Spine','Spine1':'Thorax','Head':'Head'}
for side in ['Left','Right']:
    for key,n in [('Shoulder','Clavicle'),('Arm','Upper'),('ForeArm','Forearm'),('Hand','Hand')]:
        mapping[side+key]=n+side[0]
output={}
for c in json.loads((here.parent/'mocap/clips.json').read_text()):
    p,r,_=read(c['id'])
    a,b=c['start']-1,c['end']-1
    drift=p['Hips'][b]-p['Hips'][a]
    ang=-c.get('heading',math.atan2(drift[1],drift[0]))
    x,y=math.cos(ang),math.sin(ang)
    C=np.array([[x,-y,0],[0,0,1],[-y,-x,0]])
    rows=output[c['name'][3:]]=[]
    for j in range(a,b+1):
        origin=p['Hips'][a].copy()
        if 'right' in c:origin+=drift*((j-a)/(b-a))
        origin[2]=.04
        row={}
        for src,dst in mapping.items():
            rot=C@r[src][j]@r[src][0].T@np.array([[1,0,0],[0,0,-1],[0,1,0]])
            row[dst]=[*(C@(p[src][j]-origin)),*rot.flatten()]
        rows.append(row)
(base/'.work/chain/raw.json').write_text(json.dumps(output))
