"""Read the MotionBuilder CMU ZYX channels in Blender, metres, X forward, Y left."""
from pathlib import Path
import zipfile, json, hashlib, re
import numpy as np
base=Path(__file__).resolve().parents[2]
def read(key):
    with zipfile.ZipFile(base/'dongbu/CMU-Soldier-Mocap.zip') as z:
        root='CMU-Soldier-Mocap/'
        row=next(r for r in json.loads(z.read(root+'manifest.json'))['clips'] if r['id']==key)
        raw=z.read(root+row['file'])
        assert hashlib.sha256(raw).hexdigest()==row['sha256']
    head,body=raw.decode().replace('\r','').split('MOTION')
    lines=body.strip().splitlines()
    dt=float(lines[1].split(':')[1])
    data=np.loadtxt(lines[2:])
    assert len(data)==row['sample_count_including_reference'] and dt==row['bvh_frame_time_s']
    stack=[]; P={}; R={}; i=3
    C=np.eye(3)[[2,0,1]]
    for line in head.splitlines():
        w=line.split()
        if not w:continue
        if w[0] in ('ROOT','JOINT','End'):name=w[1]
        elif w[0]=='{':stack.append(name)
        elif w[0]=='}':stack.pop()
        elif w[0]=='OFFSET':off=C@np.array(w[1:],float)
        elif w[0]=='CHANNELS':
            assert w[-3:]==['Zrotation','Yrotation','Xrotation']
            q=np.broadcast_to(np.eye(3),(len(data),3,3))
            for a in [0,2,1]:
                c=np.cos(np.deg2rad(data[:,i]));s=np.sin(np.deg2rad(data[:,i])); i+=1
                A=np.zeros_like(q);b=(a+1)%3;d=(a+2)%3
                A[:,a,a]=1;A[:,b,b]=A[:,d,d]=c;A[:,b,d]=-s;A[:,d,b]=s
                q=q@A
            if len(stack)>1:
                par=stack[-2]; P[name]=P[par]+R[par]@off;R[name]=R[par]@q
            else:P[name]=data[:,:3]@C.T;R[name]=q
    assert i==data.shape[1]
    scale=.827/sum(np.linalg.norm(P['Left'+a][0]-P['Left'+b][0]) for a,b in [('Leg','UpLeg'),('Foot','Leg')])
    return {n:p*scale for n,p in P.items()},R,dt
if __name__=='__main__':
    for key,a,b in [('02_01',104,236),('02_03',29,120),('02_08',135,320),('02_09',130,300)]:
        P,R,dt=read(key)
        if key=='02_01':print(list(P))
        print(key,'hip, Lfoot Rfoot Rhand (relative), facing')
        for i in range(a-1,b,10 if key!='02_09' else 25):
            h=P['Hips'][i];print(i+1,*np.round(np.r_[h,*[P[n][i]-h for n in ['LeftFoot','RightFoot','RightHand']],R['Hips'][i,:2,0]],2))
