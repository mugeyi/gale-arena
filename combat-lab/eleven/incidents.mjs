import {load,setup,hash,meta,out} from './where.mjs'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const {step,report}=await load('sim.js')
const index=Number(process.argv[3]),save=out('incidents'+index),rows=[]
let ordinal=0
for(const folder of process.argv.slice(4)){
  const series=JSON.parse(readFileSync(join(folder,'series.json')))
  assert.equal(series.build,meta.build)
  for(const r of series.rows){
    const ref=r.branches.L11
    if(ref.stats.reason!=='timeout'&&!ref.stats.flags.wall)continue
    if((ordinal++)%4!==index)continue
    const b=setup(r.input,'L11'),notes=[],hits=[],last=[]
    while(!b.result&&b.tick<r.input.ticks){
      const first=b.events.length
      step(b)
      for(const n of b.notes){
        if(n.code!=='wall')continue
        const u=b.units[n.id],v=b.units[n.target]
        assert(n.held>=6&&!n.hit.initial&&['neck','mount'].includes(n.hit.part))
        assert(u.team!==v.team&&!u.cmd.transit&&u.cmd.mode!=='move')
        const charge=b.notes.find(q=>q.mode==='charge'&&q.id===n.target&&q.code==='denied')
        const setup=notes.findLast(q=>['watch','support'].includes(q.code)&&q.id===n.id&&q.target===v.id)
        hits.push({n,kind:v.k,order:u.cmd.mode,charge,setup,events:b.events.slice(first).filter(e=>e[2]===n.id&&e[3]===n.target)})
      }
      notes.push(...b.notes)
      if(b.tick%200===0||b.result)last.push([b.tick,...b.units.filter(u=>u.k===5).map(u=>({hp:u.hp,mounted:u.mounted,
        order:u.cmd?.mode,army:b.units.filter(v=>v.team===u.team&&v.hp).length,
        foes:b.units.filter(v=>v.team!==u.team&&v.hp&&Math.hypot(v.x-u.x,v.z-u.z)<3).length}))])
    }
    assert.equal(hash(report(b)),ref.hash)
    assert.equal(hash(notes),ref.notes)
    assert.equal(hits.length,ref.stats.flags.wall||0)
    rows.push({id:r.id,mode:series.mode,pair:r.input.rules.map(p=>p.name),seed:r.input.seed,hits,prior:r.branches.K.stats.reason,reason:b.result.reason,last:last.slice(-3)})
  }
}
save('incidents.json',{index,rows})
console.log(rows.length)
