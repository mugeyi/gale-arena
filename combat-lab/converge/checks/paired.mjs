import {cpus,release} from 'node:os'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {load,meta,out,hash,runner} from './where.mjs'
const {check}=await load('combat-lab/balance/audit.mjs')
const [left,right]=process.argv.slice(3).map(dir=>JSON.parse(readFileSync(join(dir,'series.json'))))
const i=Number(left.mode.slice(-1))
assert(i<3&&left.mode==='mass'+i&&right.mode==='mass'+(i+3))
assert(left.build===meta.build&&right.build===meta.build)
const mode='controls'+i,save=out(mode),jobs=[],rows=[]
for(const o of [left,right])for(const {id,key,pair,input,held} of o.rows){
  if(!held)jobs.push({id,key,pair,input,held,variants:['A','G','oldPose','oldSpread','oldGroup','oldBreak','oldGap','oldRide']})
}
assert.equal(jobs.length,4)
for(const j of jobs){
  const branches={}
  for(const k of j.variants){
    const r=branches[k]=check(j.input,k,j.id+'/'+k)
    assert(r.stats.reason!=null)
  }
  rows.push({...j,branches})
  console.log(j.id)
}
const main=rows.flatMap(r=>Object.values(r.branches))
const count={inputs:rows.length,runs:main.length,steps:main.reduce((a,r)=>a+r.stats.ticks,0)}
save('series.json',{mode,runner,build:meta.build,engine:meta.base.engine,previous:meta.previous,
  node:process.version,cpu:cpus()[0].model,os:release(),count,design:hash(jobs),rows})
console.log(mode,count)
