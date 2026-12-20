// Verify the accepted release against the production entry, without loading the lab runtime.
import assert from 'node:assert/strict'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { startBattle, step, report } from '../sim.js'
import { resolveContact } from '../combat-v2/strike.js'
import { reference, evidence, hash, read } from './evidence.mjs'
import { newCombatVersion } from '../combat-v2/version.js'

assert.equal(newCombatVersion,2)
const index=read('combat-lab/release/evidence.json')
assert.equal(index.build,'b49a7a5832023d9e8e8c8d1d2b445502d1f74ec3eada3bc3d3fecd7872003e58')
const batches=['mass','small','fresh','blind','mix'].flatMap(key=>Array.from({length:6},(_,i)=>key+i)).concat('fort')
function run(mode){
  const rows=[]
  for (const {input,id,branches} of reference('release',mode).rows) {
    assert(input.native)
    const b=startBattle(input.seed,...input.rules,input.counts,input.other,input.slopes)
    assert.equal(b.combatVersion,2)
    const log=[]
    while(!b.result) {
      step(b)
      log.push(...b.notes)
    }
    const {combatVersion,...plain}=report(b)
    const state=hash(plain),notes=hash(log)
    assert.equal(state,branches.K.hash,mode+'/'+id+' state')
    assert.equal(notes,branches.K.notes,mode+'/'+id+' calls')
    rows.push({mode,id,seed:b.seed,size:b.units.length,tick:b.tick,reason:b.result.reason,state,notes})
  }
  return rows
}
if(!isMainThread){
  parentPort.postMessage(batches.filter((_,i)=>i%6===workerData).flatMap(run))
}else{
  const save=evidence('baseline',{parent:index.build})
  const source=reference('eleven','repro11',true).rows[0]
  const expected=reference('eleven','receiver')
  assert.equal(hash(source.poses),expected.state)
  const poses=structuredClone(source.poses)
  const hit=resolveContact({tick:source.t},poses[0],poses)
  assert.equal(hit.code,'bind')
  assert.deepEqual(JSON.parse(JSON.stringify(hit)),expected.hit)
  const workers=Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:i})
    w.on('message',rows=>{console.log('verified',i,rows.length);resolve(rows)})
    w.on('error',reject)
    w.on('exit',n=>{if(n)reject(Error('worker exit '+n))})
  }))
  const rows=(await Promise.all(workers)).flat()
  assert.equal(rows.length,140)
  console.log(save('results.json',{receiver:{seed:source.seed,t:source.t,hit},rows}),rows.length)
}
