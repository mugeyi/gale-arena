import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {step,report} from '../../sim.js'
import {setup} from '../trial/run.js'
import {hash} from '../trial/identity.mjs'
import {mirror} from '../trial/cases.js'
import {metrics} from './stats.js'

function reflect(input){
  if(!input.native)return mirror(input)
  return {...input,rules:[...input.rules].reverse(),counts:input.other??input.counts,other:input.counts}
}
const digest=()=>createHash('sha256')
function simulate(input,variant,rotated,label,details){
  const b=setup(input,variant),initial=structuredClone(b),trace=digest(),steps=[]
  const slot=id=>{
    const u=b.units[id]
    return u==null?id:(u.team^rotated)*1000+u.idx
  }
  const order=b.units.slice().sort((a,z)=>slot(a.id)-slot(z.id))
  const f=new Float64Array(order.length*11),bytes=Buffer.from(f.buffer)
  const notes=[],sign=rotated?-1:1
  const at=()=>{let i=0
    for(const u of order){
      f[i++]=u.hp;f[i++]=u.x*sign||0;f[i++]=u.z*sign||0;f[i++]=u.a||0
      f[i++]=u.ready;f[i++]=u.wind;f[i++]=u.mounted?1:0;f[i++]=u.kit??0
      const horse=b.mounts[u.mount]
      f[i++]=horse?.hp??0;f[i++]=horse?.dead??0;f[i++]=horse?.loose??0
    }
    trace.update(bytes)
    if(details)steps.push(digest().update(bytes).digest('hex'))
  }
  at()
  while(!b.result&&b.tick<input.ticks){
    const i=b.events.length
    step(b)
    at()
    if(!b.notes)continue
    for(const n of b.notes){
      notes.push(n)
      if(!n.balance)continue
      const u=b.units[n.id]
      if(n.code==='break'){
        assert(n.tick<n.end&&n.tick>=n.start&&n.ready<=n.was&&!u.wind&&u.hp>0,label)
        assert(!b.events.slice(i).some(e=>e[1]==='fire'&&e[2]===n.id))
        assert(b.events.slice(i).some(e=>e[2]===n.by&&e[3]===n.id&&e[4]===n.amount))
        if(variant!=='brittle'){
          assert(!n.kind.endsWith('-block')&&n.amount>=(n.mode==='shoot'?12:24))
          assert(n.mode==='shoot'||n.tick<n.end-3)
        }
      }
      if(n.code==='loft')assert(n.flight>n.base&&n.flight<=n.base+7&&u.k===2)
      if(n.code==='assign'||n.code==='lane'){
        assert(b.units[n.target].team!==u.team&&n.from!==n.target)
        assert(b.notes.some(x=>x.code==='prepare'&&x.mode==='shoot'&&x.target===n.target&&x.id===u.id))
      }
      if(n.code==='reset')assert.equal(n.ready,n.was-8)
    }
  }
  const end=report(b)
  const stats=metrics(initial,end,b.events,notes)
  assert.equal(stats.people,b.units.reduce((a,u)=>a+initial.units[u.id].hp-u.hp,0),label)
  assert.equal(stats.horse,b.mounts.reduce((a,u)=>a+initial.mounts[u.id].hp-u.hp,0),label)
  if(b.trial?.field?.arc)assert.equal(stats.fire,stats.land+stats.stopped+(stats.fails.wide||0)+stats.inAir,label)
  else assert(stats.fire>=stats.land+stats.inAir,label)
  for(const e of b.events)if(e[4]||e[7]){
    assert(b.units[e[2]].team!==b.units[e[3]].team&&!!e[4]!==!!e[7],label)
  }
  const sort=rows=>rows.map(x=>JSON.stringify(x)).sort()
  const events=sort(b.events.map(([t,k,id,to,...rest])=>k==='end'?[t,k,id<0?id:id^rotated,to]:
    [t,k,slot(id),typeof to==='number'?slot(to):to,...rest]))
  const calls=sort(notes.map(n=>[n.tick,slot(n.id),slot(n.target),n.mode,n.code,n.key,n.clip,n.hit?.t,
    slot(n.hit?.who),n.hit?.part,n.factor,n.flight,n.ready,slot(n.from),slot(n.by)]))
  const signatures={steps:trace.digest('hex'),events:hash(events),calls:hash(calls)}
  return {stats,signatures,hash:hash(end),notes:hash(notes),...(details?{events,calls,steps}:{})}
}
export function check(input,variant,label,detail=false){
  const r=simulate(input,variant,0,label,detail)
  const repeat=simulate(input,variant,0,label,detail)
  assert.deepEqual(repeat,r,label+' repeat')
  const swapped=simulate(reflect(input),variant,1,label,detail)
  if(detail)for(const k of ['steps','events','calls']){
    const i=r[k].findIndex((x,j)=>x!==swapped[k][j])
    if(i>=0)console.log(label,k,i,r[k][i],swapped[k][i])
  }
  assert.deepEqual(swapped.signatures,r.signatures,label+' swap')
  return r
}
