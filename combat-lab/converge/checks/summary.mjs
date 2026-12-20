import assert from 'node:assert/strict'
import {join,basename} from 'node:path'
import {readFileSync} from 'node:fs'
import {meta,hash,sha,load,runner,out} from './where.mjs'
const {plans}=await load('orders.js')
const files={},series=[],extra={},unique=new Map(),runs=new Set()
const names={verify:'verified',web:'browser',timing:'cost',pressure:'cost',motion:'poses',encounters:'windows',replay:'rewind'}
const seen=new Set()
for(const dir of process.argv.slice(3)){
  const folder=basename(dir),label=folder.match(/^closing-([a-z0-9]+)-[0-9]+$/)?.[1]
  assert(label&&!seen.has(label),folder)
  seen.add(label)
  const name=(names[label]??'series')+'.json'
  const bytes=readFileSync(join(dir,name)),data=JSON.parse(bytes)
  assert.equal(data.build,meta.build,label)
  files[label]={path:folder+'/'+name,sha:sha(bytes)}
  if(data.runner){
    const script=(label.startsWith('controls')?'paired':label)+'.mjs'
    for(const f of ['where.mjs',script])assert.equal(data.runner[f],runner[f],f)
  }
  if(names[label]){
    extra[label]=data
    continue
  }
  assert.equal(data.mode,label)
  assert.equal(data.engine,meta.base.engine)
  assert.equal(data.node,meta.node)
  assert.equal(data.design,hash(data.rows.map(({branches,...rest})=>rest)))
  for(const r of data.rows){
    const id=hash(r.input)
    if(!unique.has(id))unique.set(id,{id,branches:{}})
    const item=unique.get(id)
    for(const [v,b] of Object.entries(r.branches)){
      if(item.branches[v])assert.deepEqual(item.branches[v],b,r.id+' '+v)
      item.branches[v]=b
      runs.add(id+':'+v)
    }
  }
  series.push(data)
}
assert.equal(seen.size,26)
assert.equal(extra.web.viewer,sha(readFileSync(join(import.meta.dirname,'../viewer.mjs'))))
assert.equal(extra.motion.bake,meta.bake)
for(const [k,h] of Object.entries(extra.web.shots))
  assert.equal(sha(readFileSync(join(process.argv.slice(3).find(p=>basename(p).startsWith('closing-web-')),k+'.png'))),h)
