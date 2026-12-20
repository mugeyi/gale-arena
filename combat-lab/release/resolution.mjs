import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {meta,run,hash,out} from './where.mjs'
const save=out('precision')
const rows=[]
for(const dir of process.argv.slice(3)){
  const group=JSON.parse(readFileSync(join(dir,'series.json')))
  assert.equal(group.build,meta.build)
  for(const {input,id,branches} of group.rows){
    const a=branches.K,b=branches.ref10
    assert(a&&b)
    const row={mode:group.mode,id,state:a.signatures.steps===b.signatures.steps,events:a.signatures.events===b.signatures.events,
      calls:a.signatures.calls===b.signatures.calls,full:a.hash===b.hash}
    if(!row.full){
      function stripped(k){
        const r=run(input,k)
        assert.equal(hash(r.report),branches[k].hash)
        const z=structuredClone(r.report)
        for(const u of z.units)if(u.stroke?.fit)delete u.stroke.fit.substeps
        return hash(z)
      }
      row.sameExceptSetting=stripped('K')===stripped('ref10')
    }
    rows.push(row)
  }
}
assert.equal(rows.length,185)
const counts=Object.fromEntries(['state','events','calls','full','sameExceptSetting'].map(k=>[k,rows.filter(r=>r[k]===false).length]))
save('precision.json',{rows,counts})
console.log(rows.length,counts)
