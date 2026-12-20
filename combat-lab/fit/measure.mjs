import assert from 'node:assert/strict'
import {meta,read,out,hash} from '../trial/identity.mjs'
import {frame,tip,spacing} from './shape.js'
import {run} from '../trial/run.js'
import {trials} from '../trial/cases.js'
import {add,mix,sub,len,unit,dot,quant} from '../infantry/geometry.js'
import {frame as oldFrame} from '../trial/sweep.js'
import {cast,probe} from './probes.js'
import {contact} from './edge.js'
const {capture}=await import('./observer.mjs')
const save=out('motion'),table=JSON.parse(read('full-tracks.json'))
assert.equal(hash(table),meta.trajectory)
function stats(x){
  if(!x.length)return {n:0}
  const a=x.slice().sort((a,b)=>a-b)
  const rms=quant(Math.sqrt(a.reduce((n,v)=>n+v*v,0)/a.length),100)
  return {n:a.length,rms,p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)}
}
const mm=(a,b)=>quant(len(sub(a,b))*1000,10)
const angle=(a,b)=>quant(Math.acos(Math.max(-1,Math.min(1,dot(unit(a),unit(b)))))*180/Math.PI,10)
const compact=h=>h?{type:h.edge.type,t:h.t,source:h.source,initial:h.initial,
  cap:h.edge.cap,reliable:h.edge.trustworthy,earlier:h.edge.earlier,point:h.point}:null
const probes=[],groups={}
for(const clip of [1,3,4,5])for(let i=1;i<=24;i++)for(const f of [.3,.5,.7,.8,.9])for(let d=0;d<4;d++){
  const centre=probe(clip,i,f,d*Math.PI/2)
  const simple=compact(cast(clip,centre,.06,null,2))
  const candidate=compact(cast(clip,centre,.06))
  const reference=compact(cast(clip,centre,.06,table,64))
  probes.push({clip,i,f,d,centre,simple,candidate,reference})
}
const reserved=[]
for(const clip of [1,3,4,5])for(let i=.5;i<24;i+=2)for(const f of [.22,.62,.87])
  for(let d=0;d<4;d++)for(const radius of [.044,.11]){
    const centre=probe(clip,i,f,(d+.25)*Math.PI/2,radius,table)
    reserved.push({clip,i,f,d,radius,centre,simple:compact(cast(clip,centre,radius,null,2)),
      candidate:compact(cast(clip,centre,radius)),reference:compact(cast(clip,centre,radius,table,64))})
  }
const independent=[]
for(const clip of [1,3,4,5])for(let i=.25;i<24;i+=1.5)for(const f of [.34,.73,.94])
  for(let d=0;d<4;d++)for(const radius of [.052,.145]){
    const centre=probe(clip,i,f,(d-.33)*Math.PI/2,radius,table)
    independent.push({clip,i,f,d,radius,centre,simple:compact(cast(clip,centre,radius,null,2)),
      candidate:compact(cast(clip,centre,radius)),reference:compact(cast(clip,centre,radius,table,64))})
  }
// Separate irregular positions after both deterministic regression grids.
const scatter=[],seed=1705
let state=seed
const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)
for(const clip of [1,3,4,5])for(let j=0;j<512;j++){
  const i=1/8+Math.floor(random()*192)/8,f=.15+.85*random(),angle=2*Math.PI*random()
  const radius=.04+.195*random(),centre=probe(clip,i,f,angle,radius,table)
  scatter.push({clip,i,f,angle,radius,centre,simple:compact(cast(clip,centre,radius,null,2)),
    candidate:compact(cast(clip,centre,radius)),reference:compact(cast(clip,centre,radius,table,64))})
}
const cmp=(key,samples=probes)=>{
  const clean=samples.filter(x=>x.reference&&!x.reference.initial)
  const both=clean.filter(x=>x[key]&&!x[key].initial)
  const reliable=both.filter(x=>x[key].reliable)
  return {clean:clean.length,both:both.length,
    earlier:both.filter(x=>x[key].earlier).length,
    changed:both.filter(x=>x[key].type!==x.reference.type).length,
    timeMs:stats(both.map(x=>50*Math.abs(x[key].t-x.reference.t))),
    trusted:reliable.length,disagree:reliable.filter(x=>x[key].type!==x.reference.type).length,
    flatAtFull:both.filter(x=>x.reference.type==='flat'&&
      (key==='candidate'?x[key].reliable:['trueEdge','falseEdge','thrust'].includes(x[key].type))).length,
    edgeCounts:Object.fromEntries(['trueEdge','falseEdge','flat','thrust'].map(type=>
      [type,both.filter(x=>x.reference.type===type&&x[key].type===type).length]))}
}
for(const type of ['trueEdge','falseEdge','flat','thrust']){
  const x=probes.find(p=>p.candidate?.type===type&&p.reference?.type===type&&
    !p.candidate.initial&&!p.reference.initial&&(type==='flat'||p.candidate.reliable)&&
    (type==='thrust'||p.candidate.source<.90))
  if(x)groups[type]=x
}
assert(groups.trueEdge&&groups.falseEdge&&groups.flat)
for(const [v,n,type] of [[[0,4,0],[0,1,0],'trueEdge'],[[0,-4,0],[0,-1,0],'falseEdge'],
  [[0,0,4],[0,0,1],'flat'],[[4,0,0],[1,0,0],'thrust']]){
  assert.equal(contact([1,0,0],[0,1,0],v,n,1).type,type)
}
const controls={simple:cmp('simple'),candidate:cmp('candidate'),groups,
  reserved:{simple:cmp('simple',reserved),candidate:cmp('candidate',reserved)},
  independent:{simple:cmp('simple',independent),candidate:cmp('candidate',independent)},
  scatter:{simple:cmp('simple',scatter),candidate:cmp('candidate',scatter)}}
