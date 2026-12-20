import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {check,hash,meta,save,outputDirectory} from './identity.mjs'
import {hits,modes} from './judge.js'

export function load(root,pose){
  check()
  const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file)))
  const results=read(root,'results.json'),table=read(root,'tracks.json'),poses=read(pose,'poses.json')
  assert.equal(table.format,'infantry-straight/1')
  assert.equal(table.source,meta.base.build)
  assert.equal(results.meta.build,meta.build)
  assert.equal(poses.build,meta.build)
  assert.equal(results.table,hash(table))
  assert.equal(poses.table,hash(table))
  return {results,table,poses}
}
const counts=arr=>arr.reduce((a,k)=>{a[k]=(a[k]??0)+1;return a},{})
const count=(arr,fn)=>arr.filter(fn).length
const tag=r=>r.key+'-'+r.i
function outcomes(input){
  const a=input.filter(r=>!r.invalid)
  const result={n:a.length,A:counts(a.map(r=>r.results.A.code))}
  for(const mode of Object.keys(modes)){
    const set=a.map(r=>r.results[mode])
    const out={same:count(set,r=>r.B.code===r.C.code),binary:count(set,r=>hits(r.B)===hits(r.C))}
    for(const method of ['B','C']){
      const values=set.map(r=>r[method])
      out[method]={codes:counts(values.map(x=>x.code)),hits:count(values,hits),
        initial:count(values,h=>hits(h)&&h.initial),uncertain:count(values,h=>h.graze),
        transitions:counts(values.map((v,i)=>a[i].results.A.code+' → '+v.code))}
    }
    result[mode]=out
  }
  for(const m of ['B','C'])result[m]={
    dense:a.filter(r=>r.extra[m].dense.code!==r.results.window[m].code).map(tag),
    newGuard:count(a,r=>r.extra[m].guardSwap.code!==r.results.window[m].code),
    lock:a.filter(r=>r.results.locked[m].code!==r.results.window[m].code).map(tag),
    shifted:count(a,r=>r.results.instant[m].code!==r.results.window[m].code),
  }
  return result
}
function witness(rows,byKey){
  const out={n:rows.length}
  for(const mode of ['instant','window','early']){
    const v=rows.map(r=>r[mode])
    const countsFor=(input)=>{
      const result={codes:counts(input.map(h=>h.code)),hits:count(input,hits)}
      for(const k of ['A','B','C']){
        const predictions=rows.map(r=>k==='A'?r.A:byKey.get(tag(r)).results[mode][k])
        const diffs=[],comparable=[]
        for(const [i,h] of input.entries()){
          const p=predictions[i]
          if(!hits(h)||!hits(p)||h.initial||h.graze||k!=='A'&&(p.graze||p.initial))continue
          comparable.push(Math.abs(h.t-p.t))
          if(Math.abs(h.t-p.t)>1)diffs.push(tag(rows[i]))
        }
        result[k]={exact:count(input,(h,i)=>predictions[i].code===h.code),
          binary:count(input,(h,i)=>hits(h)===hits(predictions[i])),
          extra:count(input,(h,i)=>!hits(h)&&hits(predictions[i])),
          missing:count(input,(h,i)=>hits(h)&&!hits(predictions[i])),
          timing:{n:comparable.length,overOne:diffs}}
      }
      return result
    }
    out[mode]={pose:countsFor(v.map(x=>x.hit)),fixed:countsFor(v.map(x=>x.fixed)),
      initial:count(v,x=>hits(x.hit)&&x.hit.initial),
      edges:counts(v.filter(x=>x.edge).map(x=>x.edge.type)),qualified:count(v,x=>x.edge?.candidate),
      clear:counts(v.filter(x=>x.edge?.clearEntry).map(x=>x.edge.type))}
  }
  return out
}
export function summary({results,poses}){
  const a=results.rows,byKey=new Map(a.map(r=>[tag(r),r]))
  const rows=poses.rows.filter(r=>r.action)
  for(const x of rows){
    const r=byKey.get(tag(x))
    assert.equal(r.w,x.w)
    assert.deepEqual(r.results.A,x.A)
    assert.equal(r.clip,x.action)
  }
  const scope=f=>witness(rows.filter(r=>f(byKey.get(tag(r)))),byKey)
  const versus=k=>{
    const set=rows.filter(r=>byKey.get(tag(r)).opponent===k&&r.action<6)
    return {n:set.length,rms:set.reduce((s,r)=>s+r.deviation.rms,0)/set.length}
  }
  return {build:meta.build,table:results.table,poseHash:hash(poses.rows),resultHash:hash(results),
    all:outcomes(a),guard:outcomes(a.filter(r=>r.role===0)),pike:outcomes(a.filter(r=>r.role===1)),
    held:outcomes(a.filter(r=>r.group==='保留输入')),
    witnessed:scope(()=>true),witnessHeld:scope(r=>r.group==='保留输入'),
    continuous:witness(rows.filter(r=>!r.window.unstable),byKey),
    continuousEarly:witness(rows.filter(r=>!r.early.unstable),byKey),
    seams:{unstable:rows.filter(r=>r.window.unstable).map(tag),bridges:rows.filter(r=>r.window.bridge).map(tag),
      changedRadius:rows.filter(r=>r.radii[0]!==r.radii[1]).map(tag)},
    witnessSword:scope(r=>r.clip<=5),witnessPike:scope(r=>r.role===1),
    tip:{guard:versus(0),pike:versus(1)},samples:poses.rows.reduce((n,r)=>n+r.samples,0)}
}
if(import.meta.main){
  const data=load(...process.argv.slice(2)),out=summary(data)
  save(outputDirectory('summary'),'summary.json',out)
  console.log(out.all.window,out.witnessed.window.pose)
}
