import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {relative,join,resolve} from 'node:path'
import {root,runner,hash,sha,meta,out,locked} from './where.mjs'
import {compare,aggregate,sum} from './totals.mjs'
const unseen=[],confirmed=[],series=[],files={},approach=[],limited=[],incidents=[],aux={}
const base=resolve('.experiments')
const scripts={tails:'tails',holdout:'holdout',measured:'control-cost',control:'control-web',confirm:'confirm',series:'study',approach:'approach',limited:'limited',incidents:'incidents',receiver:'receiver',
  cases:'lifecycle',witness:'witness',verified:'verify',rewind:'replay',browser:'web',first:'first',cost:'timing'}
for(const folder of process.argv.slice(3)){
  const name=Object.keys(scripts).find(f=>existsSync(join(folder,f+'.json')))
  assert(name,folder)
  const path=join(folder,name+'.json'),buf=readFileSync(path),data=JSON.parse(buf)
  assert.equal(data.build,meta.build,folder)
  assert.equal(data.engine,meta.base.engine)
  assert.equal(data.lock,hash(locked.map(f=>[f,meta.files[f]])))
  assert.equal(data.node,process.version)
  for(const script of ['where',scripts[name],...(['confirm','control','holdout','measured','tails'].includes(name)?['overlap']:[]),...(['limited','series','confirm','approach'].includes(name)?['review']:[]),...(['series','holdout'].includes(name)?['layout']:[])]){
    const f=script+(script==='overlap'?'.js':'.mjs')
    assert.equal(data.runner[f],runner[f],f+' '+folder)
  }
  const id=name==='series'?data.mode:name==='approach'?name+data.mode.at(-1):name+(data.index??'')
  assert(!files[id],id)
  files[id]={path:relative(base,path).replaceAll('\\','/'),sha:sha(buf)}
  if(name==='holdout')unseen.push(data)
  else if(name==='confirm')confirmed.push(data)
  else if(name==='series')series.push(data)
  else if(name==='limited')limited.push(...data.rows)
  else if(name==='incidents')incidents.push(...data.rows)
  else if(name==='approach')approach.push(...data.rows)
  else aux[name]=data
  if(name==='browser'||name==='control')for(const [f,h] of Object.entries(data.shots))assert.equal(sha(readFileSync(join(folder,f+'.png'))),h)
}
assert.equal(aux.browser.viewer,runner['viewer.mjs'])
assert.equal(aux.browser.errors.length,0)
assert.equal(meta.pack,runner['pack.mjs'])
assert.equal(aux.first.rows.filter(r=>r.mode==='matrix'&&r.same).length,126)
assert.equal(aux.first.recovery.overlap.saved,0)
assert.equal(aux.receiver.hit.code,'bind')
const select=prefix=>series.filter(d=>d.mode.startsWith(prefix)).flatMap(d=>d.rows)
const hundred=[...select('mass'),...select('fresh'),...select('blind')]
const small=select('small'),mixed=select('mix'),extra=select('sizes'),forces=select('force')
const old=[...hundred,...small,...mixed]
const full=[...old,...extra,...forces,...select('meet'),...select('fort')]
assert.equal(new Set(full.map(r=>hash(r.input))).size,212)
assert.equal(old.length,132)
assert.equal(limited.length,132)
assert.equal(approach.length,24)
assert.equal(confirmed.length,12)
assert.equal(series.length,54)
const comparison=confirmed[0].identity
assert.equal(aux.control.identity,comparison)
assert.equal(sha(readFileSync(join(import.meta.dirname,'control.mjs'))),aux.control.runner['control.mjs'])
assert.equal(aux.control.runner['viewer.mjs'],aux.browser.viewer)
assert.equal(aux.control.errors.length,0)
assert.equal(aux.control.viewer,hash([aux.browser.viewer,runner['control.mjs'],runner['overlap.js']]))
assert.equal(aux.measured.identity,comparison)
assert.equal(aux.measured.source,files.cost.sha)
assert.equal(aux.tails.identity,comparison)
for(const d of unseen)assert.equal(d.identity,comparison)
assert.equal(unseen.length,12)
const all=series.flatMap(g=>g.rows)
const controlStops=[]
for(const d of confirmed){
  assert.equal(d.identity,comparison)
  assert.deepEqual(d.configuration,confirmed[0].configuration)
  for(const q of d.rows){
    const row=select(q.mode).find(r=>r.id===q.id)
    assert.equal(q.input,hash(row.input))
    assert(!row.branches.overlap11)
    row.branches.overlap11=q.result
    if(q.hits)controlStops.push({mode:q.mode,id:q.id,seed:row.input.seed,hits:q.hits})
  }
}
assert(all.every(r=>r.branches.overlap11))
const groups={},collect=(key,rows,variants)=>groups[key]=compare(rows,variants??['K','L11','overlap11'])
for(const [key,rows] of Object.entries({hundred,small,mixed,original:old,forces,fort:select('fort'),arrows:select('arrows'),dense:select('dense'),cavalry:select('cavalry')}))collect(key,rows)
for(const size of [20,60,100])collect('size'+size,extra.filter(r=>r.size===size))
for(const k of ['standard','mounted','bows'])collect('old_'+k,mixed.filter(r=>r.a===k))
for(const name of new Set(forces.map(r=>r.name)))collect('preset_'+name,forces.filter(r=>r.name===name))
for(const name of ['mass','fresh','blind'])collect(name,select(name))
const holdout=unseen.flatMap(d=>d.rows)
assert.equal(holdout.length,72)
assert.equal(new Set([...holdout,...full].map(r=>hash(r.input))).size,284)
const followKeys=['K','overlap11']
const pairs=holdout.filter(r=>r.name==='plans')
assert.equal(pairs.length,48)
assert.equal(new Set(pairs.map(r=>r.input.rules.map(p=>p.name).sort().join('/'))).size,48)
collect('holdout',pairs,followKeys)
collect('allPairs',[...hundred,...extra.filter(r=>r.size===100),...pairs],followKeys)
for(const name of ['shield','pike']){
  const cases=holdout.filter(r=>r.name===name)
  assert.equal(cases.length,12)
  collect('other_'+name,cases,followKeys)
}
const tails=aux.tails.rows
const ordinary=[...old,...extra,...forces]
const flagged=ordinary.filter(r=>r.branches.overlap11.stats.reason==='timeout'||followKeys.some(k=>r.branches[k].stats.flags.denied))
assert.equal(flagged.length,tails.length)
for(const r of flagged)assert(tails.some(t=>t.id===r.id&&t.seed===r.input.seed&&followKeys.every(k=>t.result[k].reason===r.branches[k].stats.reason)))
const leads={}
for(const name of ['shield','tight','open','pike']){
  const matches=select('meet').filter(r=>r.name===name)
  collect('meet_'+name,matches)
  const a=approach.filter(r=>r.name===name)
  assert.equal(a.length,6)
  for(const item of a)assert.equal(item.inputDigest,hash(matches.find(m=>m.id===item.id).input))
  leads[name]={}
  for(const k of ['K','L11','wide11']){
    const g=f=>sum(a,r=>f(r.branches[k]))
    leads[name][k]=Object.fromEntries(['prepared','pike','stable','contact','denied','land','harm','wall'].map(f=>[f,g(b=>f==='harm'?b.stats.charge+b.stats.chargeMount:f==='wall'?b.stats.flags.wall:b[f])]))
  }
}
for(const l of limited){
  const r=select(l.mode).find(r=>r.id===l.id)
  assert.equal(hash(r.input),l.digest)
  assert.equal(l.branches.overlap11.hash,r.branches.overlap11.hash)
  assert.equal(l.branches.overlap11.notes,r.branches.overlap11.notes)
  for(const v of ['K','L11'])if(l.probe)assert.equal(l.branches[v].notes,r.branches[v].notes)
}
const probes=limited.filter(r=>r.probe)
assert.equal(probes.length,12)
const controls=['K','rank11','tempo11','L11','lock11','overlap11']
collect('split',probes,controls)
const lanes={}
for(const k of controls){
  const charges=probes.flatMap(r=>r.branches[k].charges)
  const target=Array.from({length:6},(_,i)=>charges.filter(q=>q.k===i).length)
  const pike=charges.filter(q=>q.p.some(w=>w.d<=5&&Math.abs(w.side)<=1.25&&w.front))
  const ready=pike.filter(q=>q.p.some(w=>w.d<=5&&Math.abs(w.side)<=1.25&&w.front&&w.stable>=6))
  lanes[k]={target,total:charges.length,near:pike.length,stable:ready.length}
}
for(const [name,pattern] of [['hundred',/^(mass|fresh|blind)/],['small',/^small/],['mixed',/^mix/],['original',/./]]){
  const a=limited.filter(r=>pattern.test(r.mode))
  assert.equal(a.length,groups[name].K.n)
  assert.deepEqual(groups[name].overlap11,aggregate(a,'overlap11'))
}
const incidentCheck=[...old,...extra,...forces].filter(r=>r.branches.L11.stats.flags.wall||r.branches.L11.stats.reason==='timeout')
assert.equal(incidents.length,incidentCheck.length)
const keys=new Set(incidents.map(r=>r.mode+'/'+r.id))
assert.equal(keys.size,incidents.length)
for(const d of series)for(const r of d.rows)if(incidentCheck.includes(r))assert(keys.has(d.mode+'/'+r.id))
const effect=incidents.filter(r=>r.hits.length).map(r=>({id:r.id,mode:r.mode,seed:r.seed,
  hits:r.hits.map(h=>({order:h.order,kind:h.kind,part:h.n.hit.part,held:h.n.held,t:h.n.hit.t,denied:!!h.charge}))}))
