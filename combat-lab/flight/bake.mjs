// Read the sealed R5 rig in a private Node process. Store measurements
// independently of presentation and never import the renderer in a match.
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const prior='b07f4507eb0a48de0f914d322ca380499205ef71cb910a0e8817ba9113219f5c'
export const base='.work/combat-fit-1797674648234'
export async function tools(path){
  const load=s=>import(pathToFileURL(resolve(path,s)))
  const {meta,read}=await load('combat-lab/trial/identity.mjs')
  const {ground,wrap}=await load('sim.js')
  const {run}=await load('combat-lab/trial/run.js')
  const {cases}=await load('combat-lab/cases.js')
  await load('combat-lab/hook.mjs')
  const {actors,observe}=await load('combat-lab/actors.js')
  const {cursor}=await load('combat-lab/timeline.js')
  const {rigFiles}=await load('combat-lab/files.mjs')
  const {prepareCompany}=await load('company.js')
  const {prepareHorses}=await load('horse-runtime.js')
  const T=await import('three')
  const bytes=rigFiles.map(f=>new Uint8Array(read(f)).buffer)
  const humans=await prepareCompany(...bytes.slice(0,4)),horses=await prepareHorses(...bytes.slice(4))
  function track(r){
    const pool=actors(horses,humans),sample=cursor(r),cam=new T.PerspectiveCamera(40,1.8,.06,240)
    return {dispose:pool.dispose,at(t,id){
      const b=sample(t),u=b.units[id],f=t-b.tick+1
      const x=u.px+(u.x-u.px)*f,z=u.pz+(u.z-u.pz)*f,h=ground(x,z)
      const a=u.a+wrap(u.pa-u.a)*(1-f),c=u.sign*Math.cos(a),s=u.sign*Math.sin(a)
      cam.position.set(x,2.75+h,z+5)
      cam.lookAt(x,1+h,z)
      cam.updateMatrixWorld()
      const frame=pool.draw(r,b,t,true,cam),p=observe(pool.group,frame,t,id),w=p.weapon
      const round=v=>v.map(q=>Math.round(q*1e4)/1e4)
      const local=v=>round([(v.x-x)*c+(v.z-z)*s,v.y-h,(v.z-z)*c-(v.x-x)*s])
      return {t,id,clip:p.layers[0]?.name,kind:w?.kind,axis:a,root:[x,h,z],
        grip:w&&local(w.grip),tip:w&&local(w.tip),world:w&&round(w.tip.toArray()),
        head:p.body&&local(p.body.head),chest:p.body&&local(p.body.chest),
        left:p.left&&local(p.left),hand:p.hand&&local(p.hand)}
    }}
  }
  return {meta,cases,track,run}
}
if(import.meta.main){
  const {track,run,cases,meta}=await tools(base)
  assert.equal(meta.build,prior)
  const rows={}
  function add(key,input,id,t){
    const r=run(input,'F'),rig=track(r)
    const q=r.tape.seek(t),u=q.units[id]
    const points=Array.from({length:17},(_,i)=>rig.at(t-3+i/4,id))
    rig.dispose()
    rows[key]={id,t,end:u.animEnd,input,events:r.tape.events,points}
  }
  for(const [key,n,t] of [['great',4,35],['sabre',3,51],['riderBlade',3,38],['point',6,7],['bow',2,15],['rider',3,13]]){
    for(let i=0;i<n;i++){
      const input=structuredClone(cases[key])
      input.red.unshift(...Array.from({length:i},(_,j)=>[0,-22,j*2,0,{ready:999}]))
      input.ticks=t+2
      add(key+i,input,i,t)
      if(['sabre','riderBlade','point'].includes(key)){
        const bare=structuredClone(input)
        bare.blue[0][0]=1
        add(key+'Free'+i,bare,i,t)
      }
    }
  }
  const tight=structuredClone(cases.compact2)
  tight.red[0][1]=-1.48
  tight.rules[0].rules.pop()
  tight.ticks=14
  add('low',tight,3,8)
  add('high',tight,6,8)
  for(const [who,id] of [['compact2',3],['double',6],['checked',3]]){
    add(who+'Wait',cases[who],id,74)
  }
  for(const [key,id,t] of [['charge',0,74],['opposed',0,56],['checked',3,83],['compact2',3,83],['double',6,83],['kite',0,13],['trot',0,45]])
    add(key,cases[key],id,t)
  const dir=resolve('.experiments','flight-bake-'+Date.now())
  mkdirSync(dir)
  const data={prior,node:process.version,script:createHash('sha256').update(readFileSync(import.meta.filename)).digest('hex'),rows}
  const bytes=JSON.stringify(data)
  writeFileSync(join(dir,'tracks.json'),bytes,{flag:'wx'})
  console.log(dir)
  console.log(createHash('sha256').update(bytes).digest('hex'))
}
