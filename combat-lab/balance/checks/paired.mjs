import {cpus,release} from 'node:os'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {load,meta,out,hash,runner} from './where.mjs'
const {check}=await load('combat-lab/balance/audit.mjs')
const {roster,plans}=await load('orders.js')
const mode=process.argv[3]
assert(['controls','more'].includes(mode))
const save=out(mode)
const original=JSON.parse(readFileSync(join(process.argv[4],'series.json')))
assert.equal(original.build,meta.build)
assert.equal(original.mode,mode==='more'?'mass':'native')
const jobs=mode==='controls'?original.rows.map(({id,key,pair,input})=>({id,key,pair,input,
  variants:['fullRest','pile','spread','tunnel','linear','flatArc']})):
  [[3,4,131],[5,6,71],[7,8,211],[9,11,647]].map(([a,z,seed])=>({id:'match'+a+'_'+z,key:'match',pair:[a,z],
    variants:['A','G','H'],input:{native:true,seed,ticks:2400,counts:roster,rules:[plans[a],plans[z]]}}))
const rows=[]
for(const j of jobs){
  const branches={}
  for(const v of j.variants)branches[v]=check(j.input,v,j.id+'/'+v)
  rows.push({...j,branches})
}
const main=rows.flatMap(r=>Object.values(r.branches))
const count={inputs:rows.length,runs:main.length,steps:main.reduce((a,r)=>a+r.stats.ticks,0)}
save('series.json',{mode,runner,build:meta.build,engine:meta.base.engine,previous:meta.previous,node:process.version,cpu:cpus()[0].model,
  os:release(),count,design:hash(jobs),rows})
console.log(mode,count)
