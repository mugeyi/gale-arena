import assert from 'node:assert/strict'
import {meta,hash,out,read} from './identity.mjs'
import {trials} from './cases.js'
import {run} from './run.js'
import {local,pathFor,frame} from './sweep.js'
import {coarse} from '../infantry/profiles.js'
import {len,sub,quant} from '../infantry/geometry.js'
import {progress} from './phase.js'
const {capture}=await import('./rig.mjs')
const save=out('pose'),table=JSON.parse(read('full-tracks.json'))
assert.equal(hash(table),meta.trajectory)
const tip=(path,k)=>path[k===6?0:2]
const mm=(a,b)=>quant(1000*len(sub(a,b)),1000)
function stats(a){
  a.sort((a,b)=>a-b)
  return {n:a.length,rms:quant(Math.sqrt(a.reduce((v,x)=>v+x*x,0)/a.length),100),
    p50:a[Math.floor(.5*a.length)],p95:a[Math.floor(.95*a.length)],max:a.at(-1)}
}
const calibration={}
for(let k=1;k<=9;k++){
  const old=[],keys=[],proxy=[],short=[]
  for(let i=0;i<193;i++){
    if(i%32===0)continue // No interpolation knots in the error measure.
    const t=i/64-3,p=tip(table.clips[k].samples[i].path,k)
    old.push(mm(tip(coarse(k,t),k),p))
    keys.push(mm(tip(local(k,t),k),p))
    proxy.push(mm(tip(pathFor({clip:k},t),k),p))
    if(k>6)short.push(mm(tip(pathFor({clip:k,mode:'short'},t),k),p))
  }
  calibration[k]={coarse:stats(old),keys:stats(keys),proxy:stats(proxy),short:k>6?stats(short):null}
}
const witness=[]
const timing=[]
for(const key of ['front','middle'])for(const version of ['fast','V','slow']){
  const r=run(trials[key].input,version),rig=capture(r),s=r.tape.seek(1).units[0].stroke
  const pre=s.end-s.start+1,poses=[]
  for(let dt=-pre;dt<=0;dt+=.25){
    const normalized=progress(s,s.end,dt,pre)
    assert(normalized>=0&&normalized<=1)
    if(dt>=-3)assert.equal(normalized,1+dt/s.originalPre)
    if(dt%1===0){
      const visual=rig.at(s.end+dt,0)(0)
      poses.push({dt,normalized,clip:visual.clip,tip:visual.path?.[2]})
    }
  }
  rig.dispose()
  timing.push({key,version,pre,poses})
}
// Render the resolved state at the fractional instant and measure the
// on-screen mesh in world space. Weapon length/axis checked in capture().
for(const key of ['front','trading','variants','answer','crowd','expose','narrow','slide','press','staff',
  'middle','short','closePike','clear','crossPike','retire','advance','ranks','lineFight','lines']){
  const r=run(trials[key].input,'V'),rig=capture(r)
  for(const row of r.notes.filter(n=>n.hit?.point&&n.hit.t>=n.tick-1&&n.hit.t<=n.tick).slice(0,12)){
    const {id,target,tick,hit,mode,clip}=row
    const b=r.tape.seek(tick),actor=b.units[id],receiver=b.units[target]
    const f=frame(actor,[receiver],tick,hit.t-tick+1,true)
    const render=rig.at(hit.t,id,false),actual=render(id)
    const measured=actual.path&&actual.clip==='Act_'+String(clip).padStart(2,'0')+'/upper'
    const shield=f.receivers[0].shield
    const visual=shield?render(target).shield:null
    const p=tip(f.path,clip),q=measured?tip(actual.path,clip):null
    witness.push({key,tick,id,target,mode,clip,code:row.code,t:hit.t,actual:actual.clip,legs:actual.legs,
      proxy:p,observed:q,error:q?mm(q,p):null,shield:visual?mm(visual[0],shield.centre):null})
  }
  rig.dispose()
}
const measured=witness.filter(w=>w.error!=null)
assert(measured.length>20)
const byMode=Object.fromEntries([...new Set(measured.map(w=>w.mode))].map(mode=>
  [mode,stats(measured.filter(w=>w.mode===mode).map(w=>w.error))]))
const result={build:meta.build,table:meta.trajectory,node:process.version,unit:'mm',calibration,timing,byMode,
  shield:stats(witness.map(w=>w.shield).filter(x=>x!=null)),witness,missing:witness.length-measured.length}
save('poses.json',result)
console.log(witness.length,result.missing,byMode,result.shield)
