import {readFileSync,existsSync} from 'node:fs'
import {join,relative,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {root,meta,out,sha,hash,runner,evidence,motion} from './where.mjs'
const base=resolve('.experiments'),files={},series=[],compare=[],extra={}
const mix=[]
const index={symmetry:'symmetry',mix:'mix',series:'study',contrast:'contrast',verified:'verify',cases:'lifecycle',poses:'motion',witness:'witness',
  browser:'web',rewind:'replay',cost:'timing',precision:'resolution',incidents:'incidents'}
for(const dir of process.argv.slice(3)){
  const file=Object.keys(index).find(f=>existsSync(join(dir,f+'.json')))
  assert(file,dir)
  const path=join(dir,file+'.json'),buf=readFileSync(path),data=JSON.parse(buf)
  assert.equal(data.build,meta.build,dir)
  assert.equal(data.engine,meta.base.engine,dir)
  assert.equal(data.node,process.version,dir)
  for(const name of ['where.mjs',index[file]+'.mjs'])assert.equal(data.runner[name],runner[name],dir+' '+name)
  const key=file==='mix'?'mix'+data.index:file==='series'?data.mode:file==='contrast'?'compare'+data.mode.at(-1):file
  assert(!files[key],key)
  files[key]={path:relative(base,path).replaceAll('\\','/'),sha:sha(buf)}
  if(file==='mix')mix.push(...data.rows)
  else if(file==='series')series.push(data)
  else if(file==='contrast')compare.push(...data.rows)
  else extra[key]=data
  if(file==='browser')for(const [k,digest] of Object.entries(data.shots))
    assert.equal(sha(readFileSync(join(dir,k+'.png'))),digest)
}
assert.equal(extra.browser.viewer,sha(readFileSync(join(import.meta.dirname,'viewer.mjs'))))
assert.equal(extra.browser.errors.length,0)
assert.equal(extra.cases.paths.length,126)
assert.equal(extra.symmetry.rows.length,12)
assert.equal(meta.pack,runner['pack.mjs'])
assert.equal(meta.motion,motion.build)
assert.equal(meta.prior,evidence.build)
assert.equal(extra.precision.rows.length,185)
const sum=(a,g)=>a.reduce((x,y)=>x+(g(y)||0),0)
const aggregate=(rows,variant)=>{
  const a=rows.map(r=>r.branches[variant])
  assert(a.length&&a.every(Boolean),variant)
  const n=a.length,get=g=>+sum(a,x=>g(x.stats,x.extra)).toFixed(3)
  const result={n}
  for(const k of ['fire','land','stopped','people','horse','arrow','arrowMount','arrowWaste','charge','chargeMount','deaths','falls','ticks','drought','contacts','bursts','peak','stack','first'])result[k]=get(s=>s[k])
  for(const k of ['yield','wait','holdFire','wall','denied','break','lane','assign','watch','sidestep','exchange'])result[k]=get(s=>s.flags[k])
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
  for(const k of ['shots','hits','landed'])result[k]=[0,1].map(i=>get(s=>s[k][i]))
  result.life=Array.from({length:6},(_,i)=>get((s,e)=>e.life[i]))
  result.interrupt=Object.fromEntries(Array.from(new Set(a.flatMap(r=>Object.keys(r.extra.breaks)))).map(k=>[k,get((s,e)=>e.breaks[k])]))
  result.early=get(s=>s.ticks<1200)
  result.over110=get(s=>s.ticks>2200)
  result.mutual=get(s=>s.reason==='both')
  result.wallGames=get(s=>!!s.flags.wall)
  result.quartiles=[.1,.5,.9].map(p=>a.map(x=>x.stats.ticks).sort((a,b)=>a-b)[Math.floor(p*n)]/20)
  return result
}

const mode=k=>series.filter(g=>g.mode.startsWith(k)).flatMap(g=>g.rows)
const mass=mode('mass'),fresh=mode('fresh'),blind=mode('blind'),small=mode('small')
const hundred=[...mass,...fresh,...blind]
const full=[...hundred,...small]
assert.equal(new Set(full.map(r=>hash(r.input))).size,120)
assert.deepEqual([mass.length,fresh.length,blind.length,small.length,compare.length],[48,12,12,48,12])
assert.equal(extra.incidents.rows.length,[...full,...mix].filter(r=>r.branches.K.stats.flags.wall||r.branches.K.stats.reason==='timeout').length)
for(const c of compare){
  const r=mass.find(x=>x.id===c.id)
  assert.deepEqual(c.input,r.input)
  for(const k of ['J','K'])for(const key of ['hash','notes','extra','stats'])assert.deepEqual(c.branches[k][key],r.branches[k][key])
}
const groups={}
function sample(key,rows,variants=['J','K']){
  groups[key]=Object.fromEntries(variants.map(v=>[v,aggregate(rows,v)]))
  if(variants.includes('J')&&variants.includes('K')){
    const tally=f=>rows.filter(r=>f(r.branches.J.stats,r.branches.K.stats)).length
    groups[key].paired={changed:tally((a,b)=>a.winner!==b.winner),quicker:tally((a,b)=>a.ticks>b.ticks),
      saved:tally((a,b)=>a.reason==='timeout'&&b.reason!=='timeout'),newTimeout:tally((a,b)=>a.reason!=='timeout'&&b.reason==='timeout')}
  }
}
for(const [k,rows] of Object.entries({mass,small,fresh,blind,hundred,added:[...fresh,...blind]}))sample(k,rows)
assert.equal(mix.length,12)
for(const key of ['standard','mounted','bows'])sample('mix_'+key,mix.filter(r=>r.a===key))
sample('contrast',compare,['J','K','gap10','pace10','wall10'])
for(const [k,v] of Object.entries({arrows:['free10','bow10'],dense:['gap10','feet10'],cavalry:['wall10','shortWall10','ride10'],fort:['wall10']}))sample(k,mode(k),['J','K',...v])
const near={}
for(const k of ['J','K','wall10','pace10','gap10']){
  const m=compare.flatMap(r=>r.branches[k].meet)
  near[k]={total:m.length,stable:m.filter(x=>x.stable).length,free:m.filter(x=>x.free).length,close:m.filter(x=>x.range<=3.5).length,
    hits:compare.flatMap(r=>r.branches[k].hits)}
}
const byPair={}
for(const r of mass){
  const pair=r.input.rules.map(p=>p.name).join(' / ')
  if(byPair[pair])continue
  const matches=hundred.filter(x=>x.input.rules.map(p=>p.name).join(' / ')===pair)
  byPair[pair]=Object.fromEntries(['J','K'].map(k=>[k,matches.map(m=>[m.input.seed,m.branches[k].stats.reason,m.branches[k].stats.winner])]))
}
const compositions={}
for(const a of ['standard','mounted','bows']){
  const r=mix.filter(r=>r.a===a)
  compositions[a]=Object.fromEntries(['J','K'].map(v=>[v,[0,1].map(i=>{
    const get=f=>+sum(r,q=>f(q.branches[v].stats.teams[i])).toFixed(1)
    return {people:get(t=>t.people),horse:get(t=>t.horse),arrow:get(t=>t.arrow),fire:get(t=>t.fire),
      charge:get(t=>t.charge),chargeMount:get(t=>t.chargeMount),wins:r.filter(q=>q.branches[v].stats.winner===i).length}
  })]))
}
const totals={mixInputs:mix.length,mixTriple:mix.length*2,inputs:sum(series,s=>s.count.inputs),triple:sum(series,s=>s.count.triple),verifiedJ:sum(series,s=>s.count.verifiedJ),
  steps:sum(series,s=>s.count.steps),single:compare.length*5,normal:full.length,fort:mode('fort').length}
const costs=extra.cost.rows.map(({label,stats,repeats,events})=>({label,stats,repeats,events}))
const summary={root:relative('.',root).replaceAll('\\','/'),previous:evidence.build,trajectory:meta.trajectory,head:meta.head,
  files,totals,near,groups,byPair,compositions,costs,app:extra.browser.app,legacy:extra.verified.stats,precision:extra.precision.counts,
  contacts:extra.witness.groups,cuts:extra.witness.cutsReport,motionChecks:extra.poses.grouped}
out('summary')('summary.json',summary)
console.log(files.browser.path,hash(summary),totals)
