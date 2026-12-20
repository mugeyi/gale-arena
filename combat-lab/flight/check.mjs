import {cpus,release} from 'node:os'
import assert from 'node:assert/strict'
import {meta,out,read,hash} from '../trial/identity.mjs'
import {step,report,wrap} from '../../sim.js'
import {step as original} from '../../original-sim.js'
import {archive} from '../../replay.js'
import {trials,mirror} from '../trial/cases.js'
import {run,setup,record} from '../trial/run.js'
import {cursor} from '../timeline.js'
import {titles} from './options.js'
const save=out('checks'),prior=JSON.parse(read('fifth.json'))
const counts={prior:0,inputs:0,runs:0,steps:0,repeat:0,mirror:0,parity:0,seeks:0,views:0,air:0,land:0,gates:0}
const cases={}
function validate(r,label){
  const shots=new Map(),done=new Set(),hits=r.tape.events
  for(const n of r.notes.filter(n=>n.field)){
    const key=n.id+'/'+n.start
    if(n.code==='prepare'){
      const u=r.report.units[n.id]
      const delay=n.mode==='shoot'?(u.k===2?58:56):n.mode==='sabre'?(u.k===3?38:39):n.mode==='great'?40:n.mode==='pike'?48:45
      assert.equal(n.ready-n.start,delay,label)
      continue
    }
    if(n.code==='aim'){assert.equal(n.tick,n.end-(r.key==='lateAim'?1:2));continue}
    if(n.code==='align'){assert.equal(n.tick,n.end-3);continue}
    if(n.code==='release'){
      assert(n.end===n.tick&&!shots.has(key),label)
      shots.set(key,n)
      assert(hits.some(e=>e[1]==='fire'&&e[2]===n.id&&e[0]===n.tick&&e[3]===n.target),label)
      counts.air++
      continue
    }
    assert(!done.has(key),label+' duplicate '+key)
    done.add(key)
    if(n.hit)assert(n.hit.t<=n.tick&&n.hit.t>=n.tick-1,label)
    if(['arrive','friend','intercept','wide'].includes(n.code)){
      const s=shots.get(key)
      assert(s&&n.tick>s.tick&&n.tick<=s.arrow.end,label)
      if(n.code==='wide')assert.equal(n.tick,s.arrow.end)
      shots.delete(key)
    }
    const events=hits.filter(e=>e[0]===n.tick&&e[2]===n.id&&(e[4]||e[7]))
    if(['land','arrive','intercept','wall'].includes(n.code)){
      assert.equal(events.length,1,label)
      const e=events[0]
      assert.equal(e[3],n.hit.who,label)
      assert.equal(e[1].endsWith('-mount'),['mount','neck'].includes(n.hit.part),label)
      assert.equal(e[1].endsWith('-block'),n.hit.part==='shield',label)
      assert.equal(!!e[7],!e[4],label)
      assert.notEqual(r.report.units[e[2]].team,r.report.units[e[3]].team,label)
      if(n.mode==='charge')assert(n.speed>=4.8&&n.closing>=3.5&&n.level>=9&&n.angle<=.36&&n.yaw<=.13,label)
      if(n.mode==='hedge')assert(n.held>=r.tape.seek(0).trial.field.delay)
      counts.land++
    }else{
      assert.equal(events.length,0,label+' unintended damage '+n.code)
      counts.gates++
    }
  }
  assert.equal(shots.size,r.report.arrows.filter(a=>a.flight).length,label+' active shots')
}
function swap(r,m,label){
  const ref=r.report.units
  const map=m.report.units.map(u=>ref.find(x=>x.team!==u.team&&x.idx===u.idx).id)
  const rewrite=(a,ids)=>a.map(e=>JSON.stringify(e.map((x,i)=>ids&&x!=null&&(i===2||i===3)?ids[x]:x))).sort()
  assert.deepEqual(rewrite(r.tape.events),rewrite(m.tape.events,map),label+' events')
  const calls=(z,ids)=>z.notes.map(n=>{
    const id=i=>ids&&i!=null?ids[i]:i
    return [n.tick,id(n.id),id(n.target),n.code,n.mode,n.key,n.clip,id(n.hit?.who),n.hit?.part,n.hit?.t,n.factor].join('/')
  }).sort()
  assert.deepEqual(calls(r),calls(m,map),label+' decisions')
  for(let t=0;t<=r.last;t++)for(let j=0;j<map.length;j++){
    const a=r.history[t],b=m.history[t]
    for(let i=1;i<=4;i++)if(a[4*map[j]+i]!==(i===2||i===3?-1:1)*b[4*j+i])throw Error(label+' swap '+t+'/'+j+'/'+i)
  }
  for(const horse of m.report.mounts){
    const other=r.report.mounts[ref[map[horse.owner]].mount]
    for(const k of ['hp','dead','loose'])assert.equal(horse[k],other[k],label)
  }
  counts.mirror++
}
for(const {key,input,group,title} of Object.values(trials)){
  const branches={}
  const list=prior[key]&&key!=='mixed'?['A','F','G']:['A','F',...Object.keys(titles)]
  for(const variant of list){
    const label=key+' '+variant
    const r=run(input,variant),digest=hash(r.report)
    counts.steps+=r.last
    counts.runs++
    if(variant==='F'&&prior[key]){
      assert.deepEqual(input,prior[key].input,key)
      assert.equal(digest,prior[key].hash,key)
      assert.equal(hash(r.notes),prior[key].notes,key)
      counts.prior++
    }
    if(!['A','F'].includes(variant))validate(r,label)
    const m=run(mirror(input),variant)
    swap(r,m,label)
    const b=setup(input,variant),notes=[],a=variant==='A'?setup(input,'A'):null
    const reader=variant==='G'?cursor(r):null
    const seeks=new Set([1,19,20,21,r.last])
    if(reader)for(const n of r.notes)seeks.add(n.tick)
    for(let t=0;t<=r.last;t++){
      if(t){
        step(b)
        if(a){original(a);assert.deepEqual(a,b,label+' parity '+t);counts.parity++}
      }
      if(b.notes)notes.push(...b.notes)
      if(seeks.has(t)){assert.deepEqual(r.tape.seek(t),b,label+' seek '+t);counts.seeks++}
      if(reader){assert.deepEqual(reader(t),b,label+' view '+t);counts.views++}
    }
    assert.deepEqual(notes,r.notes,label)
    assert.deepEqual(report(b),r.report,label)
    if(b.trial)assert.throws(()=>archive(b),/private trial/)
    counts.repeat++
    branches[variant]={...record(r),hash:digest}
  }
  cases[key]={title,input,group,branches}
  counts.inputs++
}
assert.equal(counts.prior,149)
const example=(k,v='G')=>cases[k].branches[v]
const codes=(k,v)=>example(k,v).notes.filter(n=>n.field).map(n=>n.code)
const tests=[]
const check=(k,code,v='G')=>{assert(codes(k,v).includes(code),[k,v,code]);tests.push([k,v,code])}
for(const [k,c,v] of [['screen','friend'],['offlane','arrive'],['cover','intercept'],['openAir','arrive'],['arcHigh','arrive'],
  ['abort','cancel'],['shift','wide'],['shift','arrive','freeAim'],['hurt','flinch','flinch'],['hurt','release'],
  ['rideRear','rear'],['rideRear','release','freeSeat'],['checked','wall'],['checked','denied'],['earlyWall','land'],
  ['earlyWall','denied','noSet'],['charge','land'],['rear','land'],['loose','land'],['chase','drive'],
  ['beyond','screen'],['horseAlly','ally'],['pell','land'],['sabre','shaft'],['riderBlade','self'],['great','land'],
  ['depthRide','ally'],['depthSet','land'],['depthSlot2','ally']])check(k,c,v)
