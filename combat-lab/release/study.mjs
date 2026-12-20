import assert from 'node:assert/strict'
import {load,setup,hash,out,previous,trials,evidence} from './where.mjs'
const {check}=await load('combat-lab/balance/audit.mjs')
const {step,report}=await load('sim.js')
const mode=process.argv[3],jobs=[],rows=[]
function add(id,input,variants,extra={},reference){
  assert(input&&!jobs.some(x=>x.id===id),id)
  jobs.push({id,input,variants,...extra,reference})
}
const native=/^(mass|small)[0-5]$/.test(mode)
const options={
  fort:['J','K','wall10'],matrix:['J','K','ref10'],cavalry:['J','K','wall10','shortWall10','ride10'],
  probe:['J','K','only10','ref10'],arrows:['J','K','free10','bow10'],dense:['J','K','gap10','feet10']
}
if(native||options[mode]){
  for(const row of previous(mode).rows){
    const {id,input,pair,held,k,i,j,n,x,z}=row
    add(id,input,native?['K']:options[mode],{pair,held,k,i,j,n,x,z},row.branches.J)
  }
  if(mode==='probe')for(const [key,c] of Object.entries(trials))if(c.group==='第十轮复验'){
    add(key,c.input,['J','two10','four10','K','fine10','ref10','wall10'])
  }
}else if(/^(fresh|part|blind)[0-5]$/.test(mode)){
  const i=Number(mode.at(-1)),fresh=!mode.startsWith('part'),blind=mode.startsWith('blind')
  for(const [j,row] of previous('mass'+i).rows.filter(r=>!r.held).entries()){
    const {input,id,pair}=row
    if(fresh){
      const seed=(blind?39019:26701)+139*i+19*j
      add(id+(blind?'-blind':'-new'),{...input,seed},['J','K'],{pair,held:blind?5:4})
    }else add(id,input,['gap10','pace10','wall10'],{pair,held:0})
  }
}else throw Error(mode)
assert(jobs.length)
const save=out(mode),start=performance.now()
for(const job of jobs){
  const {reference,...row}=job
  const branches={},digest=hash(job.input)
  // Prior native J had a triple-run audit. Verify the entire original
  // event-bearing report and all judgement notes anew on this build.
  if(native){
    const b=setup(job.input,'J'),notes=[]
    while(!b.result&&b.tick<job.input.ticks){step(b);notes.push(...b.notes)}
    assert.equal(hash(report(b)),reference.hash,job.id)
    assert.equal(hash(notes),reference.notes,job.id)
    branches.J=reference
    row.verifiedJ=true
  }
  for(const v of job.variants){
    const r=branches[v]=check(job.input,v,job.id+'/'+v)
    if(v==='J'&&reference)assert.deepEqual(JSON.parse(JSON.stringify(r)),reference,job.id)
    if(job.input.native)assert(r.stats.reason)
  }
  assert.equal(hash(job.input),digest)
  rows.push({...row,branches})
}
const main=rows.flatMap(r=>r.variants.map(k=>r.branches[k]))
const count={inputs:rows.length,triple:main.length,verifiedJ:rows.filter(r=>r.verifiedJ).length,steps:main.reduce((a,r)=>a+r.stats.ticks,0)}
save('series.json',{mode,previous:evidence.build,count,design:hash(jobs.map(({reference,...r})=>r)),rows})
console.log(mode,JSON.stringify(count),Math.round(performance.now()-start))
