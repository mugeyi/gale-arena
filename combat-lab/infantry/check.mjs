import '../hook.mjs'
import assert from 'node:assert/strict'
import {cpus,release} from 'node:os'
import {suite,encounter,mirror,commandCases,commandRun} from './fixtures.js'
import {judge,compare,modes,hits} from './judge.js'
import {possible} from './profiles.js'
import {bladeContact} from './edge.js'
import {create} from '../cases.js'
import {cursor} from '../timeline.js'
import {step,report,stats,shield,wrap} from '../../sim.js'
import {bake} from './bake.mjs'
import {check,meta,hash,outputDirectory,save} from './identity.mjs'
import {len,sub,quant} from './geometry.js'

function proposal(w,table){
  const result=compare(w,table)
  for(const mode of Object.keys(modes)){
    const v=result[mode]
    v.edge=bladeContact(w,table,v.C,modes[mode])
  }
  return result
}
const simple=x=>[x.code,x.t,x.part,x.outer,x.index]
function reduce(result){
  return Object.values(Object.fromEntries(Object.keys(modes).map(m=>[m,[simple(result[m].B),simple(result[m].C),result[m].edge]])))
}
function timing(windows,table){
  // Only a predicate microbenchmark. Excludes simulation, motion capture,
  // UI, file operations and the separate edge-direction diagnostic.
  const timings={},methods={
    A:w=>{
      const f=w.frames[3],a=f[w.id],v=f[w.target]
      return Math.hypot(a.x-v.x,a.z-v.z)<=stats[a.k][2]+.17&&
        Math.abs(wrap(Math.atan2((v.z-a.z)*a.sign||0,(v.x-a.x)*a.sign||0)-a.a))<=.77?
        shield(v,a.x,a.z)?'shield':'body':'miss'
    },
    B:w=>judge(w,{table,method:'B',...modes.window}).code,
    C:w=>judge(w,{table,method:'C',...modes.window}).code,
  }
  for(const w of windows)assert.equal(methods.A(w),w.A.code)
  const order=['A','B','C']
  let sink=0
  for(let i=0;i<9;i++){
    for(const k of order){
      const fn=methods[k],times=timings[k]??=[]
      for(const w of windows){
        const start=performance.now()
        sink+=fn(w).length
        if(i>=2)times.push((performance.now()-start)*1000)
      }
    }
    order.push(order.shift())
  }
  const summary={}
  for(const [k,t] of Object.entries(timings)){
    t.sort((a,b)=>a-b)
    const at=f=>quant(t[Math.ceil(f*t.length)-1],1000)
    summary[k]={n:t.length,p50:at(.5),p95:at(.95),p99:at(.99),peak:at(1)}
  }
  return {unit:'us/attempt',warmup:2,passes:7,sink,summary}
}
function checkCases(table,fine){
  const rows=[],cases={},active=[]
  let steps=0,states=0,mirrors=0,reverse=0
  for(const {key,group,input} of Object.values(suite)){
    const {run,windows}=encounter(input)
    const other=encounter(mirror(input))
    const b=create(input),reader=cursor(run)
    const start=hash(report(run.tape.seek(run.last)))
    for(let t=0;t<=run.last;t++){
      if(t){step(b);steps++}
      assert.deepEqual(reader(t),b,key+' view '+t)
      assert.deepEqual(run.tape.seek(t),b,key+' seek '+t)
      states+=2
    }
    assert.equal(hash(report(b)),start)
    assert.equal(windows.length,other.windows.length,key+' mirror count')
    assert(windows.length,key)
    const unique=new Set()
    for(const [i,w] of windows.entries()){
      const {id,w:tick,target,clip}=w,u=w.frames[3][id],v=w.frames[3][target]
      const tag=key+' / '+id+' / '+tick
      assert(!unique.has(tag));unique.add(tag)
      const mirrorW=other.windows.find(x=>x.w===tick&&x.frames[3][x.id].team!==u.team&&x.frames[3][x.id].idx===u.idx)
      assert(mirrorW,tag)
      assert.equal(mirrorW.frames[3][mirrorW.target].idx,v.idx)
      assert.equal(w.A.kind,mirrorW.A.kind)
      assert.equal(w.A.damage,mirrorW.A.damage)
      const before=hash(w),results=proposal(w,table),swapped=proposal(mirrorW,table)
      assert.deepEqual(reduce(results),reduce(swapped),'mirrored '+tag)
      mirrors++
      assert.deepEqual(proposal(w,table),results,tag)
      const candidates=possible(w),extra={}
      for(const method of ['B','C']){
        const h=results.window[method],opts={...modes.window,method,table}
        const everyone=w.frames[3].filter(p=>p.k<=2&&p.id!==id).map(p=>p.id).reverse()
        assert.deepEqual(judge(w,{...opts,candidates:everyone}),h,tag+' all candidates reversed')
        reverse++
        if(hits(h))assert.equal(h.who,target)
        if(h.code==='ally')assert.equal(w.frames[3][h.who].team,u.team)
        const denser=method==='B'?{n:8}:{table:fine}
        extra[method]={dense:judge(w,{...opts,...denser}),guardSwap:judge(w,{...opts,guard:method==='B'?'C':'B'})}
      }
      if(!w.invalid)active.push(w)
      assert.equal(hash(w),before)
      rows.push({key,group,i,id,w:tick,target,clip,distance:w.distance,invalid:w.invalid,
        team:u.team,role:u.k,opponent:v.k,braced:u.braced,candidates:candidates.length,
        motion:w.frames.map(frame=>[frame[id],frame[target]].map(p=>[p.x,p.z,p.a])),
        results,extra})
    }
    assert.equal(hash(report(run.tape.seek(run.last))),start)
    cases[key]={input,steps:run.last,hash:start,events:run.tape.events,attempts:windows.length}
  }
  const get=(key,i=0)=>rows.filter(r=>r.key===key)[i].results
  for(const m of ['B','C']){
    for(const [key,code] of Object.entries({shaft:'ally',through:'screen',retreat:'miss',closePike:'shaft',side:'body',back:'body',cancel:'cancel'}))
      assert.equal(get(key).window[m].code,code,key)
    assert.notEqual(get('clear').window[m].code,'ally')
    assert.equal(get('lost',1).window[m].code,'dead')
    assert.equal(get('both',5).early[m].code,'ally')
    assert.notEqual(get('room',5).early[m].code,'ally')
    assert.equal(get('middle').window[m].code,'body')
    for(const r of rows.filter(r=>r.key==='fatal'))assert(hits(r.results.window[m]))
  }
  assert.equal(get('shaft').A.damage,get('clear').A.damage)
  assert.equal(cases.fatal.events.filter(e=>e[0]===6&&e[1]==='death').length,2)
  assert.deepEqual(rows.filter(r=>r.key==='variants').map(r=>r.clip),[1,2,3,4,5,6])
  assert.deepEqual(rows.filter(r=>r.key==='repeat').map(r=>r.clip),[7,8,9])
  const captains={}
  for(const key of Object.keys(commandCases)){
    const {run,windows}=commandRun(key)
    assert.equal(windows.length,3)
    const b=create(run.input)
    for(let t=1;t<=run.last;t++){
      step(b)
      assert.deepEqual(b,run.tape.seek(t))
    }
    captains[key]={input:run.input,hash:hash(report(b)),events:b.events}
  }
  assert(captains.dismounted.events.some(e=>e[1]==='on-foot'))
  const control={cases:Object.keys(cases).length,steps,states,attempts:rows.length,active:active.length,mirrors,reverse}
  console.log(control)
  const cost=timing(active,table)
  return {control,cases,rows,captains,cost}
}
const jumps=table=>Object.entries(table.clips).map(([key,{samples}])=>{
  const index=key==='6'?0:2
  let delta=0,t
  for(let i=1;i<samples.length;i++){
    const d=len(sub(samples[i].path[index],samples[i-1].path[index]))
    if(d>delta){delta=d;t=i/table.n-3}
  }
  return {key,delta,t,speed:delta*20*table.n}
})
if(import.meta.main){
  const {tests}=await import('./tests.mjs')
  const dir=outputDirectory('check')
  const controlled=tests(),table=bake(64),fine=bake(128)
  for(const k of Object.keys(table.clips)){
    const values=fine.clips[k].samples.filter((_,i)=>!(i%2))
    assert.deepEqual(values,table.clips[k].samples,'same pose at coincident samples '+k)
  }
  console.log('tracks',hash(table),'controls',controlled.checks.length)
  const cases=checkCases(table,fine)
  check()
  console.log(cases.cost.summary)
  save(dir,'tracks.json',table)
  save(dir,'results.json',{meta,cpu:cpus()[0].model,os:release(),table:hash(table),density:hash(fine),
    controlled,velocity:{normal:jumps(table),dense:jumps(fine)},...cases})
}
