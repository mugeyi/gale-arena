import assert from 'node:assert/strict'
import {load,hash,out} from './where.mjs'
const {plans,formations}=await load('orders.js')
const {check}=await load('combat-lab/balance/audit.mjs')
const index=Number(process.argv[3])
const pairs=[[1,0],[1,10],[7,4],[11,9]]
const layouts=[['standard','standard'],['mounted','infantry'],['bows','mounted']]
const rows=[],save=out('mix'+index)
for(let i=index;i<12;i+=6){
  const [a,z]=layouts[Math.floor(i/4)],pair=pairs[i%4]
  const id='mix'+i,input={native:true,seed:46717+(i%4)*701,ticks:2400,
    counts:formations[a],other:formations[z],rules:pair.map(k=>plans[k])}
  const before=hash(input),branches={}
  for(const k of ['J','K']){
    const r=branches[k]=check(input,k,id+'/'+k)
    assert(r.stats.reason)
  }
  assert.equal(hash(input),before)
  rows.push({id,pair,a,z,input,branches})
}
assert.equal(rows.length,2)
save('mix.json',{rows,index})
console.log(index,rows.map(r=>r.branches.K.stats.flags.wall||0))
