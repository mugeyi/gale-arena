// Paired diagnostics on exactly the sealed 24 deployment inputs.
import {readFileSync} from 'node:fs'
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {load,setup,root,hash,sha,meta,out,runner} from '../where.mjs'
import {single} from '../review.mjs'
import {install} from '../overlap.js'
const bytes=readFileSync(new URL('../evidence.json',import.meta.url))
const e=JSON.parse(bytes),script=sha(readFileSync(import.meta.filename))
const {variants,labels}=await load('combat-lab/trial/rules.js')
const identity=hash([meta.build,runner['overlap.js'],install(variants,labels)])
assert.equal(identity,e.comparison)
function read(f){
  const b=readFileSync(join('.experiments',f.path))
  assert.equal(sha(b),f.sha)
  return JSON.parse(b)
}
const summary=read(e.summary)
assert.deepEqual(summary.runner,runner)
const branches=['K','overlap11'],names=['shield','pike']
function evaluate(i){
  const series=read(e.files['holdout'+i])
  assert.equal(series.identity,identity)
  return series.rows.filter(r=>names.includes(r.name)).map(r=>{
    const data={}
    for(const v of branches){
      const run=single(r.input,v),target=r.branches[v]
      for(const f of ['hash','notes'])assert.equal(run[f],target[f])
      assert.deepEqual(JSON.parse(JSON.stringify(run.stats)),target.stats)
      const army=setup(r.input,v).units
      const charges=run.charges.filter(c=>army[c.id].team===0)
      const wall=run.hits.filter(h=>army[h.n.id].team===1)
      assert(charges.every(c=>army[c.mark].team===1))
      assert(wall.every(h=>army[h.n.target].team===0))
      const denied=charges.filter(c=>c.out==='denied')
      for(const c of denied)assert(wall.some(h=>h.charge&&h.n.target===c.id&&h.n.tick===c.until))
      assert.equal(run.charges.length,target.extra.charge.prepare||0)
      const [att,def]=run.stats.teams
      data[v]={issued:charges.length,pike:charges.filter(c=>c.k===1).length,land:charges.filter(c=>c.out==='land').length,
        touches:wall.length,denied:denied.length,harm:att.charge+att.chargeMount,incoming:att.people+att.horse,
        pikeOutput:def.roles[1],winner:run.stats.winner,duration:run.stats.ticks,wall,charges}
    }
    return {i,name:r.name,seed:r.input.seed,opponent:r.input.rules[0].name,digest:hash(r.input),data}
  })
}
function fold(rows){
  const values={}
  for(const v of branches){
    const totals={}
    for(const name of names){
      const a=rows.filter(r=>r.name===name).map(r=>r.data[v])
      assert.equal(a.length,12)
      const s=Object.fromEntries(['issued','pike','land','touches','denied','harm','incoming','pikeOutput'].map(f=>[f,+a.reduce((x,y)=>x+y[f],0).toFixed(3)]))
      totals[name]={...s,defenderWins:a.filter(t=>t.winner===1).length}
    }
    const pairs=Array.from({length:12},(_,i)=>names.map(n=>rows.find(r=>r.name===n&&r.i===i)))
    for(const [a,b] of pairs){
      assert.equal(a.seed,b.seed)
      assert.equal(a.opponent,b.opponent)
    }
    totals.harmReduced=pairs.filter(([a,b])=>a.data[v].harm>b.data[v].harm).length
    totals.harmIncreased=pairs.filter(([a,b])=>a.data[v].harm<b.data[v].harm).length
    values[v]=totals
  }
  return values
}
if(!isMainThread){
  parentPort.postMessage([...evaluate(workerData),...evaluate(workerData+6)])
}else if(process.argv[3]){
  const result=JSON.parse(readFileSync(join(process.argv[3],'direction.json')))
  assert.equal(result.index,sha(bytes))
  assert.equal(result.script,script)
  assert.equal(result.identity,identity)
  assert.equal(result.digest,hash(result.rows))
  assert.deepEqual(fold(result.rows),result.values)
  console.log(result.digest,result.values)
}else{
  const jobs=Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:i,argv:[root]})
    w.on('message',resolve)
    w.on('error',reject)
    w.on('exit',code=>{if(code!==0)reject(Error('Worker '+i+' failed'))})
  }))
  const rows=(await Promise.all(jobs)).flat(),values=fold(rows)
  const save=out('direction')
  save('direction.json',{index:sha(bytes),script,identity,rows,values,digest:hash(rows)})
  console.log(hash(rows),values)
}
