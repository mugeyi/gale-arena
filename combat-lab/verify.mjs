import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {cpus, release} from 'node:os'
import {snapshot} from './serve.mjs'
import {sources} from '../source-inputs.js'
import {catalog,cases,create,setup} from './cases.js'
import {build,cursor,display} from './timeline.js'
import {step,report,finish,init} from '../sim.js'
import {stepView,seekView} from '../view-motion.js'
import {plans} from '../orders.js'
import {recording,archive,restore} from '../replay.js'
import {mirror} from '../arena.js'

const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const raw=x=>JSON.stringify(x)
const get=url=>JSON.parse(readFileSync(url,'utf8'))
const date=new Date()
const start=snapshot().manifest
const previous=new URL('../.experiments/combat-v2-6f1bf2a/evidence/',import.meta.url)
const same=existsSync(new URL('identity.json',previous))&&get(new URL('identity.json',previous)).engine===start.engine
const prior=same?get(new URL('drills.json',previous)).matrix:null
const used=sources(['combat-lab/verify.mjs','combat-lab/calibrate.mjs','combat-lab/browser-check.mjs','combat-lab/wrist.js','combat-lab/actors.js'])
const fixtures={}
let steps=0,states=0,history=0
for(const [name,base] of Object.entries(cases)){
  const input=catalog[name]?setup(name):base
  const run=build(input)
  const b=create(base),live=create(input),read=cursor(run)
  for(let t=0;t<=run.last;t++){
    if(t){step(b);stepView(live);steps++}
    for(const candidate of [live,read(t),run.tape.seek(t)]){
      assert.deepEqual(candidate,b,name+' state mismatch at '+t)
      states++
    }
    const before=raw(live)
    for(const mode of [true,false]){
      if(t){
        const frame=display(run,live,t-.25,mode)
        assert.equal(frame.arrows.length,live.arrows.length+(mode?(run.tails.get(t)?.length??0):0))
      }
      assert.equal(display(run,live,t,mode),live)
    }
    assert(before===raw(live))
  }
  const seeks=[]
  for(const t of [run.last,0,1,19,20,Math.floor(run.last/2),run.last-1,run.last]){
    if(t>run.last)continue
    const real=run.tape.seek(t)
    assert.deepEqual(real,read(t),name+' backseek '+t)
    seeks.push(t)
  }
  assert.deepEqual(run.log.filter(e=>!['miss','cancel'].includes(e.kind)).map(e=>[e.tick,e.kind,e.id]),
    b.events.filter(e=>e[1]!=='end').map(e=>e.slice(0,3)))
  const hash=sha(report(b))
  if(prior?.[name]){assert.equal(hash,prior[name].hash,name+' historical report');history++}
  fixtures[name]={hash,steps:b.tick,seeks,events:b.events.length,observations:run.log.length,
    overlay:run.log.filter(e=>['miss','cancel'].includes(e.kind))}
}
assert.equal(Object.keys(catalog).length,43)
assert.equal(Object.keys(fixtures).length,55)
assert.equal(fixtures.retreat.overlay[0].kind,'miss')
assert.equal(fixtures.cancel.overlay[0].kind,'cancel')
assert.equal(fixtures.turned.overlay[0].kind,'miss')
assert.equal(fixtures.kite.overlay.length,2)
if(prior)assert.equal(history,49)
assert.throws(()=>setup('sabre',-1))
assert.throws(()=>setup('sabre',17,-1.54))
const wall=build(setup('compact2')).log.filter(e=>e.tick===83&&e.horse)
assert.equal(wall.reduce((n,e)=>n+e.damage,0),96)
assert(wall.every(e=>e.loss===66))
console.log('fixed cases / steps / identical states / reference reports',Object.keys(fixtures).length,steps,states,history)
const b=init(17),v=init(17),tape=recording(v),checkpoints=[]
let resume
while(!b.result){
  step(b);stepView(v);tape.save(v)
  assert(raw(b)===raw(v),'full step mismatch '+b.tick)
  if([1,19,20,223,271,356,669].includes(b.tick)){
    const ref=sha(report(b))
    assert.equal(sha(report(seekView(tape,b.tick))),ref)
    checkpoints.push([b.tick,ref])
  }
  if(b.tick===271)resume=restore(archive(b)).b
}
const hash=sha(report(b)),again=sha(report(finish(resume)))
assert.equal(hash,again)
if(same)assert.equal(hash,get(new URL('full.json',previous)).hash)
const swapped=finish(init(17,plans[1],plans[0]))
mirror(b,swapped)
const full={seed:17,hash,checkpoints,resume271:again,result:b.result,ticks:b.tick,events:b.events.length,
  mirror:'passed',mirrored:sha(report(swapped))}
console.log('full',b.tick,b.events.length,hash)
const {calibrate}=await import('./calibrate.mjs')
const result=calibrate()
assert.deepEqual(snapshot().manifest,start,'inputs changed while verifying')
assert.deepEqual(sources(Object.keys(used)),used)
const output={date:date.toISOString(),cpu:cpus()[0].model,os:release(),manifest:start,used,full,
  summary:{cases:Object.keys(fixtures).length,steps,states,history},fixtures,wall,...result}
if(process.argv.includes('--save')){
  const dest=new URL('../.experiments/combat-lab-check-'+date.getTime()+'/',import.meta.url)
  mkdirSync(dest)
  const file=new URL('result.json',dest)
  writeFileSync(file,JSON.stringify(output,null,2),{flag:'wx'})
  console.log(fileURLToPath(file))
}
console.log('verified',start.build)
