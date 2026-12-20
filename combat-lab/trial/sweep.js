import {keys} from './keys.js'
import {interval} from '../infantry/judge.js'
import {classify} from '../infantry/edge.js'
import {add,mix,sub,dot,unit,quant,segment,disk} from '../infantry/geometry.js'
import {ground} from '../../terrain.js'

const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const blend=(a,b,t)=>a.map((p,i)=>mix(p,b[i],t))
export function local(k,t,field='path'){
  const f=Math.max(0,Math.min(7,t<0?(t+3)*2:t+6)),i=Math.min(6,Math.floor(f))
  const rows=keys.clips[k],a=rows[i][field],b=rows[i+1][field]
  return field==='edge'?mix(a,b,f-i):blend(a,b,f-i)
}
// Use the same grip-to-point vector. Move the starting point behind the
// face of a waiting shield. Short grip sacrifices extension at the far end.
export function pathFor(s,t){
  const path=local(s.clip,t)
  if(s.clip<7)return path
  const phase=Math.min(1,Math.max(0,(t+3)/3))
  const x=path[2][0]
  const shift=s.mode==='short'?
    [.24+1.50*phase-x,0,-.10]:[-(s.pull??.65)*(1-phase),0,s.pull===0?0:-.04]
  return path.map(p=>add(p,shift))
}
// Defensive stance hypothesis, independently testable against the captured
// resting hand. Translate the complete frame without changing disk radius.
const raised=keys.idle.map(p=>add(p,[0,.22,-.10]))
export function guardAt(u,t,lift=true){
  const rest=lift?raised:keys.idle
  const s=u.stroke
  if(!s||s.cancelled||s.clip>6||s.mode==='counter'||s.mode==='compact')return rest
  const age=t-s.end
  if(age<=-4||age>=2)return rest
  return blend(rest,local(s.clip,age,'shield'),Math.min(1,age+4,2-age))
}

function basis(u,f,axis){
  const x=u.px+(u.x-u.px)*f,z=u.pz+(u.z-u.pz)*f
  const a=axis??u.pa+wrap(u.a-u.pa)*f
  const c=u.sign*Math.cos(a),s=u.sign*Math.sin(a),y=ground(x,z)
  const world=([dx,h,dz])=>[quant(x+c*dx-s*dz),quant(y+h),quant(z+s*dx+c*dz)]
  return {world,centre:[x,y,z],forward:[c,0,s]}
}
// Both endpoints belong to the current physics step. No future tick or
// visual skeleton can participate in the decision.
export function frame(u,others,tick,f,dynamic,lift=true){
  const s=u.stroke,t=tick-1+f,age=t-s.end
  const {world,centre,forward}=basis(u,f,s.axis)
  const path=pathFor(s,age).map(world)
  const [a,b,c]=path
  const parts=s.clip>6?[segment(a,b,.019,'shaft'),segment(b,c,.032,'point')]:
    s.clip===6?disk(path).rows.map(row=>({...row,part:'press'})):
    [segment(a,c,.032,'blade')]
  const edge=s.clip<6?sub(world(local(s.clip,age,'edge')),b):null
  const receivers=others.map(v=>{
    const q=basis(v,f)
    const body=segment(q.world([0,.64,0]),q.world([0,1.49,0]),.235,'body')
    const shield=dynamic&&v.k===0?disk(guardAt(v,t,lift).map(q.world)):null
    const incoming=unit(sub(centre,q.centre))
    return {id:v.id,idx:v.idx,friend:v.team===u.team,body,shield,
      face:dot(q.forward,incoming),toward:shield?dot(shield.normal,incoming):0}
  })
  return {t,parts,receivers,forward,path,edge,centre}
}

function edgeTest(a,b,h){
  const material=f=>{
    const v=f.receivers.find(r=>r.id===h.who)
    const other=h.bar<0?v.body:v.shield.rows[h.bar]
    return sub(mix(f.path[0],f.path[2],h.source),mix(other.a,other.b,h.receiver))
  }
  const p=(h.t-a.t)/(b.t-a.t)
  const axis=mix(sub(a.path[2],a.path[0]),sub(b.path[2],b.path[0]),p)
  const velocity=sub(material(b),material(a)).map(x=>x*20/(b.t-a.t))
  return classify(axis,mix(a.edge,b.edge,p),velocity,h.normal,h.source)
}

export function scan(b,u,live){
  const s=u.stroke
  const others=live.filter(v=>v!==u&&v.k<=2&&
    Math.abs(u.x-v.x)<4.5&&Math.abs(u.z-v.z)<4.5)
  const sample=f=>frame(u,others,b.tick,f,b.trial.guard,b.trial.lift)
  let a=sample(0)
  for(let i=1;i<=2;i++){
    const z=sample(i/2)
    const forward=s.clip<7||dot(sub(z.path[2],a.path[2]),a.forward)>1e-6
    const {best,passive}=interval({w:0,target:s.target},a,z,forward,s.end-3)
    if(passive&&(!best||passive.t<=best.t)){
      s.passive??=passive
      if(passive.outer==='shield')s.barrier??=passive
    }
    if(best){
      if(best.code==='body'&&s.barrier)return {...s.barrier,behindShield:true}
      if(s.clip>6&&['body','shield'].includes(best.code)){
        best.alignment=quant(dot(a.forward,best.normal))
        if(best.initial||best.alignment<.25)
          return {...best,code:best.initial?'overlap':'side'}
      }
      if(s.clip<6&&['body','shield'].includes(best.code))best.edge=edgeTest(a,z,best)
      return best
    }
    a=z
  }
  return null
}
