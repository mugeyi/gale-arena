import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {meta,sha,hash,out} from '../trial/identity.mjs'
import {assets} from '../trial/server.mjs'
import {run} from '../trial/run.js'
import {resolveContact} from './actions.js'
const evidence={}
function load(i,file){
  const bytes=readFileSync(join(process.argv[i],file))
  evidence[file]=sha(bytes)
  return JSON.parse(bytes)
}
const data=load(2,'cases.json'),poses=load(3,'poses.json'),edges=load(3,'edges.json'),web=load(4,'browser.json')
for(const v of [data.meta,poses,edges,web])assert.equal(v.build,meta.build)
assert.equal(web.app,assets().manifest.build)
assert.deepEqual(web.errors,[])
for(const [name,h] of Object.entries(web.shots))
  assert.equal(sha(readFileSync(join(process.argv[4],name+'.png'))),h)
const cases=Object.values(data.cases)
const count=(items,fn=x=>x.code)=>{
  const out={}
  for(const x of items){const k=fn(x);out[k]=(out[k]??0)+1}
  return out
}
const total=a=>a.reduce((s,v)=>s+v,0)
const finished=n=>!['start','measure','lock'].includes(n.code)
const blocked=n=>['ally','screen'].includes(n.code)
function group(set,branch){
  const selected=set.map(c=>c.branches[branch])
  const notes=selected.flatMap(v=>v.notes)
  const resolved=notes.filter(finished)
  const hit=resolved.filter(n=>n.block!=null)
  const edges=resolved.filter(n=>n.hit?.edge)
  const cuts=edges.filter(n=>n.hit.edge.trustworthy)
  return {n:set.length,changedHP:set.filter(c=>c.pairs[branch].hp!==-1).length,
    changedFinal:set.filter(c=>c.branches[branch].hp.some((h,i)=>h!==c.branches.F.hp[i])).length,
    started:notes.filter(n=>n.code==='start').length,measured:notes.filter(n=>n.code==='measure').length,
    routed:notes.filter(n=>n.index>0).length,completed:resolved.length,outcomes:count(resolved),
    behind:resolved.filter(n=>n.hit?.behindHand&&blocked(n)).length,
    blocked:resolved.filter(blocked).length,hits:hit.length,short:count(resolved.filter(n=>n.mode==='short')),
    edges:count(edges,n=>n.hit.edge.type),trusted:count(cuts,n=>n.hit.edge.type),
    teamHealth:selected.map((x,i)=>{
      const left=set[i].input.red.length
      return [total(x.hp.slice(0,left)),total(x.hp.slice(left+1,-1))]
    }).reduce(([a,b],[c,d])=>[a+c,b+d],[0,0])}
}
const groups={}
for(const [name,set] of Object.entries({all:cases,prior:cases.slice(0,100),
  retained:cases.filter(c=>c.group==='第五轮保留'),
  packed:Object.entries(data.cases).filter(([key])=>/^(packed|shifted)/.test(key)).map(([,v])=>v)})){
  groups[name]=Object.fromEntries(Object.keys(cases[0].branches).map(k=>[k,group(set,k)]))
}
const changes=[]
// Conditional diagnostic only. Reinsert the first candidate in an F tape,
// hold all surroundings fixed, and never read past the chosen result step.
for(const [key,c] of Object.entries(data.cases)){
  const starts=c.branches.F.notes.filter(n=>n.index>0)
  if(!starts.length)continue
  const r=run(c.input,'F')
  assert.equal(hash(r.report),c.branches.F.hash)
  for(const n of starts){
    const end=r.notes.find(x=>x.start===n.start&&x.id===n.id&&finished(x))
    if(!end?.hit||r.notes.some(x=>x.start===n.start&&x.id===n.id&&x.code==='measure'))continue
    let result=null,prior=null
    for(let t=n.end-2;t<=end.tick;t++){
      const b=r.tape.seek(t),u=b.units[n.id]
      const live=b.units.filter(w=>w.hp||w.dead===t)
      if(!prior){
        prior={...u.stroke,...n.examined[0],done:false}
        delete prior.passive
        delete prior.barrier
        delete prior.earlier
      }
      u.stroke=prior
      result=resolveContact(b,u,live)
      if(result)break
    }
    changes.push({key,id:n.id,target:n.target,start:n.start,chosen:end.code,mode:end.mode,
      first:n.examined[0].mode,prior:result?.code??'undecided',t:result?.t,actualT:end.hit.t,
      early:!!result&&result.t<=(end.hit.t??end.tick)})
  }
}
const coverage=changes.filter(x=>x.early&&['ally','screen'].includes(x.prior)&&['body','shield'].includes(x.chosen))
const save=out('summary')
const motion=poses.rows.filter(r=>r.branch==='F'&&r.grip)
const summary={build:meta.build,previous:meta.previous,base:meta.base.build,engine:meta.base.engine,
  table:meta.trajectory,node:meta.node,head:meta.head,evidence,cpu:data.cpu,os:data.os,web,counts:data.counts,
  tests:data.examples,cost:data.cost.stats,groups,poses:poses.summaries,probes:edges.controls,
  gripTargets:motion.length,beyondReach:motion.filter(r=>r.grip.arm>623).length,
  alternatives:{tested:changes.length,avoided:coverage.length,changes}}
save('summary.json',summary)
console.log(summary.build,web.app,summary.gripTargets,summary.beyondReach,changes.length,coverage.length)
console.log(groups.all.F)
