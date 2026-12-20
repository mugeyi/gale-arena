import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {meta,load,out,hash,runner} from './where.mjs'
import {install} from './overlap.js'
import {single} from './review.mjs'
const {variants,labels}=await load('combat-lab/trial/rules.js')
const {check}=await load('combat-lab/balance/audit.mjs')
const config=install(variants,labels)
const index=Number(process.argv[3]),save=out('confirm'+index),rows=[]
const identity=hash([meta.build,runner['overlap.js'],config])
let i=0
for(const dir of process.argv.slice(4)){
  const data=JSON.parse(readFileSync(join(dir,'series.json')))
  assert.equal(data.build,meta.build)
  for(const {id,input} of data.rows){
    if(i++%12!==index)continue
    const result=check(input,'overlap11',data.mode+'/'+id)
    const detail=result.stats.flags.denied&&!data.mode.startsWith('meet')&&data.mode!=='fort'&&input.native?single(input,'overlap11'):null
    if(detail)assert.equal(detail.notes,result.notes)
    rows.push({id,mode:data.mode,input:hash(input),result,hits:detail?.hits,charges:detail?.charges})
  }
}
save('confirm.json',{index,identity,configuration:config.eleven,rows})
console.log(index,rows.length)
