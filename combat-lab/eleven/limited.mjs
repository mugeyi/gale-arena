import {load,meta,out,hash} from './where.mjs'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {single} from './review.mjs'
// Process-local diagnostic only. K stopping behaviour plus no accelerated
// restart on an initial overlap. Keep the same receiver adapter as L11.
const {variants}=await load('combat-lab/trial/rules.js')
assert(!Object.hasOwn(variants,'overlap11'))
const control=variants.overlap11={...variants.lock11,eleven:{...variants.lock11.eleven,line:false}}
const index=Number(process.argv[3]),save=out('limited'+index),rows=[]
for(const dir of process.argv.slice(4)){
  const group=JSON.parse(readFileSync(join(dir,'series.json')))
  assert.equal(group.build,meta.build)
  for(const row of group.rows){
    const {input,id}=row
    const probe=group.mode.startsWith('mass')&&!row.held
    const branches={}
    const keys=probe?['K','L11','rank11','tempo11','lock11','overlap11']:['overlap11']
    for(const key of keys){
      const r=single(input,key)
      if(row.branches[key])for(const k of ['hash','notes'])assert.equal(r[k],row.branches[key][k],key+' '+id)
      const {react,charges,actions,...trimmed}=r
      branches[key]=probe?r:trimmed
    }
    rows.push({mode:group.mode,id,digest:hash(input),probe,branches})
  }
}
save('limited.json',{index,configuration:control.eleven,rows})
console.log(index,rows.length)
