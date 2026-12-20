// Independent rerun on the fourth seed for each roster and matchup.
// Compare congestion with identical role coverage. Count opportunities
// at the entrance to the 4.9 m test, not every frame spent beside a horse.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {meta,load,hash,out,setup,runner} from './where.mjs'
const {step,report}=await load('sim.js')
const {fronts,impact}=await load('conditions.js')
const {plans,roster}=await load('orders.js')
const {check}=await load('combat-lab/balance/audit.mjs')
const {follow}=await load('combat-lab/converge/audit.js')
const index=+process.argv[3]
assert(Number.isInteger(index)&&index>=0&&index<6)
const save=out('paired'+index),rows=[]
const prior=JSON.parse(readFileSync('.experiments/closing-summary-1797682618169/summary.json'))
for(const type of ['small','mass']){
  const source=JSON.parse(readFileSync('.experiments/'+prior.files[type+index].path))
  assert.equal(source.build,meta.previous)
  for(const [i,r] of source.rows.entries()){
    if(r.held)continue
    const input={...r.input,seed:14011+251*index+i*31}
    const id=r.id+'-extended3'
    const reference=check(input,'row9',id)
    const b=setup(input,'J'),obs=follow(),notes=[],active=new Set()
    const wall={pairs:0,formed:0,settled:0,ready:0,hit:0}
    const repeats={},last=new Map()
    while(!b.result&&b.tick<input.ticks){
      obs.before(b);step(b);obs.after(b)
      for(const n of b.notes){
        notes.push(n)
        if(n.code==='wall')wall.hit++
        if(n.balance||n.mode==='shoot'||!n.hit)continue
        const p=last.get(n.id)
        if(['ally','screen'].includes(n.code)&&p?.code===n.code&&p.target===n.target&&p.hit.who===n.hit.who){
          const key=b.units[n.id].k+'-'+b.units[n.target].k+'-'+b.units[n.hit.who].k
          repeats[key]=(repeats[key]??0)+1
        }
        last.set(n.id,n)
      }
      for(const u of b.units)if(u.k===1&&u.hp)for(const v of b.units){
        if(v.team===u.team||!v.hp||!v.mounted)continue
        const dx=v.x-u.x,dz=v.z-u.z,key=1000*u.id+v.id
        if(dx*dx+dz*dz>4.9**2){active.delete(key);continue}
        if(active.has(key)||!fronts(u,v)||impact(v,u)<3.5)continue
        active.add(key)
        wall.pairs++
        if(u.braced)wall.formed++
        if(u.setTicks>=6){
          wall.settled++
          if(u.cmd&&!u.cmd.transit&&u.cmd.mode!=='move'&&(u.wind?u.aim===v.id:b.tick>=u.ready))wall.ready++
        }
      }
    }
    const extra=obs.finish(notes,b.events,b)
    assert.equal(Object.values(repeats).reduce((x,y)=>x+y,0),extra.repeat)
    rows.push({id,type,seed:input.seed,pair:r.pair,hash:hash(report(b)),notes:hash(notes),wall,repeats,extra,reference})
  }
}
save('paired.json',{build:meta.build,runner,index,rows})
console.log(rows.length)
