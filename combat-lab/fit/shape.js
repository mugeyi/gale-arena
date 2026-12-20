import {keys} from '../trial/keys.js'
import {local,frame as previous,guardAt} from '../trial/sweep.js'
import {add,sub,mix,unit,dot,cross,segment,disk,quant} from '../infantry/geometry.js'
import {ground} from '../../terrain.js'
import {pose as fine} from './edge.js'

export const rear=1.035,tip=2.361,spacing=.424
// Dimensions in the R4 weapon frame. Displace the wood through a pair of
// stationary hand sockets exactly once at preparation, never during thrust.
export function pike(s,age){
  const [hand,,point]=local(s.clip,age)
  const original=unit(sub(point,hand)),grip=s.grip
  const a=s.yaw,c=Math.cos(a),z=Math.sin(a)
  const axis=[c*original[0]-z*original[2],original[1],z*original[0]+c*original[2]]
  const at=x=>add(hand,axis,x-grip)
  return {path:[at(s.fit.tail?-rear:grip),at(tip-.20),at(tip)],
    hand,fore:add(hand,axis,spacing),axis,original}
}
function plate(p,up,n){
  const normal=unit(n)
  return [p,add(p,unit(cross(cross(normal,up),normal))),add(p,normal)]
}
const walk=plate([.65,.96,-.16],[0,1,0],[.72,.25,-.65])
const run=plate([.02,.76,-.48],[0,1,0],[.04,.22,-.97])
function orthogonal(rows){
  const [p,u,n]=rows
  return plate(p,sub(u,p),sub(n,p))
}
export function posture(v,t,raised=true){
  const s=v.stroke
  const speed=Math.min(2.35,Math.hypot(v.vx,v.vz))
  const ready=keys.idle.map(p=>add(p,[0,.12,-.09],raised?1:0))
  const rest=orthogonal(ready.map((p,i)=>speed<1?mix(p,walk[i],speed):mix(walk[i],run[i],(speed-1)/1.35)))
  if(!s||s.cancelled||s.clip>6)return rest
  const age=t-s.end
  if(age<=-4||age>=2)return rest
  // Preserve both the inclination and the outward direction. Even a
  // compact swing cannot keep a raised disk when its measured hand drops.
  const p=local(s.clip,age,'shield'),w=Math.min(1,age+4,2-age)
  return orthogonal(p.map((x,i)=>mix(rest[i],x,w)))
}
export function plates(b,live){
  if(!b.trial.fit?.pose)return
  for(const v of live)if(v.k===0){
    const now=posture(v,b.tick,!b.trial.fit.rest)
    v.plate={now,previous:v.plate?.now??now}
  }
}
export function plateAt(v,f){
  return orthogonal(v.plate.previous.map((p,i)=>mix(p,v.plate.now[i],f)))
}
export function basis(x,z,a,sign){
  const c=sign*Math.cos(a),s=sign*Math.sin(a),h=ground(x,z)
  const world=([dx,y,dz])=>[quant(x+c*dx-s*dz),quant(h+y),quant(z+s*dx+c*dz)]
  return {centre:[x,h,z],world,forward:[c,0,s]}
}
function here(v,f,axis){
  const da=v.a-v.pa
  return basis(v.px+(v.x-v.px)*f,v.pz+(v.z-v.pz)*f,axis??v.pa+Math.atan2(Math.sin(da),Math.cos(da))*f,v.sign)
}
export function weapon(s,age,p){
  const k=s.clip
  if(k>=7&&s.fit.grip){
    const pose=pike(s,age)
    const path=pose.path.map(p.world),[a,b,c]=path
    return {path,parts:[segment(a,b,.019,'shaft'),segment(b,c,.032,'point')],
      hand:p.world(pose.hand),fore:p.world(pose.fore)}
  }
  if(k>=7){
    const path=local(k,age)
    const phase=Math.min(1,Math.max(0,(age+3)/3))
    const shift=s.mode==='short'?[.24+1.50*phase-path[2][0],0,-.10]:[-.65*(1-phase),0,-.04]
    const [a,b,c]=path.map(v=>p.world(add(v,shift)))
    return {path:[a,b,c],parts:[segment(a,b,.019,'shaft'),segment(b,c,.032,'point')]}
  }
  if(s.fit.edge&&k<6){
    const {a,mid,c,edge}=fine(k,age)
    return {path:[p.world(a),p.world(mid),p.world(c)],parts:[segment(p.world(a),p.world(c),.032,'blade')],
      edge:sub(p.world(add(mid,edge)),p.world(mid))}
  }
  const path=local(k,age).map(p.world)
  if(k===6)return {path,parts:disk(path).rows.map(x=>({...x,part:'press'}))}
  return {path,parts:[segment(path[0],path[2],.032,'blade')],edge:sub(p.world(local(k,age,'edge')),path[1])}
}
export const body=p=>segment(p.world([0,.64,0]),p.world([0,1.49,0]),.235,'body')
export function frame(u,others,tick,f,dynamic=true,lift=true){
  const s=u.stroke
  if(!s.fit)return previous(u,others,tick,f,dynamic,lift)
  const t=tick-1+f
  const p=here(u,f,s.axis),pose=weapon(s,t-s.end,p)
  const receivers=others.map(v=>{
    const q=here(v,f)
    const shieldFrame=v.k===0&&dynamic?(s.fit.pose?plateAt(v,f):guardAt(v,t,lift)):null
    const shield=shieldFrame?disk(shieldFrame.map(q.world)):null
    const incoming=unit(sub(p.centre,q.centre))
    return {id:v.id,idx:v.idx,friend:v.team===u.team,body:body(q),shield,centre:q.centre,
      face:dot(q.forward,incoming),toward:shield?dot(shield.normal,incoming):0}
  })
  return {t,...pose,receivers,forward:p.forward,centre:p.centre}
}
