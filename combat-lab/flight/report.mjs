import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {assets} from '../trial/server.mjs'
import {meta,out,sha} from '../trial/identity.mjs'
const evidence={}
function read(i,name){
  const bytes=readFileSync(join(process.argv[i],name))
  evidence[name]=sha(bytes)
  const data=JSON.parse(bytes)
  assert.equal(data.build,meta.build)
  return data
}
const data=read(2,'cases.json'),motion=read(3,'poses.json'),web=read(4,'browser.json')
assert.equal(web.app,assets().manifest.build)
assert.deepEqual(web.errors,[])
assert.equal(motion.bake,meta.bake)
for(const [f,h] of Object.entries(web.shots))assert.equal(sha(readFileSync(join(process.argv[4],f+'.png'))),h)
const all=Object.keys(data.cases)
const branch=(k,v)=>data.cases[k].branches[v]
for(const r of motion.runs)assert.equal(r.hash,branch(r.key,r.variant).hash)
const count=(arr,fn)=>{
  const result={}
  for(const row of arr){const k=fn(row);result[k]=(result[k]??0)+1}
  return result
}
function profile(keys,v){
  const r=keys.map(k=>branch(k,v)),notes=r.flatMap(b=>b.notes.filter(n=>n.field))
  const events=r.flatMap(b=>b.events)
  const affected=events.filter(e=>e[4]||e[7])
  const done=notes.filter(n=>!['prepare','align','aim'].includes(n.code))
  const close=done.filter(n=>n.mode!=='shoot')
  return {n:r.length,events:count(events,e=>e[1]),attacks:affected.length,
    person:affected.filter(e=>e[4]).length,horse:affected.filter(e=>e[7]).length,
    arrow:events.filter(e=>e[1].startsWith('arrow')).length,shots:events.filter(e=>e[1]==='fire').length,
    air:count(done.filter(n=>n.mode==='shoot'),n=>n.code),close:count(close,n=>n.mode+'/'+n.code),
    recipients:count(done.filter(n=>['land','arrive','intercept','wall'].includes(n.code)),n=>n.hit.part),
    sameHP:r.filter((b,i)=>b.hp.join()===branch(keys[i],'F').hp.join()).length,
    sameMount:r.filter((b,i)=>b.mounts.join()===branch(keys[i],'F').mounts.join()).length}
}
const fresh=all.filter(k=>branch(k,'fine')&&k!=='mixed')
const kept=fresh.filter(k=>data.cases[k].group==='第六轮保留')
const groups={all,added:fresh,kept,battle:['battle'],wall:['checked','compact2','double','wall','earlyWall','setWall','between'],
  extraAir:fresh.filter(k=>k.startsWith('duck')),extraWall:fresh.filter(k=>k.startsWith('outside')),
  sword:['sabre','squeeze','riderBlade','horseSword','sabreright','sabreleft']}
for(const group of ['distance','ride','guard','evade'])groups[group]=kept.filter(k=>k.startsWith(group))
const results={}
for(const [group,keys] of Object.entries(groups)){
  const indices=group==='all'?['A','F','G']:Object.keys(data.cases.bow.branches)
  results[group]=Object.fromEntries(indices.map(k=>[k,profile(keys,k)]))
}
const convergence={cases:0,shots:0,deltas:[],changedEvents:[],maxMs:0}
for(const key of [...fresh,'mixed']){
  const signals=variant=>branch(key,variant).notes.filter(n=>n.mode==='shoot'&&['wide','friend','arrive','intercept'].includes(n.code))
  const a=signals('G'),b=signals('fine')
  if(!a.length&&!b.length)continue
  convergence.cases++
  if(JSON.stringify(branch(key,'G').events)!==JSON.stringify(branch(key,'fine').events))convergence.changedEvents.push(key)
  for(const n of a){
    const other=b.find(m=>m.id===n.id&&m.start===n.start)
    convergence.shots++
    if(n.code!==other?.code||other.hit?.part!==n.hit?.part||other.hit?.who!==n.hit?.who||other.tick!==n.tick)
      convergence.deltas.push({key,id:n.id,start:n.start,a:n.code,b:other?.code})
    else if(n.hit)convergence.maxMs=Math.max(convergence.maxMs,50*Math.abs(other.hit.t-n.hit.t))
  }
  for(const n of b)if(!a.some(m=>m.id===n.id&&m.start===n.start))convergence.deltas.push({key,id:n.id,start:n.start,b:n.code})
}
const summary={build:meta.build,source:meta.base.build,previous:meta.previous,engine:meta.base.engine,head:meta.head,bake:meta.bake,
  node:meta.node,os:data.os,cpu:data.cpu,evidence,web,counts:data.counts,tests:data.tests,cost:data.cost.stats,results,
  convergence,poses:motion.results,poseSamples:motion.rows.length,matches:motion.runs.length}
const save=out('summary')
save('summary.json',summary)
console.log(summary.build,web.app,convergence,results.added.G)
