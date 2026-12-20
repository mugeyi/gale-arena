// Optional rendering comparison. Run the unchanged H tape through two
// observers. No snapshot files are written back to the shared source tree.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {join,resolve,basename} from 'node:path'
import {snapshot} from '../../serve.mjs'
import {root,meta,out,hash,sha,load,read,run,trials} from '../checks/where.mjs'
const {tools}=await load('combat-lab/flight/bake.mjs')
const {hedge}=await load('combat-lab/flight/close.js')
const {weapon}=await load('combat-lab/flight/space.js')
const {frame}=await load('combat-lab/fit/shape.js')
const {manifest,store}=snapshot()
assert.equal(manifest.engine,meta.base.engine)
const files={...meta.files},diff={}
for(const [name,h] of Object.entries(manifest.files))if(h!==meta.base.files[name]){
  assert(['company.js','pose-contact.js','art.js','view-motion.js','combat-clips.js','combat-lab/actors.js',
    'pike-guides.js','pike-motion.js','human-motion/arsenal/arsenal.glb'].includes(name),name)
  diff[name]=[meta.base.files[name]??null,h]
}
assert(diff['pike-motion.js'])
const dir=resolve('.work','combat-balance-visual-'+Date.now())
mkdirSync(dir)
for(const f of new Set([...Object.keys(files),...Object.keys(diff)])){
  let b=diff[f]?store.get('/'+f):read(f)
  assert.equal(sha(b),diff[f]?.[1]??files[f])
  // Apply the same two lab-only renderer adaptations as rounds 4 and 6.
  if(diff[f]&&f==='combat-clips.js'){
    let s="import {progress} from './combat-lab/trial/phase.js'\n"+b.toString()
    for(const pick of ['pick(1, 6, 43)','pick(7, 3, 48)']){
      assert.equal(s.split(pick).length,2)
      s=s.replace(pick,'(u.stroke?.end === endTick ? u.stroke.clip : '+pick+')')
    }
    assert(s.includes('hit * (1 + age / Math.max(1, pre))'))
    b=s.replace('hit * (1 + age / Math.max(1, pre))','hit * progress(u.stroke, endTick, age, pre)')
  }
  if(diff[f]&&f==='art.js'){
    assert(b.toString().includes('dy = ground(a.x, a.z) + 1 - h'))
    b=b.toString().replace('dy = ground(a.x, a.z) + 1 - h','dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h')
  }
  mkdirSync(join(dir,f,'..'),{recursive:true})
  writeFileSync(join(dir,f),b,{flag:'wx'})
  files[f]=sha(b)
}
const variant={...meta,visualOnly:true,base:manifest,previous:meta.build,files,build:hash(files)}
writeFileSync(join(dir,'trial.json'),JSON.stringify(variant,null,2),{flag:'wx'})
const sources=[await tools(root),await tools(dir)]
const save=out('visual'),rows=[],reports={}
for(const key of ['short','checked','compact2','double','depthRide','depthSet','braceCav','packed','shiftRow',
  'lane','earlyHeavy','lateHeavy','bothHeavy','slantBow','drawHit','loftLine']){
  const r=run(trials[key].input,'H'),rigs=sources.map(x=>x.track(r))
  reports[key]=hash(r.report)
  const seen=new Set()
  for(const n of r.notes){
    if(n.balance)continue
    const id=n.id,kind=r.report.units[id].k
    const action=kind===1&&n.hit?.t>0?'pike':n.code==='release'?'arrow':null
    if(!action||seen.has(id))continue
    seen.add(id)
    const t=action==='pike'?n.hit.t:n.tick
    const b=r.tape.seek(n.tick),u=b.units[id],v=b.units[n.target],f=t-n.tick+1
    if(f<0||f>1)continue
    const aim=action==='arrow'?n.arrow.flight.start:
      n.mode==='hedge'?hedge(u,v,f,n.hit.rear,b.trial.field).point.b:
      n.field?weapon(u.field,u,t,f).blade.b:frame(u,[v],n.tick,f).path[2]
    const views=rigs.map(x=>x.at(t,id))
    const gap=views.map(x=>x.world?Math.round(10000*Math.hypot(...x.world.map((p,j)=>p-aim[j])))/10:null)
    rows.push({key,id,t,action,mode:n.mode,code:n.code,aim,gap,views})
  }
  for(const n of r.notes.filter(n=>n.code==='break')){
    for(const f of [0,.25,1,4]){
      const t=n.tick+f
      rows.push({key,id:n.id,t,action:'break',mode:n.mode,views:rigs.map(x=>x.at(t,n.id))})
    }
  }
  rigs.forEach(x=>x.dispose())
}
const script=sha(readFileSync(import.meta.filename))
save('comparison.json',{original:meta.build,engine:manifest.engine,source:manifest.build,copy:basename(dir),visual:variant.build,
  node:process.version,script,diff,reports,rows})
console.log(manifest.build,variant.build,rows.length)
