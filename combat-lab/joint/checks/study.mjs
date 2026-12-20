import {cpus,release} from 'node:os'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {meta,load,hash,out,sha,runner,trials} from './where.mjs'
const {check}=await load('combat-lab/balance/audit.mjs')
const {plans,roster}=await load('orders.js')
const {grid,crossing,stopping}=await load('combat-lab/balance/layouts.js')
const {pair}=await load('combat-lab/joint/fixtures.js')
const old=JSON.parse(readFileSync('.experiments/closing-summary-1797682618169/summary.json'))
const mode=process.argv[3],jobs=[]
function add(id,input,variants=['I','J'],extra={}){
  assert(input&&!jobs.some(x=>x.id===id),id)
  jobs.push({id,input,variants,...extra})
}
const native=(seed,counts,rules,other)=>({native:true,ticks:2400,seed,counts,rules,other})
if(/^(mass|small)[0-5]$/.test(mode)){
  const file=old.files[mode],bytes=readFileSync('.experiments/'+file.path)
  assert.equal(sha(bytes),file.sha)
  const data=JSON.parse(bytes)
  assert.equal(data.build,meta.previous)
  for(const [i,row] of data.rows.entries()){
    const {id,input,pair,held}=row
    add(id,input,['I','J'],{pair,held,baseline:row.branches.I.hash})
    if(!held)for(const wave of [2,3]){
      const seed=(wave===2?7601:14011)+251*Number(mode.at(-1))+i*31
      add(id+'-extended'+wave,{...input,seed},['I','J'],{pair,held:wave})
    }
  }
}else if(mode==='fort'){
  for(const [i,n] of [2,3,5,8].entries())for(const seed of [17,919]){
    const rules=structuredClone(trials.pairWall.input.rules)
    Object.assign(rules[1].rules[1],{cols:n,at:[-28,0]})
    const a=[0,0,0,Math.max(1,n-1),0],z=[0,n,0,0,0]
    add('fort'+n+'_'+seed,native(seed,a,rules,z),['I','J','wall9'],{n})
  }
}else if(mode==='probe'){
  for(const [k,c] of Object.entries(trials))if(c.group==='第九轮联合验收'||c.group==='第八轮验收'||
    ['bow','bowMove','bowMove2','checked','charge','opposed','braceCav','rideThrough','allFive','mixed','arrowSwap','rider','riderBlade','posthumous','unseat','wall','kite','earlyHit','lastHit','pinch','closeFiles','loftLine','depthSet','stopBow','drawHit','tradeAir'].includes(k)){
    add(k,c.input,['I','J','roles9','fine9','wall9','ride9','shot9','row9'])
  }
}else if(mode==='matrix'){
  const d={grounded:true,defer:999},k={kit:1,defer:999}
  const roles=[[0,{},1.48],[1,{},2.4],[2,{},10],[2,k,1.47],[3,{},2.47],[3,k,1.6],[4,{},10],[4,k,1.58],[5,{},1.67],[3,d,2.48],[3,{...d,...k},1.5],[4,d,10],[4,{...d,...k},1.5],[5,d,1.55]]
  const guards=[[0,{}],[1,{}],[2,{}],[3,{}],[4,{}],[5,{}],[3,d],[4,d],[5,d]]
  for(const [i,[from,o,distance]] of roles.entries())for(const [j,[to,g]] of guards.entries()){
    const x=pair(from,to,distance,o,g,65)
    add('path'+i+'_'+j,x,['I','J','fine9'],{i,j})
  }
}else if(mode==='cavalry'){
  for(const k of ['columnRide','apartRide','pairWall','oneWall','turnWall','checked','braceCav','horseFront','opposed','rideThrough']){
    for(const x of [0,.2,.4,.6])for(const z of [0,.12,.29,.52]){
      const input=structuredClone(trials[k].input)
      for(const r of input.red){r[1]-=x;r[2]=(r[2]??0)+z}
      add(k+x+'_'+z,input,['I','J','ride9','wall9','fine9'],{k,x,z})
    }
  }
}else if(mode==='dense'||mode==='arrows'){
  for(const c of [...grid(trials,false),...grid(trials,true)]){
    const k=c.key,dense=['packed','shiftRow','lane','closeFiles'].includes(k)
    if(dense!==(mode==='dense')||!dense&&k.endsWith('Cav'))continue
    add(k+'_'+c.seed,c.input,['I','J',dense?'row9':'shot9'],{k})
  }
  if(mode==='arrows')for(const [i,c] of [...crossing(false),...crossing(true)].entries()){
    for(const row of [c,stopping(c)])add(row.key+'_'+i,row.input,['I','J','shot9','fine9'],{k:row.key})
  }
}else throw Error('unknown mode')
assert(jobs.length)
const save=out(mode),rows=[],begin=performance.now()
for(const job of jobs){
  const branches={},inputDigest=hash(job.input)
  for(const variant of job.variants){
    const r=branches[variant]=check(job.input,variant,job.id+'/'+variant)
    if(job.baseline&&variant==='I')assert.equal(r.hash,job.baseline,job.id)
    if(job.input.native)assert(r.stats.reason!=null)
  }
  assert.equal(hash(job.input),inputDigest,job.id+' mutated input')
  rows.push({...job,branches})
}
const main=rows.flatMap(r=>Object.values(r.branches))
const count={inputs:rows.length,runs:main.length,steps:main.reduce((a,r)=>a+r.stats.ticks,0)}
save('series.json',{mode,build:meta.build,engine:meta.base.engine,previous:meta.previous,node:process.version,cpu:cpus()[0].model,
  os:release(),runner,count,design:hash(jobs),rows})
console.log(mode,JSON.stringify(count),Math.round(performance.now()-begin))
