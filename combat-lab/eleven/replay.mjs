import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {load,run,meta,out,runner,hash} from './where.mjs'
const {report}=await load('sim.js')
const {archive}=await load('replay.js')
const save=out('replay'),rows=[]
for(const dir of process.argv.slice(3)){
  const series=JSON.parse(readFileSync(join(dir,'series.json')))
  assert.equal(series.build,meta.build)
  const row=series.rows.find(x=>x.id==='match9_11_647')??series.rows[0]
  for(const k of ['K','L11']){
    const sample=new Map(),tail=[],units=[]
    const result=run(row.input,k,b=>{
      if(b.tick%199===0||[0,1,9,10,11].includes(b.tick)||b.result)sample.set(b.tick,structuredClone(b))
      if(b.result){
        for(const u of b.units)if(u.k===5)units.push({id:u.id,hp:u.hp,team:u.team,aim:u.aim})
        tail.push(...b.events.slice(-12))
      }
    })
    assert.equal(hash(result.report),row.branches[k].hash)
    assert.equal(hash(result.notes),row.branches[k].notes)
    // seek() restores plans, events and decisions after the state spread.
    // Compare the actual state, including types and every enumerable field.
    for(const [t,state] of Array.from(sample).reverse()){
      assert.deepEqual(result.tape.seek(t),state,row.id+' '+k+' '+t)
      sample.set(t,hash(state))
    }
    const end=result.tape.seek(result.last)
    assert.equal(hash(report(end)),row.branches[k].hash)
    assert.throws(()=>archive(end),/private trial/)
    rows.push({id:row.id,k,mode:series.mode,end:end.result,sample:[...sample],tail,units,report:hash(result.report)})
  }
}
save('rewind.json',{build:meta.build,runner,rows})
console.log(rows.length,rows.reduce((n,r)=>n+r.sample.length,0))
