import assert from 'node:assert/strict'
import {cpus,release} from 'node:os'
import {load,meta,out,setup,trials,runner,hash} from './where.mjs'
const {step,report}=await load('sim.js')
const {plans,roster}=await load('orders.js')
const save=out('timing')
const press=structuredClone(trials.battle.input)
const line=sign=>Array.from({length:49},(_,i)=>{
  const k=Math.floor(i/10)
  return [k,sign*[3.6,3.3,8,17,13][k],(i%10-4.5)*(k>=3?2.4:1.36)+(k===0?-7:k===1?7:0)]
})
press.red=line(-1);press.blue=line(1);press.ticks=120
const rows=[]
for(const [label,input] of [['close',press],['opening',{native:true,rules:plans.slice(0,2),seed:17,counts:roster,ticks:480}]]){
  const times={A:[],G:[],H:[]},reports={}
  for(let i=-2;i<5;i++){
    const order=['A','G','H']
    order.push(...order.splice(0,(i+3)%3))
    for(const v of order){
      const b=setup(input,v)
      assert.equal(b.units.length,100)
      while(b.tick<input.ticks&&!b.result){
        const t=performance.now()
        step(b)
        const ms=performance.now()-t
        if(i>=0)times[v].push(ms)
      }
      assert.equal(b.tick,input.ticks)
      const h=hash(report(b))
      reports[v]??=h
      assert.equal(h,reports[v])
    }
  }
  const stats={}
  for(const [v,a] of Object.entries(times)){
    const s=[...a].sort((a,b)=>a-b),q=x=>+s[Math.floor(s.length*x)].toFixed(3)
    stats[v]={steps:a.length,mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(3),
      p50:q(.50),p95:q(.95),p99:q(.99),max:+s.at(-1).toFixed(3),over50:s.filter(n=>n>50).length}
  }
  rows.push({label,input,reports,stats,times})
  console.log(label,JSON.stringify(stats))
}
save('cost.json',{build:meta.build,runner,os:release(),node:process.version,cpu:cpus()[0].model,rows})
