"""Calibrated FK with equipment-specific corrections. Blender X forward, Y left."""
from mathutils import Vector as V, Matrix as M
from math import sin, cos, atan2
import numpy as np

def turn(a,axis='Z'):
    return M.Rotation(float(a),3,axis)

def smooth(x):
    x=max(0,min(1,x))
    return x*x*(3-2*x)

def curve(f,x,y):
    # Central tangents keep angular velocity continuous through authored poses.
    i=int(np.clip(np.searchsorted(x,f)-1,0,len(x)-2))
    width=x[i+1]-x[i]
    t=min(1,max(0,(f-x[i])/width))
    def slope(k):
        a,b=max(0,k-1),min(len(x)-1,k+1)
        return width*(y[b]-y[a])/(x[b]-x[a])
    return y[i]+(y[i+1]-y[i])*smooth(t)+t*(1-t)*((1-t)*slope(i)-t*slope(i+1))

def pulse(f,start,peak,end):
    return smooth((f-start)/(peak-start))*smooth((end-f)/(end-peak))

def torso(hip,delta,shift,f,run,cut,armed,reach):
    # The original BVH shoulder channels are rigid relative to Spine1.
    # Infer protraction from arm travel, not a periodic function of time.
    load=pulse(f,155,181,215) if cut else 0
    drive=pulse(f,185,220,274) if cut else 0
    follow=pulse(f,223,253,319) if cut else 0
    if armed and cut:
        shift+=V((-.067*load+.086*drive+.036*follow,-.036*load+.048*drive,-.09*load-.027*drive-.055*follow))
        hip=turn(-.19*load+.152*drive-.10*follow).to_quaternion()@hip
    result={'Pelvis':hip}
    for n,src,w in [('Lumbar','LowerBack',.32),('Spine','Spine',.68),('Thorax','Spine1',1),
                    ('Neck','Neck',.62),('Atlas','Neck1',.29),('Head','Head',0)]:
        q=delta(src)
        if n in ('Neck','Atlas','Head'):
            q=q@turn({'Head':.49 if run else .39,'Atlas':.27,'Neck':.13}[n],'Y').to_quaternion()
        if armed:
            if cut:
                yaw=-.19*pulse(f,161,193,220)+.15*pulse(f,206,236,278)-.16*smooth((f-274)/45)
                tilt=.15*load+.215*drive+.083*follow
                bank=-.1*load+.109*follow
            else:
                yaw=.36*reach
                tilt=.113 if run else .05
                bank=-.095*reach
            q=turn(w*yaw).to_quaternion()@q@(turn(w*tilt,'Y')@turn(w*bank,'X')).to_quaternion()
        result[n]=q
    return result

def shoulder(chest,arm,fore,d,armed,cut,f):
    # Separate the upper-arm excursion in the moving rib cage.
    swing=chest.inverted()@(fore-arm)
    pro=.54*swing.x
    rise=.48*(swing.z+.26)
    if armed:
        pro+=.106 if d>0 else .046
        rise+=.072 if d>0 else .028
        if cut and d<0:
            pro+=.22*pulse(f,202,232,270)-.10*pulse(f,158,189,216)
            rise+=.095*pulse(f,220,254,301)
    return chest@((turn(-d*pro)@turn(d*rise,'X')).to_quaternion())

def carry(chest,arm,elbow,wrist,hand,previous,d,run):
    # Retain swing in the shoulder frame; bend the elbow to carry the load.
    u=chest.inverted()@(elbow-arm).normalized()
    v=chest.inverted()@(wrist-elbow).normalized()
    movement=chest.inverted()@(wrist-arm)
    lag=chest.inverted()@(previous-wrist)
    if d>0:
        upper=V((.31+.78*u.x,.39+.34*u.y,-.98+.34*(u.z+1))).normalized()
        lower=V((.92+.39*v.x,-.16+.32*v.y,.30+.40*v.z)).normalized()
        grip=turn(.16-.53*movement.x-.51*lag.x)@turn(-.18+.5*movement.z+.18,'Y')@turn(.24*v.y,'X')
    else:
        upper=V((.02+u.x*1.03,-.27+.44*u.y,u.z)).normalized()
        lower=V((.85+.24*v.x,.02+.25*v.y,.06+.52*v.z+.56*movement.x)).normalized()
        grip=turn(-.32+.55*movement.x)@turn(.47+.87*movement.x+.95*lag.x+.16*hand,'Y')@turn(.2*v.y,'X')
    return chest@upper,chest@lower,chest.to_matrix()@grip

def slash(f,d,wrist):
    if d>0:
        clear=smooth((f-191)/39)*(1-smooth((f-267)/51))
        guard=pulse(f,155,184,218)
        target=V((.31+.19*wrist.x-.36*clear,.41+.20*wrist.y+.117*clear,.28+.28*wrist.z-.14*clear+.086*guard))
        return target,turn(.21-.35*clear+.14*guard)@turn(-.15+.18*clear,'Y')
    lift=smooth((f-230)/34)
    coil=pulse(f,155,188,217)
    push=pulse(f,209,233,263)
    settle=smooth((f-268)/51)
    target=V((wrist.x*1.16+.05+.116*lift+.12*push,wrist.y*1.03-.067-.123*lift,
              wrist.z*1.16+.04+.086*lift+.205*coil-.036*push))
    target=V((.17,-.365,.18)).lerp(target,smooth((f-155)/29))
    target=target.lerp(V((.31,-.335,.215)),settle)
    x=[155,180,201,218,233,247,265,290,319]
    yaw=curve(f,x,[-.48,-2.15,-2.19,-1.26,0,.84,1.32,.63,-.19])
    tilt=curve(f,x,[.7,.73,1.48,1.87,1.45,1.21,.68,.31,.52])
    return target,turn(yaw)@turn(tilt,'Y')@turn(-.36-.45*push)
