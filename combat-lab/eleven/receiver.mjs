import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {load,meta,sha,out,hash} from './where.mjs'
import assert from 'node:assert/strict'
const {resolveContact:old}=await load('combat-lab/fit/actions.js')
const {resolveContact:next}=await load('combat-lab/fit/eleven.js')
const bytes=readFileSync(join(process.argv[3],'repro.json')),prior=JSON.parse(bytes)
const row=prior.rows[0]
const test=fn=>{
  const live=structuredClone(row.poses)
  return fn({tick:row.t},live[0],live)
}
assert.throws(()=>test(old),/reading 'rows'/)
// Confirm raw intersection first. K's existing frozen reach test may then
// classify shield contact as 'bind' if the blade cannot reach the rider.
const {frame}=await load('combat-lab/fit/shape.js')
const {interval}=await load('combat-lab/infantry/judge.js')
const [u,v]=row.poses
const f=Math.floor((row.h.t-row.t+1)*8)/8
const {best}=interval({w:0,target:v.id},frame(u,[v],row.t,f),frame(u,[v],row.t,f+1/8),true,u.stroke.end-3)
assert.deepEqual(JSON.parse(JSON.stringify(best)),row.h)
assert.equal(best.code,'shield')
const hit=test(next)
assert.equal(hit.code,'bind')
for(const f of ['who','zone','bar','part','t','outer','initial','point'])assert.deepEqual(hit[f],row.h[f])
assert.deepEqual(hit,test(next))
const save=out('receiverCheck')
save('receiver.json',{source:prior.build,sha:sha(bytes),best,hit,state:hash(row.poses),seed:row.seed,t:row.t,zones:row.zones})
console.log(row.zones,row.t,hit.code,hit.t,hit.zone,hit.bar,hit.edge?.type)