const events=k=>example(k).events.map(e=>e[1])
assert.deepEqual(events('posthumous'),['fire','strike','death','arrow'])
assert.equal(events('tradeAir').filter(s=>s==='death').length,2)
for(const [k,code] of [['unseat','on-foot'],['looseHorse','mount-loose'],['rideThrough','unseated'],['rideThrough','on-foot'],
  ['tall','arrow'],['horseGate','arrow-mount'],['opposed','charge-mount'],['riderBlade','cut-block'],['sabre','cut']])
  assert(events(k).includes(code),k+'/'+code)
function bench(){
  const input=structuredClone(trials.battle.input)
  const line=sign=>Array.from({length:49},(_,i)=>{
    const k=Math.floor(i/10)
    return [k,sign*[3.6,3.3,8,17,13][k],(i%10-4.5)*(k>=3?2.4:1.36)+(k===0?-7:k===1?7:0)]
  })
  input.red=line(-1);input.blue=line(1);input.ticks=120
  const times={A:[],F:[],G:[]},digests={}
  for(let i=-2;i<5;i++)for(const v of i%2?['G','F','A']:['A','F','G']){
    const b=setup(input,v)
    assert.equal(b.units.length,100)
    for(let t=0;t<120;t++){
      const start=performance.now()
      step(b)
      const dt=performance.now()-start
      if(i>=0)times[v].push(dt)
    }
    const digest=hash(report(b))
    digests[v]??=digest
    assert.equal(digests[v],digest)
  }
  const stats={}
  for(const [v,a] of Object.entries(times)){
    const t=[...a].sort((a,b)=>a-b),q=f=>t[Math.floor(f*t.length)]
    stats[v]={mean:a.reduce((s,x)=>s+x,0)/a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:t.at(-1),over50:a.filter(x=>x>50).length}
  }
  return {input,times,digests,stats}
}
const cost=bench()
save('cases.json',{build:meta.build,node:process.version,cpu:cpus()[0].model,os:release(),counts,tests,cases,cost})
console.log(counts,cost.stats)