const count={inputs:0,runs:0,steps:0,distinct:unique.size,combinations:runs.size}
for(const set of series)for(const k of ['inputs','runs','steps'])count[k]+=set.count[k]
const pick=prefix=>series.filter(g=>g.mode.startsWith(prefix)).flatMap(g=>g.rows)
const small=pick('small'),mass=pick('mass'),probe=pick('probe'),horse=pick('horse'),grid=[...pick('grid'),...pick('hold')]
for(const row of pick('controls')){
  const base=mass.find(r=>r.id===row.id)
  assert.deepEqual(base.input,row.input)
  Object.assign(base.branches,row.branches)
}
assert(small.length===24&&mass.length===24&&grid.length===78&&horse.length===128)
const history=[]
for(const folder of ['balance-native-1797678669540','balance-mass-1797678669483','balance-more-1797678893237']){
  const bytes=readFileSync(join('.experiments',folder,'series.json')),data=JSON.parse(bytes)
  assert.equal(data.build,meta.previous)
  for(const r of data.rows){
    const b=unique.get(hash(r.input)).branches.H
    for(const k of ['hash','notes','stats','signatures'])assert.deepEqual(b[k],r.branches.H[k],r.id+' '+k)
  }
  history.push({folder,sha:sha(bytes),matches:data.rows.length})
}
const round=x=>Math.round(x*1000)/1000
const summarise=(rows,v)=>{
  const list=rows.map(r=>r.branches[v]),ms=list.map(b=>b.stats),N=ms.length
  assert(N>0)
  const sum=f=>round(list.reduce((a,b)=>a+(f(b.stats,b.extra)??0),0))
  const seconds=k=>round(sum(s=>s[k])/(N*20))
  const o={games:N}
  for(const k of ['ticks','first','death','quarter'])o[k]=ms.some(m=>m[k]==null)?null:seconds(k)
  for(const k of ['people','horse','fire','land','stopped','arrow','arrowMount','arrowWaste','waste','charge','chargeMount','falls','deaths','stack','bursts'])
    o[k]=sum(s=>s[k])
  for(const k of ['ally','screen','wide','shaft','overlap','self','miss'])o[k]=sum(s=>s.fails[k])
  for(const k of ['loft','lane','assign','wait','reset','break','wall'])o[k]=sum(s=>s.flags[k])
  for(const k of ['repeat','obstruct','delayed','drawLost','swaps'])o[k]=sum((s,e)=>e[k])
  for(const k of ['prepare','land','denied','drive','miss','ally','overlap','side'])o['ride_'+k]=sum((s,e)=>e.charge[k])
  o.timeouts=ms.filter(s=>s.reason==='timeout').length
  o.hitRate=round(100*o.land/o.fire||0)
  o.friendlyRate=round(100*o.stopped/o.fire||0)
  o.drawBreaks=sum((s,e)=>e.breaks.shoot)
  o.roles=Array.from({length:6},(_,k)=>{
    const life=sum((s,e)=>e.life[k])/20
    const given=sum(s=>s.teams[0].roles[k]+s.teams[1].roles[k])
    const taken=sum(s=>s.teams[0].taken[k]+s.teams[1].taken[k])
    const bow=k===2||k===4,arrow=bow?sum(s=>s.landed[+(k===4)]):null
    return {k,life,given,taken,arrow,output:life?round(given/life):null,
      perSecond:bow&&life?round(arrow/life):null,shots:bow?sum(s=>s.shots[+(k===4)]):null}
  })
  return o
}
const by=rows=>Object.fromEntries(Object.keys(rows[0].branches).filter(v=>rows.every(r=>r.branches[v])).map(v=>[v,summarise(rows,v)]))
const groups=rows=>Object.fromEntries([...new Set(rows.map(r=>r.key))].map(k=>[k,by(rows.filter(r=>r.key===k))]))
function results(rows){
  const base=rows.filter(r=>!r.held),held=rows.filter(r=>r.held)
  assert.equal(held.length,12)
  const outcomes=rows.map(r=>{
    const a=r.branches.H.stats,z=r.branches.I.stats
    assert(a.reason&&z.reason)
    return {id:r.id,pair:r.pair,names:r.pair.map(i=>plans[i].name),seed:r.input.seed,input:hash(r.input),held:r.held,
      change:a.winner!==z.winner,seconds:(z.ticks-a.ticks)/20,
      branches:Object.fromEntries(Object.entries(r.branches).map(([k,b])=>[k,{winner:b.stats.winner,reason:b.stats.reason,
        ticks:b.stats.ticks,arrow:b.stats.arrow,arrowWaste:b.stats.arrowWaste,stopped:b.stats.stopped,hash:b.hash}]))}
  })
  return {all:by(rows),base:by(base),held:by(held),changes:outcomes.filter(r=>r.change).length,
    faster:outcomes.filter(r=>r.seconds<0).length,outcomes}
}
for(const key of ['H','I'])assert.equal(extra.timing.rows.find(x=>x.label==='full100').reports[key],
  mass.find(x=>x.id==='match0_1_17').branches[key].hash)
const fine=probe.filter(r=>r.branches.I.hash!==r.branches.fine8.hash).map(r=>r.id)
const save=out('summary')
const summary={build:meta.build,engine:meta.base.engine,assets:meta.base.build,rig:meta.rig,
  bake:meta.bake,trajectory:meta.trajectory,runner,node:meta.node,files,history,count,small:results(small),mass:results(mass),
  fine:{n:probe.length,different:fine},grid:groups(grid),horse:groups(horse),
  arrow:groups(probe.filter(r=>['transverse','stop'].includes(r.key))),checks:extra.verify.stats,
  timing:[...extra.timing.rows,...extra.pressure.rows].map(({label,repeats,stats,events})=>({label,repeats,stats,events})),
  replay:extra.replay.rows.map(r=>[r.id,r.k,r.sample.length,r.end.reason]),windows:extra.encounters.groups}
save('summary.json',summary)
console.log(count,summary.mass.changes,summary.small.changes)
