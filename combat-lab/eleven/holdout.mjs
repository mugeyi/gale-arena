import assert from 'node:assert/strict'
import {load,meta,hash,runner,out} from './where.mjs'
import {meeting} from './layout.mjs'
import {install} from './overlap.js'
const {variants,labels}=await load('combat-lab/trial/rules.js')
const {check}=await load('combat-lab/balance/audit.mjs')
const {plans,roster}=await load('orders.js')
const identity=hash([meta.build,runner['overlap.js'],install(variants,labels)])
const i=Number(process.argv[3]),rows=[],jobs=[]
assert.equal(plans.length,12)
assert(i>=0&&i<plans.length)
const seed=71113+503*i
// No parameter changes or selection by results. Each plan attacks four
// different plans with unique opponents, then faces both defensive orders.
for(const offset of [1,2,3,5]){
  const j=(i+offset)%plans.length
  jobs.push({id:i+'-'+j,name:'plans',input:{native:true,rules:[plans[i],plans[j]],counts:roster,seed:seed+offset*47,ticks:2400}})
}
for(const front of ['shield','pike']){
  const input=meeting(100,seed,front==='pike')
  input.rules[0]=plans[i]
  jobs.push({id:i+'-'+front,name:front,input})
}
const save=out('holdout'+i)
for(const {id,name,input} of jobs){
  const start=hash(input),branches={}
  for(const key of ['K','overlap11']){
    const result=branches[key]=check(input,key,id)
    assert(result.stats.reason)
    assert.equal(hash(input),start)
  }
  rows.push({id,name,input,branches})
  console.log(id)
}
save('holdout.json',{identity,index:i,rows})
