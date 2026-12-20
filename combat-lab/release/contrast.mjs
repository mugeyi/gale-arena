import assert from 'node:assert/strict'
import {load,setup,hash,out,previous} from './where.mjs'
const {step,report}=await load('sim.js')
const {fronts,impact}=await load('conditions.js')
const {follow}=await load('combat-lab/converge/audit.js')
const {metrics}=await load('combat-lab/balance/stats.js')
const mode=process.argv[3],save=out('compare'+mode)
const rows=[]
for(const {input,id,held,branches:prior} of previous(mode).rows){
  if(held!==0)continue
  const branches={}
  for(const k of ['J','K','wall10','pace10','gap10']){
    const b=setup(input,k),initial=structuredClone(b),notes=[],f=follow()
    const line=b.units.filter(u=>u.k===1),horses=b.units.filter(u=>u.mounted)
    const seen=new Map(),meet=[],hits=[]
    while(!b.result&&b.tick<input.ticks){
      f.before(b);step(b);f.after(b)
      // End-of-tick observation only. Hits stand separately, since an
      // actual halt, cooldown or death can remove the observed opportunity.
      for(const u of line)if(u.hp)for(const w of horses){
        if(u.team===w.team||!w.hp||!w.mounted)continue
        const key=1000*u.id+w.id
        const d=(w.x-u.x)**2+(w.z-u.z)**2
        if(d>25){seen.delete(key);continue}
        if(!fronts(u,w)||impact(w,u)<3.5)continue
        if(!seen.has(key)){
          const c={t:b.tick,u:u.id,v:w.id,kind:w.k,order:u.cmd?.mode}
          meet.push(c);seen.set(key,c)
        }
        const c=seen.get(key)
        c.closest=Math.min(c.closest??5,Math.sqrt(d))
        if(u.setTicks<6)continue
        c.stable=true
        if(!u.cmd||u.cmd.transit||u.cmd.mode==='move'||(u.wind?u.aim!==w.id:b.tick<u.ready))continue
        c.free=true
        c.range=Math.min(c.range??5,Math.sqrt(d))
      }
      for(const n of b.notes){
        notes.push(n)
        if(n.code==='wall'){
          assert(n.held>=6&&!n.hit.initial&&['mount','neck'].includes(n.hit.part))
          hits.push({n,order:b.units[n.id].cmd.mode,kind:b.units[n.target].k,
            blocked:b.notes.some(m=>m.id===n.target&&m.code==='denied'&&m.mode==='charge')})
        }
      }
    }
    const end=report(b),stats=metrics(initial,end,b.events,notes)
    assert(stats.reason)
    branches[k]={hash:hash(end),notes:hash(notes),stats,extra:f.finish(notes,b.events,b),meet,hits}
    if(k==='J'){
      assert.equal(hash(end),prior.J.hash)
      assert.equal(hash(notes),prior.J.notes)
    }
  }
  rows.push({input,id,branches})
}
assert.equal(rows.length,2)
save('contrast.json',{mode,rows})
console.log(mode,rows.length)
