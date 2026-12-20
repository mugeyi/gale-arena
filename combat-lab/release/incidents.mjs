import {load,setup,meta,hash,out} from './where.mjs'
import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const {step,report}=await load('sim.js')
const save=out('incidents'),rows=[]
for(const dir of process.argv.slice(3)){
  const group=JSON.parse(readFileSync(join(dir,existsSync(join(dir,'series.json'))?'series.json':'mix.json')))
  assert.equal(group.build,meta.build)
  for(const {id,input,branches} of group.rows){
    const {stats}=branches.K
    if(!stats.flags.wall&&stats.reason!=='timeout')continue
    const b=setup(input,'K'),notes=[],hits=[],tail=[]
    while(!b.result&&b.tick<input.ticks){
      const pos=b.events.length
      step(b)
      if(b.tick%200===0||b.result)tail.push({t:b.tick,lords:b.units.filter(u=>u.k===5).map(u=>({
        id:u.id,hp:u.hp,mounted:u.mounted,order:u.cmd?.mode,x:u.x,z:u.z,aim:u.aim,
        live:b.units.filter(a=>a.hp&&a.team===u.team).length,
        nearby:b.units.filter(a=>a.hp&&a.team!==u.team&&Math.hypot(u.x-a.x,u.z-a.z)<3).length
      }))})
      for(const n of b.notes){
        notes.push(n)
        if(n.code!=='wall')continue
        assert(n.held>=6&&!n.hit.initial&&['mount','neck'].includes(n.hit.part))
        const u=b.units[n.id],w=b.units[n.target]
        assert(u.k===1&&u.team!==w.team)
        const order=u.cmd.mode
        assert(!u.cmd.transit&&order!=='move')
        const denied=b.notes.some(q=>q.id===n.target&&q.mode==='charge'&&q.code==='denied')
        const fired=b.events.slice(pos).filter(e=>e[2]===n.id&&e[3]===n.target)
        hits.push({note:n,order,kind:w.k,denied,fired,priorCharge:notes.filter(q=>q.mode==='charge'&&q.id===w.id&&q.tick>=n.tick-10).slice(-2),watches:notes.filter(q=>q.code==='watch'&&q.id===u.id&&q.target===w.id).slice(-2)})
      }
    }
    assert.equal(hash(report(b)),branches.K.hash)
    assert.equal(hash(notes),branches.K.notes)
    assert.equal(hits.length,stats.flags.wall||0)
    rows.push({id,mode:group.mode??'mix'+group.index,seed:input.seed,pair:input.rules.map(p=>p.name),reason:stats.reason,
      outcome:b.result,prior:branches.J.stats.reason,hits,tail:tail.slice(-4),events:b.events.slice(-6)})
  }
}
save('incidents.json',{rows})
console.log(rows.length,rows.flatMap(r=>r.hits).length)