assert.equal(controls.candidate.flatAtFull,0)
const regression=reserved.find(x=>x.clip===4&&x.i===6.5&&x.f===.87&&x.d===3&&x.radius===.044)
assert.equal(regression.reference.type,'flat')
assert.equal(regression.candidate.cap,.5)
for(const [clip,i,d,radius] of [[1,19.75,2,.145],[3,22.75,0,.052]]){
  const x=independent.find(y=>y.clip===clip&&y.i===i&&y.f===.73&&y.d===d&&y.radius===radius)
  assert.equal(x.reference.type,'flat')
  assert(x.candidate.earlier.t<x.candidate.t)
  assert.equal(x.candidate.cap,.5)
}
assert.equal(controls.independent.candidate.flatAtFull,0)
save('edges.json',{build:meta.build,table:meta.trajectory,controls,probes,reserved,independent,seed,scatter})

const keys=['front','trading','variants','answer','crowd','expose','narrow','slide','press','staff','middle',
  'short','closePike','clear','crossPike','retire','advance','ranks','lineFight','lines','tail','sideRoom',
  'offset','level','gather','twoSides','shoulder','tight','interval','stagger','shieldTip','backRow','repeat']
const rows=[]
for(const key of keys)for(const branch of ['V','F']){
  const r=run(trials[key].input,branch),rig=capture(r)
  for(const n of r.notes.filter(n=>n.hit?.point&&n.hit.t>=n.tick-1&&n.hit.t<=n.tick).slice(0,12)){
    const {tick,id,target,hit,mode,clip}=n
    const b=r.tape.seek(tick),u=b.units[id],v=b.units[target],s=u.stroke
    const t=hit.t,f=t-tick+1
    const at=frame(u,[v],tick,f),before=oldFrame(u,[v],tick,f,true)
    const render=rig.at(t,id,false),actual=render(id),received=render(target)
    const row={key,branch,tick,id,target,t,mode,clip,code:n.code,actual:actual.clip,receiver:received.clip,
      point:hit.point,matched:actual.clip==='Act_'+String(clip).padStart(2,'0')+'/upper'&&!!actual.path}
    if(received.shield&&at.receivers[0].shield){
      const sh=at.receivers[0].shield,old=before.receivers[0].shield
      const [centre,,out]=received.shield,dir=sub(out,centre)
      row.shield={centre,proxy:sh.centre,normal:sh.normal,dir,travel:received.travel,
        gap:mm(sh.centre,centre),before:mm(old.centre,centre),angle:angle(sh.normal,dir),oldAngle:angle(old.normal,dir)}
    }
    if(row.matched){
      const j=clip===6?0:2
      const p=actual.path[j]
      Object.assign(row,{observed:p,proxy:at.path[j],gap:mm(at.path[j],p),before:mm(before.path[j],p)})
      if(clip>=7&&branch==='F'){
        // Independent post-processing of observed sockets. This tests a
        // possible animation handoff, not the pose currently rendered.
        const hand=actual.path[0],d=unit(sub(p,hand)),c=Math.cos(s.yaw),z=Math.sin(s.yaw)
        const dir=[d[0]*c-d[2]*z,d[1],d[0]*z+d[2]*c]
        const proposed=add(hand,dir,tip-s.grip),left=add(hand,dir,spacing)
        const required=unit(sub(at.path[2],at.hand))
        const socket=add(hand,required,spacing),aligned=add(hand,required,tip-s.grip)
        row.grip={shift:s.grip,yaw:s.yaw,hand,oldLeft:actual.offhand,wantedLeft:left,proposed,
          shoulder:actual.shoulder,socket,aligned,alignedGap:mm(aligned,at.path[2]),socketShift:mm(socket,actual.offhand),
          arm:mm(socket,actual.shoulder),offhandTurn:angle(unit(sub(actual.offhand,hand)),required),
          handGap:mm(hand,at.hand),oldHandGap:mm(hand,before.path[0]),leftShift:mm(left,actual.offhand),
          seatedGap:mm(proposed,at.path[2]),originalSpacing:len(sub(actual.offhand,hand))}
      }
      if(clip<6&&hit.edge){
        const observed=sub(actual.edge,actual.path[1])
        row.bevel={type:hit.edge.type,cap:hit.edge.cap,faceGap:angle(observed,at.edge),oldGap:angle(observed,before.edge)}
      }
    }
    rows.push(row)
  }
  rig.dispose()
}
const summarize=records=>{
  const values=(object,key)=>stats(records.map(r=>(object?r[object]:r)?.[key]).filter(Number.isFinite))
  const byMode=Object.fromEntries([...new Set(records.map(r=>r.mode))].map(m=>{
    const subset=records.filter(r=>r.mode===m&&r.matched)
    const o={gap:stats(subset.map(r=>r.gap)),before:stats(subset.map(r=>r.before))}
    if(subset[0]?.grip)for(const k of ['handGap','oldHandGap','leftShift','seatedGap','alignedGap','socketShift','arm','offhandTurn'])
      o[k]=stats(subset.map(r=>r.grip[k]))
    return [m,o]
  }))
  return {n:records.length,unmatched:records.filter(r=>!r.matched).length,byMode,
    shield:Object.fromEntries(['gap','before','angle','oldAngle'].map(k=>[k,values('shield',k)])),
    edge:{angle:values('bevel','faceGap'),before:values('bevel','oldGap')}}
}
const summaries=Object.fromEntries(['V','F'].map(k=>[k,summarize(rows.filter(r=>r.branch===k))]))
save('poses.json',{build:meta.build,source:meta.trajectory,keys,summaries,rows})
console.log(controls.simple,controls.candidate,summaries.F)
