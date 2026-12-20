import {ground} from '../../terrain.js'
import {add,sub,unit,mix,segment,sweep,dot,disk,quant} from '../infantry/geometry.js'
import {basis,plateAt} from '../fit/shape.js'
import {tracks} from './tracks.js'
import {local} from '../trial/sweep.js'
export const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
export const dist=(u,v)=>Math.hypot(v.x-u.x,v.z-u.z)
export const toward=(u,v)=>Math.atan2((v.z-u.z)*u.sign||0,(v.x-u.x)*u.sign||0)
export const round=x=>quant(x,65536)
export function at(u,f,a){
  return basis(u.px+(u.x-u.px)*f,u.pz+(u.z-u.pz)*f,a??u.pa+wrap(u.a-u.pa)*f,u.sign)
}
export function silhouette(v,f,wide=false){
  const p=at(v,f),w=p.world
  const bar=(a,b,r,kind)=>segment(w(a),w(b),r,kind)
  const parts=[]
  if(v.mounted){
    parts.push(bar([-.62,1.12,0],[.64,1.25,0],.426,'mount'),
      bar([.58,1.31,0],[.94,1.66,0],.246,'neck'),
      bar([0,1.63,0],[.10,2.19,0],.272,'rider'))
  }else if(v.fall&&!v.up)parts.push(bar([-.4,.29,0],[.42,.29,0],.25,'down'))
  else parts.push(bar([0,.47,0],[0,1.50,0],wide ? .34 : .244,'body'))
  let shield
  if(v.k===0&&v.plate)shield=disk(plateAt(v,f).map(w))
  else if(v.buckler){
    const h=v.mounted?1.84:1.23
    const centre=w([.41,h,-.36]),front=unit(sub(w([1,h,-.30]),w([0,h,0])))
    const across=[-front[2],0,front[0]]
    const rows=[-.21,-.105,0,.105,.21].map(y=>{
      const m=add(centre,[0,y,0]),r=Math.sqrt(.23**2-y*y)
      return segment(add(m,across,-r),add(m,across,r),.06,'shield')
    })
    shield={rows,normal:front}
  }
  if(shield)parts.push(...shield.rows)
  return {...p,parts,normal:shield?.normal}
}
export const horsePart=k=>k==='mount'||k==='neck'
export function collision(src,dst,v,l,r,step,offset,span,source,previous=null){
  let best=previous
  for(let j=0;j<l.parts.length;j++){
    const c=l.parts[j],d=r.parts[j]
    const hit=sweep(src,dst,c,d)
    if(!hit)continue
    const time=round(step-1+offset+span*hit.t)
    const kind=c.part
    if(kind==='shield'){
      const dir=unit(sub(source,mix(l.centre,r.centre,hit.t)))
      const flat=unit([dir[0],0,dir[2]])
      if(dot(flat,mix(l.forward,r.forward,hit.t))<=(v.buckler?.71:.31)||
        dot(flat,mix(l.normal,r.normal,hit.t))<=.31)continue
    }
    const priority=kind==='shield'?0:horsePart(kind)?2:1
    if(best&&(best.t<time||best.t===time&&best.priority<=priority))continue
    best={t:time,part:kind,who:v.id,priority,point:hit.point.map(x=>quant(x,1e4)),
      normal:hit.normal.map(x=>quant(x)),source:quant(hit.source),initial:hit.t===0}
  }
  return best
}
// Ties use team-relative roster slots. No global-id priority under rotation.
export function earlier(a,b,u,units){
  if(!b)return a
  if(!a)return b
  const rank=h=>(units[h.who].team===u.team?0:1)*10000+h.priority*100+units[h.who].idx
  return b.t<a.t||b.t===a.t&&rank(b)<rank(a)?b:a
}
export function line(key,t){
  if(key.startsWith('foot')){
    const [a,,c]=local(Number(key.slice(4)),t)
    return [a,c]
  }
  const frames=tracks[key],d=Math.max(0,Math.min(12,(3+t)*4))
  const i=Math.min(11,Math.floor(d)),f=d-i
  return [0,1].map(j=>mix(frames[i][j],frames[i+1][j],f))
}
export function weapon(s,u,t,f){
  const p=at(u,f,s.axis)
  const [hand,tip]=line(s.key,t-s.end).map(p.world)
  const axis=unit(sub(tip,hand))
  const lance=s.mode==='charge'||s.mode==='point'||s.mode==='pike'
  const blade=segment(lance?add(tip,axis,s.mode==='pike'?-.20:-.22):add(hand,axis,.105),tip,lance?.032:.036,'attack')
  return {hand,blade,shaft:lance?segment(hand,blade.a,.02,'shaft'):null,root:p.centre,forward:p.forward}
}
export function arrowAt(a,t){
  const f=Math.max(0,Math.min(1,(t-a.start)/(a.end-a.start)))
  const v=a.flight
  const p=mix(v.start,v.end,f)
  p[1]+=v.rise*f*(1-f)
  return p
}
export function flight(u,a,v){
  const d=Math.max(.8,dist({x:a.sx,z:a.sz},a)),x=(a.x-a.sx)/d,z=(a.z-a.sz)/d
  const h=ground(a.sx,a.sz)+(a.riding?2.18:1.44)
  const y=ground(a.x,a.z)+(v.mounted?1.96:v.fall&&!v.up?.42:1)
  const pin=w=>w.map(e=>quant(e,1e7))
  return {start:pin([a.sx+.72*x,h,a.sz+.72*z]),end:pin([a.x,y,a.z]),rise:.01225*(a.end-a.start)**2}
}
