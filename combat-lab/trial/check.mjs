import {cpus,release} from 'node:os'
import assert from 'node:assert/strict'
import {report,step,wrap} from '../../sim.js'
import {step as original} from '../../original-sim.js'
import {archive} from '../../replay.js'
import {cursor} from '../timeline.js'
import {captureTests} from './examples.mjs'
import {trials,mirror} from './cases.js'
import {variants} from './rules.js'
import {run,setup,record,difference} from './run.js'
import {hash,meta,read,out} from './identity.mjs'

const save=out('checks'),base=JSON.parse(read('reference.json'))
const counts={inputs:0,previous:0,paritySteps:0,runs:0,steps:0,seeks:0,views:0,mirror:0,repeats:0,actions:0,
  pending:0,axis:0,guards:0,damaging:0}
const idmap=(roster,ref)=>roster.map(u=>ref.find(v=>u.team!==v.team&&u.idx===v.idx).id)
const eventList=(r,map)=>r.tape.events.map(e=>JSON.stringify(e.map((x,j)=>
  (j===2||j===3)&&map?map[x]:x))).sort()
const decisions=(r,map)=>r.notes.map(x=>[x.tick,map?map[x.id]:x.id,map?map[x.target]:x.target,x.code,
  x.hit?.who==null?null:map?map[x.hit.who]:x.hit.who,x.mode,x.clip,x.hit?.t,x.factor].join('/')).sort()
