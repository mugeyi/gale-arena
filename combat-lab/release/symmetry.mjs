import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {load,setup,hash,out,meta} from './where.mjs'
const {step,report}=await load('sim.js')
const save=out('symmetry'),rows=[]
for(const dir of process.argv.slice(3)){
  const series=JSON.parse(readFileSync(join(dir,'series.json')))
  assert.equal(series.build,meta.build)
  for(const {input,id,branches} of series.rows){
    if(!id.startsWith('match9_11_'))continue
    for(const key of ['J','K']){
      const b=setup(input,key)
      const sides=[0,1].map(team=>b.units.filter(u=>u.team===team))
      const result={seed:input.seed,key}
      const notes=[]
      assert(sides.every(a=>a.length===50))
      while(!b.result&&b.tick<input.ticks){
        step(b)
        notes.push(...b.notes)
        for(let i=0;i<50;i++){
          const u=sides[0][i],v=sides[1][i]
          assert(u.idx===v.idx&&u.k===v.k)
          if(u.hp!==v.hp||u.x!==-v.x||u.z!==-v.z||u.a!==v.a||
            u.ready!==v.ready||u.wind!==v.wind||u.mounted!==v.mounted||
            b.mounts[u.mount]?.hp!==b.mounts[v.mount]?.hp)result.firstDifference??={t:b.tick,i}
          if(u.cmd?.mode!==v.cmd?.mode||b.units[u.cmd?.target]?.idx!==b.units[v.cmd?.target]?.idx)
            result.firstOrderDifference??={t:b.tick,i}
        }
      }
      assert.equal(hash(report(b)),branches[key].hash)
      assert.equal(hash(notes),branches[key].notes)
      rows.push({...result,end:b.result,repeat:branches[key].extra.repeat})
    }
  }
}
assert.equal(rows.length,12)
save('symmetry.json',{rows})
console.log(rows.map(r=>[r.seed,r.key,r.firstDifference?.t??0,r.firstOrderDifference?.t??0,r.end.reason]))
