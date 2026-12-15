// Explicit Node-only entry. The S0–S2 loader never imports this file.
import {appendFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {serialize} from 'node:v8'
import assert from 'node:assert/strict'
import {authenticate,bytes,identify,sha,jsonHash} from './identity.mjs'
import {openBytes} from '../index.js'
import {reader} from './query.mjs'

const eq=assert.deepStrictEqual
const time=()=>performance.now()
const rss=()=>process.resourceUsage().maxRSS
const encode=file=>Buffer.from(JSON.stringify(file))
const fail=(name,t,e)=>new Error(name+' at '+t+' · '+e.message.slice(0,450))

function budget(path){
  writeFileSync(path,'',{flag:'wx'})
  let starts=0,steps=0,pending=0
  const log=record=>appendFileSync(path,JSON.stringify(record)+'\n')
  function reserve(name,limit){
    assert(starts<24 && steps+pending+limit<=36000,'budget exhausted')
    const id=++starts, start=time()
    pending+=limit
    log({id,name,reserved:limit,phase:'before-init'})
    return n=>{
      assert(n<=limit)
      pending-=limit
      steps+=n
      log({id,name,steps:n,phase:'complete',ms:time()-start,peakKiB:rss()})
    }
  }
  return {reserve,totals:()=>({starts,steps,pending})}
}

// Compare every own enumerable world field at the two boundaries; history
// arrays are append-only, checked by new slice, then in full at the endpoint.
function comparator(file){
  const stream=createHash('sha256')
  let ne=0,nd=0,frames=0,passes=0
  function compare(a,b){
    const t=a.tick
    const frame=({events,decisions,...state})=>({state,events:events.slice(ne),decisions:decisions.slice(nd)})
    try{
      assert.equal(t,frames)
      const x=frame(a),y=frame(b)
      eq(x,y)
      // Saved arrays have the official JSON wire representation (e.g. -0 becomes 0).
      // The two live states above are compared before serialization.
      eq(JSON.stringify(x.events),JSON.stringify(file.events.slice(ne,a.events.length)))
      eq(JSON.stringify(x.decisions),JSON.stringify(file.decisions.slice(nd,a.decisions.length)))
      ne=a.events.length
      nd=a.decisions.length
      if(Object.hasOwn(a,'passes')) passes++
      const buf=serialize([t,t?'X':'initial',x])
      stream.update(String(buf.length)+':').update(buf)
      frames++
    }catch(e){throw fail('state / ordered append',t,e)}
  }
  return {compare,finish:()=>({frames,decisions:nd,events:ne,passesFrames:passes,stream:stream.digest('hex')})}
}

export async function createSession(ledgerPath){
  const pins=authenticate()
  const {init,step}=await import('../../sim.js')
  const {restore,archive}=await import('../../replay.js')
  const {recorder}=await import('./history.mjs')
  const {mirror}=await import('../../arena.js')
  const meter=budget(ledgerPath), cache=new Map(),derived=new Map()
  let blocked=false,uses=0
  function original(name){
    assert(Object.hasOwn(pins.sources,name),'not an approved input')
    const {path,sha256}=pins.sources[name]
    const raw=bytes(path)
    return {raw,file:identify(raw,sha256),source:path}
  }
  function start(f){
    return init(f.seed,...structuredClone(f.plans),...structuredClone(f.counts),false,false,true,true,f.slopes,f.ruleset)
  }
  function swapInput(){
    const {file:f}=original('GP')
    const close=meter.reserve('GP-swap/generate',2400)
    const b=start({...f,plans:f.plans.toReversed(),counts:f.counts.toReversed()})
    while(!b.result && b.tick<2400) step(b)
    close(b.tick)
    assert(b.result)
    return encode(archive(b))
  }
  async function build(name){
    const startMs=time()
    const swap=name==='GP-swap'
    if(swap) derived.set(name,swapInput())
    const generated=derived.get(name)
    const {raw,file,source}=generated?
      {raw:generated,file:identify(generated,sha(generated)),source:swap?'derived GP swap':'derived OO prefix'}:
      original(name)
    const {tick}=file
    const identity={...pins.common,source,sha256:sha(raw),direction:swap?'swapped':'asSaved',
      parent:generated?pins.sources[swap?'GP':'OO'].sha256:null}
    const key=jsonHash(identity)
    const staticDb=await openBytes(raw)
    eq(staticDb.query().source.sha256,identity.sha256)
    const closeRestore=meter.reserve(name+'/restore',tick)
    const restored=restore(structuredClone(file)).b
    closeRestore(restored.tick)
    eq(archive(restored),file)
    const doneOff=meter.reserve(name+'/off',tick)
    const a=start(file)
    const doneOn=meter.reserve(name+'/on',tick)
    const b=start(file)
    const scan=recorder(file),proof=comparator(file)
    const prefixes=[]
    scan.initial(b)
    proof.compare(a,b)
    if(name==='OO') prefixes.push(['OO-0',encode(archive(a))])
    while(a.tick<tick){
      assert(!a.result && !b.result,'attempt to advance terminal state')
      try{
        scan.before(b)
        step(a)
        step(b)
        scan.after(b)
      }catch(e){throw fail('scan '+name,b.tick,e)}
      proof.compare(a,b)
      if(name==='OO' && a.tick===327) prefixes.push(['OO-327',encode(archive(a))])
    }
    doneOff(a.tick)
    doneOn(b.tick)
    eq(a,b)
    eq(restored,b)
    eq(archive(b),file)
    const reportHash=jsonHash(archive(b))
    assert.equal(reportHash,jsonHash(file),'archive order')
    if(!generated) assert.equal(sha(bytes(source)),identity.sha256)
    for(const [id,raw] of prefixes) derived.set(id,raw)
    const data=scan.data
    const api=reader(file,data,identity,key)
    const audit={name,key,identity,through:tick,result:file.result,reportHash,
      ...proof.finish(),...data.counters,arrows:data.flights.length,
      readMs:time()-startMs,peakKiB:rss(),sourceAfter:generated?sha(raw):sha(bytes(source))}
    if(swap) mirror(cache.get('GP').world,b)
    return {api,audit,world:b,data}
  }
  async function reconstruct(name){
    assert(!blocked,'failed or busy session')
    blocked=true
    if(!cache.has(name)){
      if(name==='GP-swap') assert(cache.has('GP'),'verify GP first')
      if(name==='OO-0'||name==='OO-327') assert(cache.has('OO'),'verify OO first')
      cache.set(name,await build(name))
    }else uses++
    blocked=false
    const {api,audit}=cache.get(name)
    return {query:api.query,usage:api.usage,audit:structuredClone(audit)}
  }
  return {reconstruct,pins:structuredClone(pins),
    stats:()=>({...meter.totals(),uses,cache:[...cache.keys()]}),
    release:name=>cache.delete(name)}
}