function rotated(r,m,label){
  const map=idmap(m.tape.seek(0).units,r.tape.seek(0).units)
  assert.deepEqual(eventList(r),eventList(m,map),label+' events')
  assert.deepEqual(decisions(r),decisions(m,map),label+' contacts')
  for(let t=0;t<=r.last;t++)for(let j=0;j<map.length;j++){
    const a=r.history[t],b=m.history[t],i=map[j]
    for(let k=1;k<=4;k++){
      const sign=k===2||k===3?-1:1
      if(a[4*i+k]!==sign*b[4*j+k])
        throw Error([label,'swap',t,j,k,a[4*i+k],sign*b[4*j+k]].join('/'))
    }
  }
  counts.mirror++
}
function validate(r,label){
  const roster=r.tape.seek(0).units
  const open=new Set()
  for(const n of r.notes){
    const {start,end,tick,id,code}=n
    const action=id+'-'+start
    if(code==='start'){
      assert(!open.has(action))
      open.add(action)
      assert.equal(n.ready-start,roster[id].k===0?43:48)
      counts.actions++
      continue
    }
    assert(open.has(action),label+' duplicate result '+action)
    if(code==='lock'){
      assert.equal(tick,end-(variants[r.key].lead??3))
      continue
    }
    open.delete(action)
    const hits=r.tape.events.filter(e=>e[0]===tick&&e[2]===id&&/^(strike|brace)/.test(e[1]))
    if(['body','shield'].includes(code)){
      assert.equal(hits.length,1)
      assert.equal(hits[0][3],n.target)
      assert.equal(hits[0][1].endsWith('-block'),code==='shield')
      assert(tick>=end-2&&tick<=end)
      assert(n.hit.t>=tick-1&&n.hit.t<=tick)
      if(n.hit.edge?.type==='flat')assert(n.factor<=.5)
      if(n.clip>6&&n.mode!=='instant'){
        assert.equal(n.hit.part,'point')
        assert(n.hit.alignment>=.25&&!n.hit.initial)
      }
      counts.damaging++
    }else assert.equal(hits.length,0,label+' stopped but dealt damage')
    if(code==='shield')counts.guards++
  }
  counts.pending+=open.size
  if(r.key!=='A'){
    const tail=r.tape.seek(r.last)
    assert.throws(()=>archive(tail),/private trial/)
    const actual=r.tape.events.filter(e=>/^(strike|brace)/.test(e[1])&&roster[e[2]].k<=1&&roster[e[3]].k<=2)
    assert.equal(actual.length,r.notes.filter(x=>['shield','body'].includes(x.code)).length)
    assert.equal(open.size,tail.units.filter(u=>u.stroke&&!u.stroke.done).length,label+' active')
  }
}
function check(input,key,caseKey,a){
  const label=caseKey+' '+key
  const r=run(input,key)
  counts.runs++
  counts.steps+=r.last
  validate(r,label)
  const m=run(mirror(input),key)
  rotated(r,m,label)
  const b=setup(input,key),originalBattle=key==='A'?setup(input,'A'):null,notes=[]
  const full=['A','V'].includes(key),reader=full?cursor(r):null
  const probes=new Set([0,1,19,20,21,r.last-1,r.last])
  if(full)for(const row of r.notes)probes.add(row.tick)
  for(let t=0;t<=r.last;t++){
    if(t)step(b)
    if(b.notes)notes.push(...b.notes)
    if(originalBattle){
      if(t){original(originalBattle);counts.paritySteps++}
      assert.deepEqual(b,originalBattle,label+' baseline '+t)
    }
    if(reader){
      assert.deepEqual(reader(t),b,label+' cursor '+t)
      counts.views++
    }
    if(probes.has(t)){
      assert.deepEqual(r.tape.seek(t),b,label+' seek '+t)
      counts.seeks++
    }
    if(b.trial?.lock)for(const u of b.units){
      const s=u.stroke
      if(s?.axis!=null&&s.end>=t&&!s.cancelled&&u.hp){
        assert(Math.abs(wrap(u.a-s.axis))<=1e-7,label+' axis '+t)
        counts.axis++
      }
    }
  }
  assert.deepEqual(notes,r.notes,label+' notes')
  assert.deepEqual(report(b),r.report,label+' repeat')
  counts.repeats++
  const digest=hash(r.report)
  if(key==='A'&&base[caseKey]){
    assert.deepEqual(input,base[caseKey].input)
    assert.equal(digest,base[caseKey].hash,label)
    counts.previous++
  }
  return {r,summary:{...record(r),hash:digest,delta:difference(a??r,r)}}
}
function bench(){
  const input=structuredClone(trials.lines.input)
  const grid=sign=>Array.from({length:49},(_,i)=>[i<14?0:1,
    sign*(.76+1.06*Math.floor(i/14)),(i%14-6.5)*1.06])
  input.red=grid(-1)
  input.blue=grid(1)
  input.ticks=100
  const times={A:[],V:[]},checksum={}
  for(let j=-2;j<7;j++)for(const key of (j%2?['V','A']:['A','V'])){
    const b=setup(input,key)
    assert.equal(b.units.length,100)
    for(let t=0;t<input.ticks;t++){
      const t0=performance.now()
      step(b)
      const elapsed=performance.now()-t0
      if(j>=0)times[key].push(elapsed)
    }
    const h=hash(report(b))
    checksum[key]??=h
    assert.equal(h,checksum[key])
  }
  const stats={}
  for(const [k,x] of Object.entries(times)){
    const order=x.slice().sort((a,b)=>a-b)
    stats[k]={p50:order[350],p95:order[665],p99:order[693],max:order.at(-1),over50:x.filter(y=>y>50).length,
      mean:x.reduce((a,b)=>a+b,0)/x.length}
  }
  return {input,stats,times,checksum,unit:'ms/step',warmup:2,cycles:7}
}
const cases={}
for(const {input,key,group,title} of Object.values(trials)){
  counts.inputs++
  const branches={},runs={}
  for(const k of Object.keys(variants)){
    const {r,summary}=check(input,k,key,runs.A)
    runs[k]=r
    branches[k]=summary
  }
  const pairs={}
  for(const [k,r] of Object.entries(runs))pairs[k]=difference(r,runs.V)
  cases[key]={title,input,group,branches,pairs}
}
assert.equal(counts.previous,Object.keys(base).length)
const examples=captureTests(cases)
const cost=bench()
save('cases.json',{meta,counts,cpu:cpus()[0].model,os:release(),cost,examples,cases})
console.log(counts,examples.length,cost.stats)
