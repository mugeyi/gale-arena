import assert from 'node:assert/strict'
import {hash,meta,out} from './where.mjs'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {single} from './review.mjs'
const dir=process.argv[3]
const match=JSON.parse(readFileSync(join(dir,'series.json')))
assert.equal(match.build,meta.build)
assert(match.mode.startsWith('meet'))
const save=out('approach'+match.mode),rows=[]
for(const {id,size,name,input} of match.rows){
  const branches={}
  for(const key of ['K','L11','wide11']){
    const r=single({...input,ticks:480},key)
    const attempts=r.charges.filter(q=>q.t<=470)
    const shots=attempts.filter(q=>q.out==='denied')
    // Count a target once per charge, irrespective of the number of pikes.
    const contact=attempts.filter(q=>r.hits.some(h=>h.n.target===q.id&&h.n.tick>=q.t&&h.n.tick<=q.until))
    assert(shots.every(q=>contact.includes(q)))
    branches[key]={...r,prepared:attempts.length,denied:shots.length,contact:contact.length,
      pike:attempts.filter(q=>q.k===1).length,land:attempts.filter(q=>q.out==='land').length,
      stable:attempts.filter(q=>q.p.some(w=>w.stable>=6&&w.front&&Math.abs(w.side)<=1.25&&w.d<=5)).length}
  }
  rows.push({id,name,size,inputDigest:hash(input),branches})
}
save('approach.json',{mode:match.mode,rows})
console.log(rows.map(r=>[r.name,r.branches.L11.prepared,r.branches.L11.pike,r.branches.L11.denied]))
