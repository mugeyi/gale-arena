import {readFileSync,existsSync} from 'node:fs'
import {resolve,join,relative} from 'node:path'
import assert from 'node:assert/strict'
import {root,meta,out,sha,hash,runner} from './where.mjs'
const files={},series=[],aux={},paired=[]
const base=resolve('.experiments')
for(const dir of process.argv.slice(3)){
  const file=['series','paired','witness','cases','rewind','verified','poses','browser','cost','observations'].find(f=>existsSync(join(dir,f+'.json')))
  assert(file,dir)
  const path=join(dir,file+'.json'),bytes=readFileSync(path),data=JSON.parse(bytes)
  const key=file==='series'?data.mode:file==='paired'?'paired'+data.index:file==='cost'?(data.rows[0].label==='near20'?'timing':'pressure'):file
  assert(!files[key],key)
  if(file==='observations')assert.equal(sha(bytes),meta.observations)
  else {
    assert.equal(data.build,meta.build,dir)
    const script={series:'study',cases:'lifecycle',paired:'paired',browser:'web',poses:'motion',rewind:'replay',verified:'verify'}[file]??key
    for(const name of ['where.mjs',script+'.mjs'])assert.equal(data.runner[name],runner[name],dir+' '+name)
  }
  files[key]={path:relative(base,path).replaceAll('\\','/'),sha:sha(bytes)}
  if(file==='series')series.push(data)
  else if(file==='paired')paired.push(...data.rows)
  else aux[key]=data
}
const sum=(a,g)=>a.reduce((x,y)=>x+(g(y)||0),0)
const aggregate=(rows,variant)=>{
  const a=rows.map(r=>r.branches[variant])
  assert(a.length&&a.every(Boolean),variant)
  const n=a.length,get=g=>+sum(a,x=>g(x.stats,x.extra)).toFixed(3)
  const result={n}
  for(const k of ['fire','land','stopped','people','horse','arrow','arrowMount','arrowWaste','charge','chargeMount','deaths','falls','ticks','drought','contacts','bursts','peak','stack','first'])result[k]=get(s=>s[k])
  for(const k of ['yield','wait','holdFire','wall','denied','break','lane','assign'])result[k]=get(s=>s.flags[k])
  for(const k of ['ally','screen','side','self','shaft','overlap','miss','wide'])result[k]=get(s=>s.fails[k])
  for(const k of ['repeat','obstruct','swaps','delayed','drawLost'])result[k]=get((s,e)=>e[k])
  for(const k of ['prepare','land','ally','denied','overlap','miss'])result['charge_'+k]=get((s,e)=>e.charge[k])
  result.maxQuiet=Math.max(...a.map(x=>x.stats.drought))
  result.timeouts=get(s=>s.reason==='timeout')
  result.winners=[0,1,-1].map(w=>get(s=>s.winner===w))
  result.roles=Array.from({length:6},(_,i)=>get(s=>sum(s.teams,t=>t.roles[i])))
  result.seconds=+(result.ticks/n/20).toFixed(2)
  result.friendPct=+(100*result.stopped/(result.fire||1)).toFixed(2)
  result.repeatPct=+(100*result.repeat/(result.obstruct||1)).toFixed(2)
  return result
}
const byMode=f=>series.filter(d=>d.mode.startsWith(f)).flatMap(d=>d.rows)
const compare=(rows,variants=['I','J'])=>Object.fromEntries(variants.map(k=>[k,aggregate(rows,k)]))
const controls={}
for(const type of ['mass','small']){
  const rows=byMode(type),pairs=paired.filter(p=>p.type===type)
  assert.equal(rows.length,48)
  assert.equal(pairs.length,12)
  assert.equal(new Set(rows.map(r=>hash(r.input))).size,48)
  const hold=rows.filter(r=>r.held===3).map(r=>{
    const p=pairs.find(p=>p.id===r.id)
    assert.equal(p.hash,r.branches.J.hash)
    assert.equal(p.notes,r.branches.J.notes)
    assert.deepEqual(p.extra,r.branches.J.extra)
    return {...r,branches:{...r.branches,row9:p.reference}}
  })
  const merged=key=>Object.fromEntries([...new Set(pairs.flatMap(p=>Object.keys(p[key])))].map(k=>[k,sum(pairs,p=>p[key][k])]))
  controls[type]={...compare(rows),original:compare(rows.filter(r=>r.held<2)),first36:compare(rows.filter(r=>r.held<3)),
    fourth:compare(hold,['I','J','row9']),wall:merged('wall'),repeats:merged('repeats'),
    timeouts:rows.filter(r=>r.branches.J.stats.reason==='timeout').map(r=>({id:r.id,seed:r.input.seed,
      pair:r.input.rules.map(o=>o.name),I:r.branches.I.stats.reason,dead:r.branches.J.stats.deaths,
      quiet:r.branches.J.stats.drought,repeat:r.branches.J.extra.repeat,wait:r.branches.J.stats.flags.wait})),
    changed:rows.filter(r=>r.branches.I.stats.winner!==r.branches.J.stats.winner).length}
}
for(const [key,v] of [['dense','row9'],['arrows','shot9'],['fort','wall9']])controls[key]=compare(byMode(key),['I','J',v])
const cavalry=byMode('cavalry')
for(const k of new Set(cavalry.map(r=>r.k)))controls[k]=compare(cavalry.filter(r=>r.k===k),['I','J','ride9','wall9'])
const fine=series.flatMap(s=>s.rows.filter(r=>r.branches.fine9).map(r=>({mode:s.mode,id:r.id,same:r.branches.fine9.hash===r.branches.J.hash})))
const totals={inputs:sum(series,d=>d.count.inputs),branches:sum(series,d=>d.count.runs),steps:sum(series,d=>d.count.steps),
  full:byMode('small').length+byMode('mass').length+byMode('fort').length,paired:paired.length,fine:fine.length,diffs:fine.filter(r=>!r.same)}
assert.equal(aux.cases.paths.length,126)
assert(aux.witness.rows.length>0)
const visual=aux.witness.rows.filter(x=>['wall','body','shield','land'].includes(x.code))
totals.visual={n:visual.length,above5mm:visual.filter(x=>x.separationMM>5).length,above100mm:visual.filter(x=>x.separationMM>100).length}
assert.equal(aux.browser.errors.length,0)
assert.equal(aux.browser.viewer,sha(readFileSync(join(import.meta.dirname,'../viewer.mjs'))))
const costs=[...aux.timing.rows,...aux.pressure.rows].map(({label,stats,size,repeats,events})=>({label,stats,size,repeats,events}))
const save=out('summary')
const result={node:process.version,root:relative('.',root),build:meta.build,engine:meta.base.engine,trajectory:meta.trajectory,
  review:meta.review,head:meta.head,previous:meta.previous,app:aux.browser.app,files,runner,totals,controls,costs}
save('summary.json',result)
console.log(Object.keys(files).length,hash(result),totals.inputs,totals.branches,totals.full,totals.diffs.length)
