import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {load,setup,trials,meta,runner,hash,out} from './where.mjs'
const {step,report}=await load('sim.js')
const {fronts}=await load('conditions.js')
const {dist}=await load('combat-lab/flight/space.js')
const save=out('encounters'),rows=[]
const add=(o,k)=>o[k]=(o[k]??0)+1
function trace(size,row){
  const b=setup(row.input,'I'),rides=[],breaks=[],retry={},contacts=[],ends={},role={},pikes={}
  const live=new Map()
  while(!b.result&&b.tick<row.input.ticks){
    step(b)
    const spears=b.units.filter(u=>u.k===1&&u.hp>0)
    for(const p of spears){
      add(pikes,'alive')
      if(p.braced)add(pikes,'formed')
      if(p.setTicks>=6)add(pikes,'held')
    }
    for(const n of b.notes){
      if(n.code==='break'){
        breaks.push({tick:b.tick,role:b.units[n.id].k,mode:n.mode,by:b.units[n.by].k,damage:n.amount,kind:n.kind})
      }
      if(n.code==='reset')add(retry,n.reason)
      if(n.code==='wall')contacts.push({tick:b.tick,pike:n.id,opponent:n.target})
      if(n.mode!=='charge')continue
      if(n.code==='prepare'){
        const row={tick:n.tick,id:n.id,mark:n.target,k:b.units[n.target].k,near:false,formed:false,
          held:false,front:false,order:false,available:false,code:'open'}
        rides.push(row)
        live.set(n.id,row)
        add(role,row.k)
      }else{
        const phase=live.get(n.id)
        if(phase){phase.code=n.code;phase.end=b.tick;phase.part=n.hit?.part;phase.blocker=n.code==='ally'?b.units[n.hit.who].k:null;phase.initial=n.hit?.initial;add(ends,n.code)}
      }
    }
    // Diagnostic conditions are cumulative within the same step and pike.
    // Observe the published state, without injecting or re-evaluating hits.
    for(const [id,phase] of live){
      const horse=b.units[id]
      for(const p of spears){
        if(p.team===horse.team||dist(p,horse)>4.9)continue
        phase.near=true
        if(!p.braced)continue
        phase.formed=true
        if(p.setTicks<6)continue
        phase.held=true
        if(!fronts(p,horse))continue
        phase.front=true
        if(!p.cmd||p.cmd.transit||p.cmd.mode==='move')continue
        phase.order=true
        if((p.wind&&p.aim===id)||(!p.wind&&p.ready<=b.tick))phase.available=true
      }
      if(phase.end||!horse.hp||!horse.mounted)live.delete(id)
    }
  }
  const digest=hash(report(b))
  assert.equal(digest,row.branches.I.hash,row.id)
  rows.push({size,id:row.id,digest,pikes,rides,ends,role,contacts,retry,breaks})
}
for(const dir of process.argv.slice(3)){
  const source=JSON.parse(readFileSync(join(dir,'series.json')))
  assert.equal(source.build,meta.build)
  assert(/^(?:mass[0-5]|small[0-5]|probe)$/.test(source.mode))
  for(const row of source.rows){
    if(source.mode==='probe'&&!['lineCav','flankCav','braceCav','rushCav'].includes(row.id))continue
    trace(row.input.native?2*(1+row.input.counts.reduce((a,z)=>a+z)):row.id,row)
  }
}
const groups={}
for(const size of new Set(rows.map(r=>r.size))){
  const group=rows.filter(r=>r.size===size),rides=group.flatMap(x=>x.rides)
  const sum=key=>{
    const r={}
    for(const g of group)for(const [k,n] of Object.entries(g[key]))r[k]=(r[k]??0)+n
    return r
  }
  const breaks={}
  for(const hit of group.flatMap(g=>g.breaks))add(breaks,hit.mode)
  const stages=Object.fromEntries(['near','formed','held','front','order','available'].map(k=>[k,rides.filter(y=>y[k]).length]))
  groups[size]={matches:group.length,attempts:rides.length,stages,ends:sum('ends'),role:sum('role'),
    pikes:sum('pikes'),contacts:group.flatMap(g=>g.contacts).length,retry:sum('retry'),breaks}
}
save('windows.json',{build:meta.build,runner,groups,rows})
console.log(groups[34],groups[100])
