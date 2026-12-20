// Counterfactual rendering control. This process owns an isolated scene and
// does not export any overrides to the lab service or to simulated combat.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
import {mask} from './layer-probe.mjs'
import {encounter,suite} from './fixtures.js'
import {report} from '../../sim.js'
import {len,sub,quant} from './geometry.js'
import {check,hash,save,outputDirectory,meta} from './identity.mjs'
const company=new URL('../../company.js',import.meta.url).href
const shim=new URL('./layer-probe.mjs',import.meta.url).href
registerHooks({resolve(specifier,context,next){
  if(context.parentURL===company&&specifier==='./combat-clips.js')return {url:shim,shortCircuit:true}
  return next(specifier,context)
}})
const {capture}=await import('./bake.mjs')
const pairs=[]
for(const key of ['front','clear','trading','side','advance','variants','swordBody','middle']){
  const {run,windows}=encounter(suite[key].input)
  const {id,w}=windows[0],before=hash(report(run.tape.seek(run.last)))
  // Independent actor pools avoid last-drawn or cached pose contamination.
  const sample=idOrNull=>{
    mask(idOrNull)
    const rig=capture(run)
    const a=rig.at(w,id)(id)
    const trace=[]
    for(const n of [4096,384,64]){
      const b=rig.at(w+1/n,id)(id)
      trace.push({n,d:quant(len(sub(b.path[2],a.path[2]))),tip:b.path[2],legs:b.legs})
    }
    rig.dispose()
    return {tip:a.path[2],legs:a.legs,trace}
  }
  const raw=sample(null),filtered=sample(id),restored=sample(null)
  assert.deepEqual(raw,restored)
  assert.equal(hash(report(run.tape.seek(run.last))),before)
  console.log(key,raw.trace[0].d,filtered.trace[0].d)
  if(key==='front'||key==='clear'){
    assert(raw.trace[0].d>.6)
    assert(filtered.trace[0].d<.005)
  }
  if(['variants','swordBody','middle'].includes(key))assert.deepEqual(raw,filtered)
  pairs.push({key,id,w,report:before,raw,filtered})
}
check()
save(outputDirectory('transition'),'transition.json',{build:meta.build,pairs})