const timeout=incidents.filter(r=>r.reason==='timeout').map(({id,mode,pair,seed,prior,last})=>({id,mode,pair,seed,prior,final:last.at(-1)}))
const comparisons=Object.fromEntries([['original',old],['hundred',hundred],['small',small],['mixed',mixed],['new',extra],['force',forces],['meet',select('meet')],['allStandard',[...hundred,...extra.filter(r=>r.size===100)]],['allInternal',[...old,...forces,...extra]]].map(([key,rows])=>{
  const outcomes=rows.map(r=>({id:r.id,seed:r.input.seed,pair:r.input.rules.map(g=>g.name),
    result:['K','L11','overlap11'].map(k=>r.branches[k].stats.reason)}))
  return [key,{...compare(rows,['K','L11','overlap11']),outcomes:outcomes.filter(r=>r.result.includes('timeout'))}]
}))
const counts={holdout:holdout.length,holdoutTriples:holdout.length*2,extraTriples:all.length,inputs:sum(series,d=>d.count.inputs),full:full.length,triples:sum(series,d=>d.count.triples),
  verifiedK:sum(series,d=>d.count.verify),steps:sum(series,d=>d.count.steps),split:sum(limited,r=>Object.keys(r.branches).length)}
const costs=aux.cost.rows.map(({label,stats,ticks,repeats})=>({label,stats,ticks,repeats}))
const body={root:relative('.',root).replaceAll('\\','/'),head:meta.head,app:aux.browser.app,trajectory:meta.trajectory,
  controlCosts:aux.measured.rows.map(({label,stats,ticks,repeats})=>({label,stats,ticks,repeats})),
  comparison,controlApp:aux.control.app,comparisons,controlStops,locked:locked.length,counts,files,groups,lanes,leads,timeout,effect,costs,priorTests:aux.verified.stats,checks:aux.cases.tests.length,
  recovery:aux.first.recovery,witness:aux.witness.groups}
out('summary')('summary.json',body)
console.log(Object.keys(files).length,counts,hash(body))
