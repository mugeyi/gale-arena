import assert from 'node:assert/strict'
import {startBattle,step,report} from '../sim.js'
import {recording,archive,restore} from '../replay.js'
import {screenRecording} from '../wheel-frames.js'
import {stepView,seekView} from '../view-motion.js'
import {evidence,hash} from './evidence.mjs'
const save=evidence('playback')
const targets=[0,1,19,20,21,193,251,438,475,591,701,715,969,1341,1645,2001]
const b=startBattle(17)
const raw=recording(b),screen=screenRecording(b)
const saved=new Map(),seen=new Set(),probes={}
function capture(){
  if(!targets.includes(b.tick)&&!b.result)return
  const x=structuredClone(b)
  saved.set(b.tick,x)
  if([0,475,1341].includes(b.tick)||b.result)probes[b.tick]=archive(b)
}
capture()
const shots={}
while(!b.result){
  step(b)
  for(const n of b.notes){
    seen.add(n.code)
    if(n.hit&&n.hit.t&&!shots[n.mode+'/'+n.code])shots[n.mode+'/'+n.code]={t:b.tick,id:n.id,target:n.target,part:n.hit.part}
  }
  raw.save(b)
  screen.save(b)
  capture()
}
const full=archive(b)
const samples=[]
for(const [t,state] of [...saved].reverse()){
  const key=hash(report(state))
  for(const [kind,copy] of [['single',raw.seek(t)],['display',seekView(raw,t)],['split',screen.seek(t)],['splitDisplay',seekView(screen,t)]]){
    if(hash(report(copy))!==key){
      const delta=[]
      for(const u of copy.units){
        const v=state.units[u.id]
        if(hash(u)!==hash(v))delta.push([u.id,Object.keys(u).filter(k=>JSON.stringify(u[k])!==JSON.stringify(v[k])),Object.keys(v).filter(k=>!(k in u))])
      }
      throw Error('diverged '+kind+'/'+t+' '+JSON.stringify(delta.slice(0,6)))
    }
    assert.equal(hash(copy.notes),hash(state.notes),kind+'/notes/'+t)
  }
  samples.push({t,key})
}
const replayed=screen.seek(0)
while(!replayed.result){
  stepView(replayed,screen.advanceFrame)
  if(saved.has(replayed.tick)){
    const state=saved.get(replayed.tick)
    assert.equal(hash(report(replayed)),hash(report(state)),'continuous split/'+replayed.tick)
    assert.equal(hash(replayed.notes),hash(state.notes))
  }
}
const restored=[]
for(const [t,data] of Object.entries(probes)){
  assert.equal(data.version,11)
  assert.equal(data.combatVersion,2)
  assert.equal(data.movementVersion,1)
  const {b:other,tape}=restore(JSON.parse(JSON.stringify(data)))
  assert.deepEqual(archive(other),data)
  if(other.tick)assert.equal(tape.seek(other.tick-1).tick,other.tick-1)
  while(!other.result)step(other)
  assert.equal(hash(archive(other)),hash(full))
  restored.push(+t)
}
for(const bad of [{version:10},{combatVersion:1},{movementVersion:2},{trial:{}},{notes:[]},{version:12},{tick:2401}]){
  assert.throws(()=>restore({...probes[0],...bad}))
}
for(const field of ['combatVersion','movementVersion']){
  const partial=structuredClone(probes[0])
  delete partial[field]
  assert.throws(()=>restore(partial))
}
const tamper=structuredClone(probes[475])
tamper.events.pop()
assert.throws(()=>restore(tamper))
const reports={}
for(const t of [475,b.tick])reports[t]=save('v11-'+t+'.json',Buffer.from(JSON.stringify(probes[t])))
console.log(save('results.json',{samples,restored,seen:[...seen],shots,final:b.result,reports,costs:screen.costs}),samples.length,b.result)
