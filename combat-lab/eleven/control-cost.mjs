import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {load,meta,out,setup,runner,hash,sha} from './where.mjs'
import {install} from './overlap.js'
const {variants,labels}=await load('combat-lab/trial/rules.js')
const identity=hash([meta.build,runner['overlap.js'],install(variants,labels)])
const {step,report}=await load('sim.js')
const source=readFileSync(join(process.argv[3],'cost.json')),old=JSON.parse(source)
assert.equal(old.build,meta.build)
const save=out('costControl'),rows=[]
// Repeat the exact K workloads together with the narrow recovery control.
for(const {label,input,size,repeats,warmup,reports:prior} of old.rows){
  const times={K:[],overlap11:[]},reports={},stats={},ticks={}
  for(let i=-warmup;i<repeats;i++){
    const keys=Object.keys(times)
    for(const v of i%2?keys.reverse():keys){
      const b=setup(input,v)
      assert.equal(b.units.length,size)
      while(!b.result&&b.tick<input.ticks){
        const t=performance.now()
        step(b)
        const ms=performance.now()-t
        if(i>=0)times[v].push(ms)
      }
      if(input.native)assert(b.result)
      else assert.equal(b.tick,input.ticks)
      const digest=hash(report(b))
      if(v==='K')assert.equal(digest,prior.K)
      reports[v]??=digest
      assert.equal(digest,reports[v])
      ticks[v]=b.tick
    }
  }
  for(const [v,a] of Object.entries(times)){
    const s=[...a].sort((a,b)=>a-b),q=x=>+s[Math.floor(s.length*x)].toFixed(3)
    stats[v]={steps:a.length,mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(3),
      p50:q(.50),p95:q(.95),p99:q(.99),max:+s.at(-1).toFixed(3),over50:s.filter(n=>n>50).length}
  }
  rows.push({label,size,repeats,warmup,ticks,reports,stats,times})
  console.log(label,JSON.stringify(stats.overlap11))
}
save('measured.json',{identity,source:sha(source),rows})
