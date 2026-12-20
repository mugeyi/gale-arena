import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {pair,deploy} from './fixtures.js'
const root=resolve(process.argv[2]??'.work/combat-joint-rig-1797699192710')
const load=f=>import(pathToFileURL(join(root,f)))
const {meta,hash,sha}=await load('combat-lab/trial/identity.mjs')
assert.equal(meta.review,'96b330524204530ee091dba2611a6202439699071b4366f8069a1577db1d6346')
const {tools}=await load('combat-lab/flight/bake.mjs'),{track,run}=await tools(root)
const {step,report}=await load('sim.js'),{recording}=await load('replay.js')
const {unseat,recover}=await load('mounts.js')
const {setup}=await load('combat-lab/trial/run.js'),{trials}=await load('combat-lab/trial/cases.js')
const {data}=await load('combat-lab/converge/keys.js')
const {weapon}=await load('combat-lab/flight/space.js')
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const fmt=x=>Math.round(1e4*x)/1e4
const records=[],keys={}
function custom(input){
  const b=deploy(setup(input,'I'),input,unseat,recover),tape=recording(b)
  const r={tape,tails:new Map(),notes:[]}
  while(!b.result&&b.tick<input.ticks){
    step(b);tape.save(b);r.notes.push(...b.notes)
  }
  return {...r,last:b.tick,report:report(b)}
}
const foot={grounded:true,defer:999}
const types={mounted:[5,1.92,{}],general:[5,1.64,foot],longarm:[3,2.46,foot],soldier:[3,1.66,{...foot,kit:1}],ranger:[4,1.66,{...foot,kit:1}]}
for(const [key,[k,d,state]] of Object.entries(types)){
  const count=key==='mounted'?3:['soldier','ranger'].includes(key)?2:1
  for(let ordinal=0;ordinal<count;ordinal++)for(const [context,v] of [['Foot',1],['Horse',3]]){
    const input=pair(k,v,d,state,{defer:999},22)
    for(let j=0;j<ordinal;j++)input.red.unshift([0,-45,12+j*2])
    const r=custom(input),rig=track(r),u=r.tape.seek(1).units[ordinal],W=u.animEnd
    assert(u.wind>0,key)
    const frames=Array.from({length:145},(_,i)=>rig.at(W-5+i/16,ordinal))
    rig.dispose()
    for(const p of frames)assert(p.grip&&p.tip,key+' '+p.t)
    const name=key+(ordinal||'')+context
    keys[name]=frames.filter((p,i)=>i%2===0).map(p=>[p.grip,p.tip,p.edge])
    const travel=dist(frames[0].tip,frames.at(-1).tip)
    records.push({key:name,ordinal,W,input,signature:hash(r.report),travel,frames})
  }
}
// Do not use the visual guided hands to drive a second grip correction.
for(const k of [1,2,3,4,5,6,7,8,9]){
  const input=pair(k<7?0:1,1,k<7?1.54:2.64,{}, {},22)
  const r=custom(input),W=r.tape.seek(1).units[0].animEnd,rig=track(r)
  const frames=Array.from({length:49},(_,i)=>rig.at(W-3+i/16,0,k))
  rig.dispose()
  const residuals=[]
  for(let i=0;i<=48;i+=2){
    const p=frames[i],prior=data.arms[k][i/2]
    assert(p.tip&&p.clip.startsWith('Act_0'+k),k+' '+p.clip)
    residuals.push(k===6?dist(p.disc[0],prior.disc[0]):dist(p.tip,prior.tip))
  }
  records.push({key:'act'+k,input,W,signature:hash(r.report),frames,residuals})
}
// Measure the arrow with the actual socket on the last release frame and
// a full step later. Keep the existing trajectory if the reference matches.
const {arrowAt}=await load('combat-lab/flight/space.js')
for(const key of ['bow','bowMove','bowMove2','rider','rideRight','rideLeft','kite','pinch','lastHit','loftLine','allFive','charge','opposed','horseFront','point','checked','rideThrough']){
  const input=trials[key].input,r=run(input,'I'),rig=track(r)
  const id=key==='bowMove2'||key==='loftLine'?1:key==='allFive'?9:0
  const n=r.notes.find(n=>n.id===id&&(n.code==='release'||n.hit&&['charge','point'].includes(n.mode)))
  if(!n){rig.dispose();continue}
  const W=n.arrow?n.tick:n.hit.t
  const frames=[],residuals=[]
  for(let i=0;i<=16;i++){
    const t=W+(n.arrow?i/16:(i-16)/16)
    const p=rig.at(t,id),b=r.tape.seek(Math.ceil(t)),u=b.units[id]
    if(!p.world)continue
    const q=n.arrow?arrowAt(n.arrow,t):weapon(r.tape.seek(n.tick).units[id].field,u,t,t-b.tick+1).blade.b
    residuals.push(dist(p.world,q));frames.push(p)
  }
  rig.dispose()
  records.push({key,input,id,W,signature:hash(r.report),frames,residuals})
}
const dismount=custom(pair(4,1,10,foot,{},35))
const bow=track(dismount),fire=dismount.notes.find(n=>n.code==='release')
const release=bow.at(fire.tick,0)
assert.equal(release.kind,'飞箭')
const dismounted=release.tip
bow.dispose()
const out=resolve('.experiments','joint-sample-'+Date.now())
mkdirSync(out)
const result={engine:meta.base.engine,review:meta.review,rig:meta.build,node:process.version,keys,
  source:sha(readFileSync(import.meta.filename)),fixtures:sha(readFileSync(join(import.meta.dirname,'fixtures.js'))),
  table:hash(keys),records,dismounted,release}
writeFileSync(join(out,'observations.json'),JSON.stringify(result),{flag:'wx'})
console.log(out)
console.log(result.table,records.length,records.reduce((s,r)=>s+r.frames.length,0))
