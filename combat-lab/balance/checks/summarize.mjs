import {readFileSync} from 'node:fs'
import {join,basename} from 'node:path'
import assert from 'node:assert/strict'
import {load,meta,out,hash,sha,runner} from './where.mjs'
const {assets}=await load('combat-lab/trial/server.mjs')
const evidence={},files={}
const groups=['probe','grid','hold','native','mass','controls','more','verify','motion','web','timing','encounters']
const args=process.argv.slice(3)
assert.equal(args.length,groups.length)
for(const [i,key] of groups.entries()){
  const file=({verify:'verified',motion:'poses',web:'browser',timing:'cost',encounters:'windows'})[key]??'series'
  const dir=args[i],path=join(dir,file+'.json')
  const bytes=readFileSync(path),d=JSON.parse(bytes)
  assert.equal(d.build,meta.build)
  if(file==='series'){
    assert.equal(d.mode,key)
    assert.equal(d.design,hash(d.rows.map(({branches,...j})=>j)))
  }
  for(const [k,h] of Object.entries(d.runner??{}))assert.equal(runner[k],h,k)
  for(const [k,h] of Object.entries(d.shots??{}))assert.equal(sha(readFileSync(join(dir,k+'.png'))),h)
  files[key]=d
  evidence[basename(dir)+'/'+file+'.json']=sha(bytes)
}
const {probe,grid,hold,native,mass,controls,more,verify,motion,web,timing}=files
assert.equal(assets().manifest.build,web.app)
assert.deepEqual(web.errors,[])
const rows=Object.fromEntries(probe.rows.map(x=>[x.id,x]))
const {check}=await load('combat-lab/balance/audit.mjs')
const supplements=[]
for(const {key,v,hash:h} of motion.runs)assert.equal(rows[key].branches[v].hash,h)
for(const [key,c] of Object.entries(verify.evidence))for(const v of ['G','H']){
  const ref=rows[key]?.branches[v]??check(c.input,v,key+'/'+v)
  if(!rows[key])supplements.push({key,v,ref})
  assert.equal(c[v].hash,ref.hash,key)
  assert.deepEqual(c[v].stats,ref.stats)
}
const counts=Object.fromEntries(groups.slice(0,7).map(k=>[k,files[k].count]))
const inputs=new Set(),jobs=new Set()
let steps=0
for(const k of groups.slice(0,7))for(const row of files[k].rows){
  const fingerprint=hash(row.input)
  inputs.add(fingerprint)
  for(const [v,x] of Object.entries(row.branches)){
    steps+=x.stats.ticks
    jobs.add(fingerprint+'/'+v)
  }
}
const runs=Object.values(counts).reduce((a,x)=>a+x.runs,0)
const totals={rows:Object.values(counts).reduce((a,x)=>a+x.inputs,0),inputs:inputs.size,uniqueBranches:jobs.size,runs,steps,swap:runs,repeat:runs}
const small=native.rows.map((x,i)=>{
  const b=controls.rows[i]
  assert.deepEqual(x.input,b.input)
  return {...x,branches:{...x.branches,...b.branches}}
})
const large=mass.rows.concat(more.rows)
assert.equal(new Set(large.flatMap(x=>x.pair)).size,12)
const round=x=>+x.toFixed(3)
function profile(group){
  if(!group.length)throw Error('empty group')
  const result={}
  for(const v of Object.keys(group[0].branches)){
    if(!group.every(x=>x.branches[v]))continue
    const a=group.map(x=>x.branches[v].stats)
    const sum=f=>round(a.reduce((n,x)=>n+((typeof f==='string'?x[f]:f(x))??0),0))
    const row={n:a.length}
    for(const k of ['ticks','people','horse','waste','arrow','arrowMount','arrowWaste','charge','chargeMount','land','fire','stopped','blocked','inAir','bursts','stack','contacts','deaths','falls'])row[k]=sum(k)
    for(const key of ['flags','fails']){
      row[key]={}
      for(const k of new Set(a.flatMap(x=>Object.keys(x[key]))))row[key][k]=sum(x=>x[key][k])
    }
    for(const k of ['shots','hits','landed'])row[k]=[0,1].map(i=>sum(x=>x[k][i]))
    for(const k of ['roles','taken'])row[k]=Array.from({length:6},(_,i)=>sum(x=>x.teams[0][k][i]+x.teams[1][k][i]))
    for(const k of ['first','death','tenth','quarter','ticks','drought']){
      const t=a.map(x=>x[k]).filter(x=>x!=null).sort((x,y)=>x-y)
      row[k+'Seconds']={n:t.length,mean:t.length?round(sum(k)/t.length/20):null,
        median:t.length?(t[(t.length-1)>>1]+t[t.length>>1])/40:null}
    }
    row.endings={commander:sum(x=>+(x.reason==='commander')),both:sum(x=>+(x.reason==='both')),timeout:sum(x=>+(x.reason==='timeout'))}
    row.changed=group.filter(x=>x.branches.G&&x.branches.G.stats.winner!==x.branches[v].stats.winner).map(x=>x.id)
    if(group.every(x=>x.branches.G))for(const k of ['ticks','land','stopped','waste','people','charge','arrow']){
      const delta=a.map((x,i)=>x[k]-group[i].branches.G.stats[k])
      row[k+'Pairs']=[delta.filter(x=>x<0).length,delta.filter(x=>!x).length,delta.filter(x=>x>0).length]
    }
    row.arrowPerMinute=round(1200*(row.arrow+row.arrowMount)/row.ticks)
    result[v]=row
  }
  return result
}
const results={small:profile(small),large:profile(large)}
for(const d of [grid,hold]){
  const g=results[d.mode]={}
  for(const k of new Set(d.rows.map(x=>x.key)))g[k]=profile(d.rows.filter(r=>r.key===k))
  g.combined=profile(d.rows.filter(x=>['battle','allFive','wingFive'].includes(x.key)))
}
for(const action of ['transverse','stop'])results[action]=profile(probe.rows.filter(x=>x.key===action))
const build=meta.build
const summary={build,base:meta.base.build,engine:meta.base.engine,previous:meta.previous,head:meta.head,bake:meta.bake,
  app:web.app,format:meta.format,runner,evidence,os:timing.os,cpu:timing.cpu,node:meta.node,counts,totals,
  tests:verify.tests,supplements,checks:verify.stats,web:{browser:web.browser,gpu:web.gpu,samples:web.checks.length,resources:web.resources},
  matches:[...small,...large].map(({input,pair,branches})=>({units:2*(1+input.counts.reduce((a,b)=>a+b)),pair,
    plans:input.rules.map(x=>x.name),seed:input.seed,outcomes:Object.fromEntries(Object.entries(branches)
      .map(([k,x])=>[k,[x.stats.reason,x.stats.winner,x.stats.ticks]]))})),
  motion:{runs:motion.runs.length,frames:motion.rows.reduce((n,x)=>n+x.frames.length,0)},
  encounters:files.encounters.groups,timing:timing.rows.map(x=>[x.label,x.stats]),results}
const save=out('summary')
save('summary.json',summary)
console.log(build,totals)
