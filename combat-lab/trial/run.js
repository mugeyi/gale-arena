import {step,report} from '../../sim.js'
import {recording} from '../../replay.js'
import {create} from '../cases.js'
import {variants} from './rules.js'
export function setup(input,key){
  const b=create(input)
  if(!Object.hasOwn(variants,key))throw Error('unknown trial')
  if(key!=='A'){
    b.trial={...variants[key],version:'trial/4',key}
    b.notes=[]
  }
  return b
}
export function run(input,key,inspect){
  const b=setup(input,key),tape=recording(b),notes=[],tails=new Map(),log=[]
  const hp=[],history=[]
  function save(){
    const units=b.units.map(u=>u.hp)
    hp.push(units)
    history.push([b.events.length,...b.units.flatMap(u=>[u.hp,u.x,u.z,u.a])])
    inspect?.(b)
  }
  save()
  while(!b.result&&b.tick<input.ticks){
    const due=b.arrows.filter(a=>a.end===b.tick+1),n=b.events.length
    step(b)
    if(due.length)tails.set(b.tick,due)
    if(b.notes)notes.push(...b.notes)
    for(const [tick,kind,id,target,damage] of b.events.slice(n))
      log.push({tick,kind,id,target,damage})
    tape.save(b)
    save()
  }
  return {input,key,tape,tails,log,notes,last:b.tick,history,hp,report:report(b)}
}
export const first=(a,b)=>a.findIndex((row,i)=>JSON.stringify(row)!==JSON.stringify(b[i]))
export function difference(a,b){
  const el=r=>Array.from({length:r.last+1},()=>[])
  const events=r=>{
    const e=el(r)
    for(const row of r.tape.events)e[row[0]].push(row.slice(1))
    return e
  }
  const pose=a.history.findIndex((row,i)=>row.some((v,j)=>j>0&&j%4!==1&&v!==b.history[i]?.[j]))
  return {pose,event:first(events(a),events(b)),hp:first(a.hp,b.hp)}
}
export const record=r=>({branch:r.key,rules:r.tape.seek(0).trial??null,notes:r.notes,events:r.tape.events,
  hp:r.hp.at(-1),last:r.last})
