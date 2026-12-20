import {capture,bake} from './bake.mjs'
import {suite,commandRun,encounter,commandCases} from './fixtures.js'
import {possible,shape} from './profiles.js'
import {judge,modes} from './judge.js'
import {bladeContact} from './edge.js'
import {sub,len,closest,quant} from './geometry.js'
import {check,meta,outputDirectory,hash,save} from './identity.mjs'
import assert from 'node:assert/strict'

// This pass intentionally observes the working presentation, including
// context-dependent IK, locomotion, and feedback from the A-only events.
// It is never called by B, C or by the simulation.
function record(rig,w,table,n){
  const candidates=possible(w),observed=new Map()
  const end=w.frames[3][w.id].dead===w.w?0:1
  let err=0,maxError=0,at=0,squared=0,count=0
  const geom={method:'C',table,candidates}
  let clip=null,minGap=null,prev=null,peak={step:0}
  const trace=[]
  for(let i=-3*n;i<=end*n;i++){
    const t=i/n,sample=rig.at(w.w+t,w.id,false),a=sample(w.id,i===0?w.target:null)
    if(!a.path)throw Error('missing active weapon at '+(w.w+t))
    if(!t)clip=a.clip
    if(!w.commander)assert.equal(a.clip,'Act_'+String(w.clip).padStart(2,'0')+'/upper')
    err=Math.max(err,a.err)
    const tip=a.path[w.clip===6?0:2]
    const step=prev?len(sub(tip,prev)):0
    if(step>peak.step)peak={step,t,speed:step*n*20}
    prev=tip
    if(!(i%(n/16)))trace.push({t,path:a.path,edge:a.edge})
    const row={[w.id]:a}
    for(const id of candidates){
      const r=sample(id)
      row[id]={body:r.body,shield:r.shield}
    }
    observed.set(t,row)
    if(w.commander){
      const body=row[w.target].body
      const d=closest(a.path[0],a.path[2],body[0],body[2]).gap-.235-.032
      if(!minGap||d<minGap.gap)minGap={t,gap:quant(d)}
    }else{
      const k=w.clip===6?0:2
      const e=len(sub(a.path[k],shape(w,geom,t).path[k]))
      if(e>maxError){maxError=e;at=t}
      squared+=e*e;count++
    }
  }
  // Probe both sides of each integer seam. Never label a chord through
  // a rendering jump as reliable evidence for a weapon contact.
  const seams=[]
  for(let t=-3;t<end;t++){
    const before=observed.get(t)[w.id],k=w.clip===6?0:2
    const sample=rig.at(w.w+t+1/4096,w.id,false)
    const after=sample(w.id)
    const delta=(p,q)=>len(sub(p,q))
    const tip=delta(before.path[k],after.path[k])
    let other=0
    for(const id of candidates){
      const a=observed.get(t)[id],b=sample(id)
      other=Math.max(other,delta(a.body[0],b.body[0]),delta(a.body[2],b.body[2]))
      if(a.shield&&b.shield)for(let j=0;j<3;j++)other=Math.max(other,delta(a.shield[j],b.shield[j]))
    }
    const path=Math.max(...before.path.map((p,i)=>delta(p,after.path[i])))
    const coarse=delta(before.path[k],observed.get(t+1/n)[w.id].path[k])
    seams.push({t,tip:quant(tip),coarse:quant(coarse),path:quant(path),other:quant(other),flag:Math.max(path,other)>.02,
      speeds:[before.travel,after.travel],legs:[before.legs,after.legs]})
  }
  const options={...geom,n,observed}
  const result={}
  for(const key of ['instant','window','early']){
    const hit=judge(w,{...options,...modes[key]})
    const edge=bladeContact(w,table,hit,options)
    const {from,to}=modes[key]
    const unstable=seams.some(s=>s.flag&&s.t>=from&&s.t<to)
    const bridge=seams.some(s=>s.flag&&hit.t>s.t&&hit.t<=s.t+1/n)
    result[key]={hit,edge,unstable,bridge,fixed:judge(w,{...options,...modes[key],fixedBody:true})}
  }
  const deviation=count?{max:quant(maxError),rms:quant(Math.sqrt(squared/count)),at}:null
  const mark=observed.get(0)
  const radii=[.20,.27].map(radius=>judge(w,{...options,...modes.window,radius}).code)
  return {clip,err,deviation,minGap,samples:observed.size,mark,peak,trace,radii,seams,...result}
}
function witness(key,source,table,n){
  const {run,windows}=source
  const rig=capture(run),rows=[]
  for(const [i,w] of windows.entries()){
    // Separate labels for post-casualty display: at the fatal frame the
    // renderer may already have retired the hand-held instance.
    if(w.invalid||w.frames[3][w.id].dead===w.w)continue
    if(['trio','ranks','twoRows','mixed'].includes(key)&&i>=3)continue
    rows.push({key,i,w:w.w,id:w.id,target:w.target,action:w.clip,A:w.A,...record(rig,w,table,n)})
  }
  rig.dispose()
  return rows
}
export function observeAll(table,n=64){
  const out=[]
  for(const {key,input} of Object.values(suite)){
    out.push(...witness(key,encounter(input),table,n))
    if(import.meta.main)console.log(key,out.length)
  }
  for(const key of Object.keys(commandCases))out.push(...witness(key,commandRun(key),table,n))
  return out
}
if(import.meta.main){
  const folder=outputDirectory('pose')
  const table=bake()
  const rows=observeAll(table)
  check()
  save(folder,'poses.json',{build:meta.build,source:meta.base.build,table:hash(table),rows})
  console.log(rows.length,hash(rows))
}
