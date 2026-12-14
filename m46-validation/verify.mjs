// Pure file audit. No engine entry point and no restore/step/init.
import assert from 'node:assert/strict'
import {dir,fs,digest,read,git} from './io.mjs'
import {compare,mirrored,metrics,diagnostic,intervals} from './observe.mjs'
const m=read(dir+'manifest.json'), r=read(dir+'results.json')
const ledger=fs.readFileSync(dir+'ledger.ndjson','utf8').trim().split('\n').map(x=>JSON.parse(x))
assert.equal(r.ledger,digest(dir+'ledger.ndjson'))
assert.equal(r.manifest,digest(dir+'manifest.json'))
assert.equal(git('rev-parse',r.frozen+'^'),m.base)
assert.equal(git('log','-1','--format=%H','--',dir+'manifest.json'),r.frozen)
for(const [path,hash] of Object.entries(m.inputs))assert.equal(digest(path),hash)
for(const p of Object.values(m.files))assert.equal(digest(p.file),p.sha256)
assert.equal(ledger.length,32);assert.equal(r.results.length,32)
let i=0
const equal=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b)
for(const [block,g] of Map.groupBy(r.results,z=>z.job.block)){
  assert.deepEqual(g,read(dir+'evidence/'+block+'-summary.json'))
  const traces=g.map(z=>{
    const {job,hashes,trace,battle}=z, entry=ledger[i]
    assert.deepEqual(job,m.jobs[i++]);assert.deepEqual(entry.job,job)
    assert.equal(entry.number,i);assert.equal(entry.frozen,r.frozen);assert.equal(entry.manifest,r.manifest)
    assert.deepEqual(hashes,[digest(battle),digest(trace)])
    const a=read(battle),x=read(trace)
    assert.equal(a.version,10);assert.equal(a.movementVersion,1);assert.equal(a.seed,job.seed)
    assert.equal(a.slopes,false);assert.deepEqual(a.counts,job.counts)
    assert.deepEqual(a.plans,[job.red,job.blue].map(k=>read(m.files[k].file)))
    assert.deepEqual(a.result,z.result);assert.equal(a.tick,x.rows.length)
    assert.equal(x.frames.length,Math.ceil(a.tick/10));assert(z.mirrorPassed)
    assert.equal(z.score,a.result.winner<0?1:a.result.winner===job.side?3:0)
    equal(mirrored(x),z.mirror)
    equal(diagnostic(x,a.tick),z.diagnostic)
    equal(metrics(x,a.tick),z.full)
    equal(metrics(x,z.comparison.n),z.common)
    equal(intervals(x,z.comparison.n),z.windows)
    equal(diagnostic(x,z.comparison.n),z.commonDiagnostic)
    return x
  })
  for(const s of [0,1]){
    const c=compare(traces[s],traces[s+2])
    equal(c,g[s].comparison);equal(c,g[s+2].comparison)
  }
  for(const j of [0,2])assert.deepEqual(g[j].mirror,g[j+1].mirror)
  console.log(block,g[0].comparison.fork?.t??'same',g[0].score,g[2].score)
}
console.log('Files and recorded diagnostics consistent. No simulation.',r.totals,r.frozen)
