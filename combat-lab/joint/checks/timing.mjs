import assert from 'node:assert/strict'
import {cpus,release,totalmem} from 'node:os'
import {load,meta,out,setup,trials,runner,hash} from './where.mjs'
const {step,report}=await load('sim.js')
const {plans,roster}=await load('orders.js')
const {attach}=await load('mounts.js')
const save=out('timing')
const rows=[]
function line(sign,size){
  const n=size/2-1,cols=Math.ceil(n/5)
  return Array.from({length:n},(_,i)=>{
    const k=Math.floor(i/cols)
    return [k,sign*[3.6,3.3,8,17,13][k],(i%cols-(cols-1)/2)*(k>=3?2.4:1.36)+(k===0?-7:k===1?7:0)]
  })
}
function near(size,ticks){
  return {...trials.battle.input,red:line(-1,size),blue:line(1,size),ticks}
}
// Create synthetic stress fixtures after legal setup. Leave production and
// lab init, order quotas, movement, separation and collision code unchanged.
function expand(b,size){
  const units=[],count=size/2-1,cols=26
  for(const team of [0,1]){
    const base=b.units.filter(u=>u.team===team)
    const copies=[0,0,0,0,0,0]
    for(let i=0;i<=count;i++){
      const k=i===count?5:Math.floor(i*5/count)
      const u=structuredClone(base.find(u=>u.k===k))
      u.id=units.length;u.idx=i;u.j=copies[k]++
      if(k!==5){
        u.x=-u.sign*(1.25+Math.floor(i/cols)*1.85)
        u.z=(i%cols-(cols-1)/2)*1.78
      }
      units.push(u)
    }
  }
  b.units=units
  attach(b)
}
assert.throws(()=>setup({native:true,seed:17,rules:plans.slice(0,2),counts:[10,10,10,10,10]},'I'),/兵力超限/)
const matches=[
  ['near20',20,near(20,320),5],
  ['near100',100,near(100,360),5],
  ['full100',100,{native:true,rules:plans.slice(0,2),seed:17,counts:roster,ticks:2400},4],
  ['full100b',100,{native:true,rules:[plans[9],plans[11]],seed:647,counts:roster,ticks:2400},3],
  ['stress500',500,near(100,64),3],
  ['stress1000',1000,near(100,40),3]]
for(const [label,size,input,repeats] of matches){
  const times={A:[],I:[],J:[]},reports={},ticks={},events={},memory={}
  const warmup=label.startsWith('near')?2:1
  for(let i=-warmup;i<repeats;i++){
    const order=['A','I','J']
    order.push(...order.splice(0,(i+3)%3))
    for(const v of order){
      const b=setup(input,v)
      if(size>100)expand(b,size)
      assert.equal(b.units.length,size)
      const before=process.memoryUsage().heapUsed
      while(!b.result&&b.tick<input.ticks){
        const t=performance.now()
        step(b)
        const ms=performance.now()-t
        if(i>=0)times[v].push(ms)
      }
      memory[v]??=[]
      memory[v].push(process.memoryUsage().heapUsed-before)
      if(input.native)assert(b.result)
      else assert.equal(b.tick,input.ticks)
      const digest=hash(report(b))
      reports[v]??=digest
      assert.equal(digest,reports[v])
      ticks[v]=b.tick;events[v]=b.events.length
    }
  }
  const stats={}
  for(const [v,a] of Object.entries(times)){
    const s=[...a].sort((a,b)=>a-b),q=x=>+s[Math.floor(s.length*x)].toFixed(3)
    stats[v]={steps:a.length,mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(3),
      p50:q(.50),p95:q(.95),p99:q(.99),max:+s.at(-1).toFixed(3),over50:s.filter(n=>n>50).length}
  }
  rows.push({label,input,size,repeats,warmup,ticks,events,memory,reports,stats,times})
  console.log(label,JSON.stringify(stats.J))
}
save('cost.json',{build:meta.build,runner,os:release(),node:process.version,cpu:cpus()[0].model,totalmem:totalmem(),rows})
