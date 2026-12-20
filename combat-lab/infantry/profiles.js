import {ground,wrap} from '../../sim.js'
import {clipId} from './fixtures.js'
import {add,sub,dot,mix,unit,segment,disk,quant} from './geometry.js'

// B has no dependency on C. Parameters describe four deliberately coarse
// actions. The index runs from W-3 to W+1. X forward, Y up, Z across.
const presses=[[.32,1,-.4],[.46,1.1,-.4],[.73,1.18,-.29],[1.05,1.2,.04],[1,1.12,.1]]
const cut=[[.12,.94,.37,-1.18],[.39,1.02,.34,-.64],[.84,1.04,.3,-.14],[1.08,1.1,.22,.05],[1.1,1.09,.23,.29]]
const overhead=[[.08,1.28,.32,3.5],[.27,1.4,.37,3.2],[.42,1.47,.37,2.52],[.86,.82,.26,.7],[.89,.8,.24,.52]]
const extension=[1.71,1.82,2.12,2.5,2.39]
function key(rows,t){
  const i=Math.max(0,Math.min(3,Math.floor(t+3)))
  return rows[i].map((x,j)=>x+(rows[i+1][j]-x)*(t+3-i))
}
const upright=p=>[p,add(p,[0,1,0]),add(p,[1,0,0])]
export function coarse(k,t){
  if(k===6)return upright(key(presses,t))
  if(k>6){
    const x=key(extension.map(x=>[x]),t)[0],y=1.17+t*.035
    return [[x-2.345,y-.2,.31],[x-.20,y-.015,.185],[x,y,.17]]
  }
  const [x,y,z,a]=key(k===2?overhead:cut,t)
  const base=[x,y,z]
  const end=k===2?add(base,[Math.cos(a),Math.sin(a),-.18],.77):
    add(base,[Math.cos(a),.52,Math.sin(a)],.68)
  return [base,mix(base,end,.72),end]
}
function sample(table,k,t,prop){
  const n=table.n,i=Math.min(4*n,Math.max(0,(t+3)*n)),j=Math.floor(i)
  const poses=table.clips[k].samples
  const a=poses[j][prop]
  if(prop==='edge')return i===j?a:mix(a,poses[j+1][prop],i-j)
  return i===j?a:a.map((p,l)=>mix(p,poses[j+1][prop][l],i-j))
}
function defense(u,t,method,table){
  const age=t-(u.animEnd??-100)
  const rest=method==='C'?table.idle:upright([.57,.92,.11])
  if(age<=-4||age>=2)return rest
  // Crossfade to the nearest known pose across the two data boundaries.
  // Switching the disk instantaneously could manufacture a shield sweep.
  const k=clipId(u,u.animEnd),time=Math.max(-3,Math.min(1,age))
  const pose=method==='C'?sample(table,k,time,'shield'):
    k===6?coarse(6,time):upright([.48,.68,-.29])
  const weight=Math.min(1,age+4,2-age)
  return weight===1?pose:pose.map((p,i)=>mix(rest[i],p,weight))
}
const lerp=(a,b,t)=>a+t*(b-a)
export function position(win,i,t,lock=false){
  const j=Math.min(3,Math.floor(t+3)),f=t+3-j
  const a=win.frames[j][i],b=win.frames[j+1][i]
  const x=lerp(a.x,b.x,f),z=lerp(a.z,b.z,f)
  const yaw=lock?win.frames[1][i].a:a.a+wrap(b.a-a.a)*f
  const c=a.sign*Math.cos(yaw),s=a.sign*Math.sin(yaw),h=ground(x,z)
  const world=([dx,y,dz])=>[quant(x+c*dx-s*dz),quant(h+y),quant(z+c*dz+s*dx)]
  return {world,centre:[x,h,z],forward:[c,0,s],u:f===0?a:b}
}
export function possible(win){
  // The maximum radius of all weapon or shield points is under 3 m.
  // Include the swept root bounds, not only each person's final position.
  const span=(i,k)=>{
    const a=win.frames.map(f=>f[i][k])
    return [Math.min(...a),Math.max(...a)]
  }
  const spanX=span(win.id,'x'),spanZ=span(win.id,'z')
  const overlaps=(a,b)=>a[0]<=b[1]+4.5&&b[0]<=a[1]+4.5
  return win.frames[3].filter(v=>v.id!==win.id&&v.k<=2&&(!v.dead||v.dead>=win.w-3)&&
    overlaps(spanX,span(v.id,'x'))&&overlaps(spanZ,span(v.id,'z'))).map(u=>u.id)
}
export function shape(win,options,t){
  const {method,table,lock,candidates,observed}=options
  const k=win.clip,p=position(win,win.id,t,lock)
  const raw=observed?.get(t)
  if(observed&&!raw)throw Error('missing observation '+t)
  const local=raw?null:method==='B'?coarse(k,t):sample(table,k,t,'path')
  const path=raw?raw[win.id].path:local.map(p.world)
  const edge=raw?raw[win.id].edge:method==='C'&&k<6?p.world(sample(table,k,t,'edge')):null
  const [a,b,c]=path
  const parts=k>6?[segment(a,b,.019,'shaft'),segment(b,c,.032,'point')]:
    k===6?disk(path).rows.map(row=>({...row,part:'press'})):
    [segment(a,b,.032,'blade'),segment(b,c,.032,'edge')]
  const receivers=[]
  for(const i of candidates){
    const {u,world,centre,forward}=position(win,i,t)
    const spine=raw&&!options.fixedBody?raw[i].body:[world([0,.64,0]),null,world([0,1.49,0])]
    const body=segment(spine[0],spine[2],options.radius??.235,'body')
    const shield=u.k===0?disk(raw?raw[i].shield:
      defense(u,win.w+t,options.guard??method,table).map(world)):null
    const v=unit(sub(p.centre,centre))
    const face=dot(forward,v)
    const toward=shield?dot(shield.normal,v):0
    receivers.push({id:i,idx:u.idx,dead:u.dead,friend:u.team===p.u.team,body,shield,centre,
      face,toward,defends:!!shield&&face>.31&&toward>.31})
  }
  return {parts,path,edge,origin:p.centre,forward:p.forward,receivers,t}
}
